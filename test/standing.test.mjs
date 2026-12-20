import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { SettingsError } from '../plugins/devkit/scripts/lib/settings.mjs';
import { LISTED, READY_TO_SHIP, batchesOf, main, standing } from '../plugins/devkit/scripts/standing.mjs';
import { fakeExec, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'standing.mjs');

const settings = { project: 'Portal', repo: 'o/portal', commands: { check: 'npm test' } };

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** A commit made on a fixed date, so its tag's date is known. */
function commitOn(repo, date, message) {
  const before = process.env.GIT_COMMITTER_DATE;
  process.env.GIT_COMMITTER_DATE = `${date}T12:00:00`;
  try {
    repo.git('commit', '--allow-empty', '-m', message);
  } finally {
    if (before === undefined) delete process.env.GIT_COMMITTER_DATE;
    else process.env.GIT_COMMITTER_DATE = before;
  }
}

/** A repo with settings and the given version tags, each on its own commit dated `date`. */
function project(tags = [], { date = '2026-12-08', project: name = 'Portal', repo = 'o/portal' } = {}) {
  const r = tempRepo();
  write(r.dir, '.claude/dev-toolkit.json', { ...settings, project: name, repo });
  r.git('add', '.');
  r.git('commit', '-m', 'Settings');
  for (const tag of tags) {
    commitOn(r, date, `Release ${tag}`);
    r.git('tag', tag);
  }
  return r;
}

const issue = (number, labels, title = `Issue ${number}`) => ({
  number, title, labels: labels.map((name) => ({ name })), url: `https://github.com/o/portal/issues/${number}`,
});

/** git runs for real; gh answers from the table. */
function execWith(table) {
  const gh = fakeExec({ 'gh pr list': '[]', ...table });
  const exec = (cmd, args, opts) => (cmd === 'git' ? run(cmd, args, opts) : gh(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}
const ghIssues = (issues, prs = []) => execWith({ 'gh issue list': JSON.stringify(issues), 'gh pr list': JSON.stringify(prs) });
/** Where the project stands, read against a board holding `entries` (none: an empty one). */
const read = (dir, exec, entries) => standing(dir, exec, new Date(), { dataDir: dataFolder(entries) });

test('the items are listed waiting on you first, then building, stale, merged, and not started last', () => {
  assert.deepEqual(LISTED, ['waiting on you', 'building', 'stale', 'merged', 'not started']);
});

test("each item takes the roadmap's status, from the board, its labels and the open pull requests, with no second reading", () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, ghIssues([
    issue(1, ['to-look']), issue(2, ['handed-over']), issue(3, ['in-release']), issue(4, ['finished']),
    issue(5, ['building']), issue(6, ['building']), issue(7, ['planned']),
  ], [{ number: 61, headRefName: 'feat/1-look', body: 'Reports: #1' }]), [entry('feat/5-on-board', [5])]);
  // An old label is no status: #2 and #3 are not started. #6 is labelled building with no board entry: stale.
  assert.deepEqual(s.items.map((i) => [i.number, i.status, i.pullRequest]), [
    [1, 'waiting on you', 61], [5, 'building', null], [6, 'stale', null], [4, 'merged', null],
    [2, 'not started', null], [3, 'not started', null], [7, 'not started', null],
  ]);
});

test('a project: live version and date, next release, items waiting on him first and merged last, later', () => {
  const r = project(['v0.45.0', 'v0.46.0', 'not-a-version']);
  const exec = ghIssues([
    issue(150, ['planned']),
    issue(151, ['planned', 'building']),
    issue(146, ['building'], 'Log time from chat'),
    issue(160, []),
    issue(143, ['bug', 'to-look'], 'Work in hand'),
    issue(147, ['finished'], 'Waiting sheets'),
    issue(161, ['bug']),
    issue(149, ['building']),
  ]);
  const tagsBefore = r.git('tag', '--list');
  const statusBefore = r.git('status', '--porcelain');

  const s = read(r.dir, exec, [entry('feat/146-chat', [146, 151])]);

  assert.equal(r.git('tag', '--list'), tagsBefore);
  assert.equal(r.git('status', '--porcelain'), statusBefore);
  assert.equal(s.project, 'Portal');
  assert.equal(s.repo, 'o/portal');
  assert.equal(s.folder, r.dir, 'the project names its folder');
  assert.equal('level' in s, false);
  assert.equal('shipping' in s, false);
  assert.deepEqual(s.live, { version: 'v0.46.0', date: '2026-12-08' });
  assert.equal(s.next, 'v0.47.0');
  assert.deepEqual(s.items.map((i) => [i.number, i.status]), [
    [143, 'waiting on you'], [146, 'building'], [151, 'building'], [149, 'stale'], [147, 'merged'],
    [150, 'not started'], [160, 'not started'], [161, 'not started'],
  ]);
  assert.deepEqual(s.items[4], {
    number: 147, title: 'Waiting sheets', status: 'merged', url: 'https://github.com/o/portal/issues/147', pullRequest: null, draft: null, checks: null, work: null, session: null,
  });
  assert.equal(s.later, 3, 'planned and unlabelled issues are not started, counted as later');
  assert.deepEqual(s.needsYou, [{ number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' }]);
  assert.deepEqual(s.problems, []);
  assert.ok(!Number.isNaN(Date.parse(s.readAt)));
  assert.deepEqual(exec.calls, [
    'gh issue list --repo o/portal --state open --limit 500 --json number,title,labels,url',
    'gh pr list --repo o/portal --state open --json number,headRefName,body,isDraft,statusCheckRollup',
  ]);
});

test('lastWork is the newest commit on any local branch, for putting active projects first', () => {
  const r = project(['v0.1.0']);
  r.git('switch', '-c', 'feat/9-later');
  commitOn(r, '2027-01-05', 'Later work on a branch');
  r.git('switch', '-');
  assert.match(read(r.dir, ghIssues([])).lastWork, /^2027-01-05T12:00:00/);
  const none = read(r.dir, (cmd, args, opts) => (cmd === 'git' && args[0] === 'for-each-ref' ? '' : ghIssues([])(cmd, args, opts)));
  assert.equal(none.lastWork, null);
});

test('progress counts the pieces in progress: building, waiting on a look, stale, merged', () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, ghIssues([
    issue(1, ['finished']), issue(2, ['building']), issue(3, ['finished']),
    issue(4, ['to-look']), issue(5, ['building']), issue(6, ['planned']), issue(7, []),
  ]), [entry('feat/5-on', [5])]);
  assert.deepEqual(s.progress, { building: 1, waiting: 1, stale: 1, merged: 2, total: 5 });
  assert.deepEqual(read(r.dir, ghIssues([issue(6, ['planned'])])).progress, { building: 0, waiting: 0, stale: 0, merged: 0, total: 0 });
});

test('everything merged and nothing building or waiting on his look: ready to ship on his yes', () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, ghIssues([issue(146, ['finished']), issue(150, ['planned']), issue(147, ['finished'])]));
  assert.equal(READY_TO_SHIP, 'everything is merged: ready to ship on your yes');
  assert.deepEqual(s.needsYou, [{ number: null, title: 'v0.47.0', why: READY_TO_SHIP, url: null }]);
});

test('something still being built, or stale: nothing is ready to ship', () => {
  const r = project(['v0.46.0']);
  assert.deepEqual(read(r.dir, ghIssues([issue(146, ['finished']), issue(148, ['building'])]), [entry('feat/148-b', [148])]).needsYou, []);
  assert.deepEqual(read(r.dir, ghIssues([issue(146, ['finished']), issue(148, ['building'])])).needsYou, [], 'stale');
});

test('something waiting on his look: that look waits on him, and the release is not ready', () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, ghIssues([issue(146, ['finished']), issue(143, ['to-look'], 'Work in hand')]));
  assert.deepEqual(s.needsYou, [{ number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' }]);
});

test('only planned work: nothing in progress, nothing waits on him', () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, ghIssues([issue(150, ['planned']), issue(151, [])]));
  assert.deepEqual(s.items.map((i) => i.status), ['not started', 'not started']);
  assert.equal(s.later, 2);
  assert.deepEqual(s.needsYou, []);
});

test('exactly 500 issues back: a problem line, and no guess that the release is ready', () => {
  const r = project(['v0.46.0']);
  const issues = Array.from({ length: 500 }, (_, i) => issue(i + 1, i === 0 ? ['finished'] : []));
  const s = read(r.dir, ghIssues(issues));
  assert.equal(s.progress.merged, 1);
  assert.equal(s.later, 499);
  assert.deepEqual(s.problems, ['showing the 500 newest open issues; older ones are not counted']);
  assert.deepEqual(s.needsYou, []);
  const fewer = read(r.dir, ghIssues(issues.slice(0, 499)));
  assert.deepEqual(fewer.problems, []);
  assert.equal(fewer.needsYou.length, 1);
});

test('no version tag: nothing live, and the next release is v0.1.0', () => {
  const r = project([]);
  const s = read(r.dir, ghIssues([]));
  assert.equal(s.live, null);
  assert.equal(s.next, 'v0.1.0');
  assert.deepEqual(s.items, []);
  assert.equal(s.later, 0);
});

test('a failing gh does not throw: no items and one plain problem', () => {
  const r = project(['v0.46.0']);
  const s = read(r.dir, execWith({ 'gh issue list': new Error('gh issue list failed: not logged in') }));
  assert.deepEqual(s.items, []);
  assert.equal(s.later, 0);
  assert.deepEqual(s.needsYou, []);
  assert.equal(s.problems.length, 1);
  assert.equal(s.problems[0], 'could not read GitHub: could not read the open issues and pull requests of o/portal: gh issue list failed: not logged in');
  assert.deepEqual(s.live, { version: 'v0.46.0', date: '2026-12-08' });
});

test('a failing tag read does not throw: nothing known as live, and one problem', () => {
  const r = project(['v0.46.0']);
  const exec = (cmd, args, opts) => {
    if (cmd === 'git') throw new Error('git tag --list failed: not a git repository');
    return JSON.stringify([issue(146, ['finished'])]);
  };
  const s = read(r.dir, exec);
  assert.equal(s.live, null);
  assert.equal(s.problems.length, 1);
  assert.match(s.problems[0], /^could not read the version tags: /);
  assert.equal(s.next, 'unknown');
  assert.equal(s.items.length, 1);
  assert.deepEqual(s.needsYou, [], 'with the tags unknown, nothing is called ready to ship');
});

/** A new toolkit data folder, removed when the process exits; with `entries`, its board for o/portal holds them. */
function dataFolder(entries) {
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  process.on('exit', () => rmSync(data, { recursive: true, force: true }));
  if (entries) write(data, 'work/o__portal.json', entries);
  return data;
}

const entry = (branch, issues, state = 'building') => ({
  branch, sessionId: 's', title: `#${issues[0]} ${branch}`, issues, paths: [], state, since: '', clone: null, seen: false,
});

test('batches: each session on the board with more than one open item, the later claim taking an issue claimed twice', () => {
  const items = [1, 2, 3, 4, 5, 6].map((number) => ({ number }));
  assert.deepEqual(batchesOf([
    entry('feat/1-pair', [1, 2, 9]), // 9 is not open: left out
    entry('feat/3-alone', [3]), // one issue: no batch
    entry('feat/4-pair', [4, 5], 'handed-over'), // loses 4 to the later claim: one left, no batch
    entry('feat/6-pair', [6, 4]),
  ], items), [
    { branch: 'feat/1-pair', title: '#1 feat/1-pair', state: 'building', issues: [1, 2] },
    { branch: 'feat/6-pair', title: '#6 feat/6-pair', state: 'building', issues: [6, 4] },
  ]);
  assert.deepEqual(batchesOf([], items), []);
});

test('a project carries its batches from the board', () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(12, ['building']), issue(9, ['to-look']), issue(8, ['planned']), issue(5, ['building'])]);
  const data = dataFolder([entry('feat/12-overhaul', [12, 9, 8]), entry('fix/5-one', [5])]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  // #8 is labelled planned, so waiting on you wins over nothing: on the board it is building, and in the batch.
  assert.deepEqual(s.batches, [{ branch: 'feat/12-overhaul', title: '#12 feat/12-overhaul', state: 'building', issues: [12, 9, 8] }]);
  assert.deepEqual(s.problems, []);
  // A merged issue is no part of a batch: with #9 merged, #12 is alone.
  const done = ghIssues([issue(12, ['building']), issue(9, ['finished']), issue(11, ['to-look'])]);
  assert.deepEqual(standing(r.dir, done, new Date(), { dataDir: dataFolder([entry('feat/12-overhaul', [12, 9])]) }).batches, []);
  assert.deepEqual(standing(r.dir, done, new Date(), { dataDir: dataFolder([entry('feat/12-overhaul', [12, 9, 11])]) }).batches,
    [{ branch: 'feat/12-overhaul', title: '#12 feat/12-overhaul', state: 'building', issues: [12, 11] }]);
  // A data folder with no board for the repo: no batches, and no problem.
  const bare = standing(r.dir, exec, new Date(), { dataDir: dataFolder() });
  assert.deepEqual([bare.batches, bare.problems], [[], []]);
});

test('a project carries the jobs running on its board, oldest first; ended ones, none', () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(12, ['building']), issue(9, ['building'])]);
  const job = (task, since, more = {}) => ({ ref: null, agent: 'codex', task, log: null, since, ended: null, result: null, ...more });
  const data = dataFolder([
    { ...entry('feat/12-jobs', [12, 13]), jobs: [
      job('task 4', '2026-12-17T11:00:00.000Z', { log: 'C:/logs/run 4.log', ref: 'thread-4' }),
      job('task 3', '2026-12-17T10:00:00.000Z', { ended: '2026-12-17T10:30:00.000Z', result: 'ok' }),
    ] },
    { ...entry('fix/9-one', [9]), jobs: [job('task 1', '2026-12-17T09:00:00.000Z')] },
    entry('feat/5-none', [5]),
  ]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  assert.deepEqual(s.jobs, [
    { branch: 'fix/9-one', issues: [9], agent: 'codex', task: 'task 1', since: '2026-12-17T09:00:00.000Z', log: null, ref: null },
    { branch: 'feat/12-jobs', issues: [12, 13], agent: 'codex', task: 'task 4', since: '2026-12-17T11:00:00.000Z', log: 'C:/logs/run 4.log', ref: 'thread-4' },
  ]);
});

test('a board that cannot be read: no batches, and one plain problem', () => {
  const r = project(['v0.46.0']);
  const data = dataFolder();
  mkdirSync(join(data, 'work', 'o__portal.json'), { recursive: true }); // a folder where the board's file should be
  const s = standing(r.dir, ghIssues([issue(12, ['building']), issue(9, ['building'])]), new Date(), { dataDir: data });
  assert.deepEqual(s.batches, []);
  assert.equal(s.problems.length, 1);
  assert.match(s.problems[0], /^could not read the board of work in flight: /);
  assert.equal(s.items.length, 2);
});

const LANE_PLAN = ['# Plan', '### Task 1', '**Lane:** Script', '### Task 2', '**Lane:** Panel', '### Task 3', '**Lane:** Script'].join('\n');

/** A worktree of `r` on a new branch, building LANE_PLAN with its first task done; its folder. */
function building(r, branch) {
  const dir = join(mkdtempSync(join(tmpdir(), 'devkit worktree ')), 'tree');
  process.on('exit', () => rmSync(dirname(dir), { recursive: true, force: true }));
  r.git('worktree', 'add', '-b', branch, dir);
  write(dir, 'docs/superpowers/plans/p.md', LANE_PLAN);
  write(dir, '.superpowers/sdd/p/plan-path', 'docs/superpowers/plans/p.md\n');
  write(dir, '.superpowers/sdd/p/progress.md', '# SDD ledger\nTask 1: complete (commits a..b)\n');
  write(dir, '.superpowers/sdd/p/task-2-brief.md', '### Task 2\n');
  return dir;
}

const LANES = [{ name: 'Script', tasks: ['done', 'todo'] }, { name: 'Panel', tasks: ['started'] }];

test('with the data folder, each building entry with a plan carries its lanes', () => {
  const r = project(['v0.46.0']);
  building(r, 'feat/12-lanes');
  building(r, 'fix/5-one');
  const exec = ghIssues([issue(12, ['building']), issue(5, ['to-look'])]);
  const data = dataFolder([entry('feat/12-lanes', [12]), entry('fix/5-one', [5], 'handed-over')]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  // The handed-over entry has a plan too, but only a piece being built shows its lanes.
  assert.deepEqual(s.plans, [{ branch: 'feat/12-lanes', issues: [12], lanes: LANES }]);
  assert.deepEqual(s.problems, []);
});

test('a building entry whose worktree is gone, or holds no plan, or has no issues: no plans and no problem', () => {
  const r = project(['v0.46.0']);
  const gone = building(r, 'feat/7-gone');
  r.git('worktree', 'remove', '--force', gone);
  r.git('worktree', 'add', '-b', 'feat/8-bare', join(dirname(building(r, 'feat/9-no-issues')), 'bare'));
  const exec = ghIssues([issue(7, ['building']), issue(8, ['building']), issue(9, ['building'])]);
  const data = dataFolder([entry('feat/7-gone', [7]), entry('feat/8-bare', [8]), { ...entry('feat/9-no-issues', [9]), issues: [] },
    entry('feat/10-never-made', [10])]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  assert.deepEqual([s.plans, s.problems], [[], []]);
});

test('a failing git worktree list: no plans and no problem line', () => {
  const r = project(['v0.46.0']);
  building(r, 'feat/12-lanes');
  const gh = fakeExec({ 'gh issue list': JSON.stringify([issue(12, ['building'])]), 'gh pr list': '[]' });
  const exec = (cmd, args, opts) => {
    if (cmd === 'git' && args[0] === 'worktree') throw new Error('git worktree failed');
    return cmd === 'git' ? run(cmd, args, opts) : gh(cmd, args, opts);
  };
  const s = standing(r.dir, exec, new Date(), { dataDir: dataFolder([entry('feat/12-lanes', [12])]) });
  assert.deepEqual([s.plans, s.problems], [[], []]);
  assert.equal(s.items.length, 1);
});

test('no building entry on the board: git worktree list is not run', () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(12, ['to-look'])]);
  const calls = [];
  const watched = (cmd, args, opts) => (calls.push(`${cmd} ${args[0]}`), exec(cmd, args, opts));
  standing(r.dir, watched, new Date(), { dataDir: dataFolder([entry('feat/12-lanes', [12], 'handed-over')]) });
  assert.ok(!calls.includes('git worktree'), calls.join(', '));
});

test('a problem line: a plain reason, then the error cut to 120 characters, the home folder as ~', () => {
  const r = project(['v0.46.0']);
  const home = homedir();
  const long = `gh failed: config at ${join(home, 'AppData', 'gh')} ${'x'.repeat(200)}
second line`;
  const s = read(r.dir, execWith({ 'gh issue list': new Error(long) }));
  const [line] = s.problems;
  assert.ok(line.startsWith('could not read GitHub: could not read the open issues and pull requests of o/portal: gh failed: config at ~'), line);
  assert.ok(!line.includes(home));
  assert.ok(!line.includes('second line'));
  const detail = line.slice('could not read GitHub: '.length);
  assert.equal(detail.length, 120);
  assert.ok(detail.endsWith('…'));
});

test('missing or invalid settings throw SettingsError; no data folder is refused', () => {
  const r = tempRepo();
  assert.throws(() => read(r.dir, ghIssues([])), SettingsError);
  write(r.dir, '.claude/dev-toolkit.json', '{ not json');
  assert.throws(() => read(r.dir, ghIssues([])), SettingsError);
  assert.throws(() => standing(project().dir, ghIssues([])), /data folder/);
});

test('the CLI prints the project in the dashboard\'s text form, or as JSON', async () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(143, ['to-look'], 'Work in hand')]);
  const printed = [];
  const data = dataFolder();
  await main(['--cwd', r.dir, '--data', data], { exec, out: (t) => printed.push(t) });
  const lines = printed.join('\n').split('\n');
  assert.equal(lines[0], 'NEEDS YOU');
  assert.match(lines[1], /^ {2}Portal {2}#143 Work in hand {2}waiting on you$/);
  assert.ok(lines.some((l) => /^Portal {2}next v0\.47\.0 {2}1 waiting on you {2}live v0\.46\.0 \(2026-12-08\)$/.test(l)), lines.join('\n'));
  printed.length = 0;
  await main(['--cwd', r.dir, '--data', data, '--json'], { exec, out: (t) => printed.push(t) });
  assert.equal(JSON.parse(printed.join('\n')).project, 'Portal');
  // --data names the toolkit's data folder, for the board.
  printed.length = 0;
  await main(['--cwd', r.dir, '--data', dataFolder([entry('feat/143-two', [143, 144])]), '--json'], {
    exec: ghIssues([issue(143, ['to-look']), issue(144, ['building'])]), out: (t) => printed.push(t),
  });
  assert.deepEqual(JSON.parse(printed.join('\n')).batches.map((b) => b.issues), [[143, 144]]);
  await assert.rejects(main(['--cwd', r.dir, '--data'], { exec, out: () => {} }), /--data needs a folder/);
  await assert.rejects(main(['--cwd', r.dir], { exec, out: () => {} }), /--data needs a folder/);
});

test('the CLI explains bad settings and fails, from a path with a space', () => {
  const r = tempRepo();
  const res = spawnSync(process.execPath, [SCRIPT, '--cwd', r.dir, '--data', dataFolder()], { encoding: 'utf8' });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /dev-toolkit\.json is missing/);
});

test('each piece being built carries its progress on its lead issue: commits past origin/develop, the last one, and its plan ticked of total', () => {
  const r = project(['v0.46.0']);
  r.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  const dir = join(mkdtempSync(join(tmpdir(), 'devkit worktree ')), 'tree');
  process.on('exit', () => rmSync(dirname(dir), { recursive: true, force: true }));
  r.git('worktree', 'add', '-q', '-b', 'feat/12-lanes', dir);
  const git = (...args) => run('git', args, { cwd: dir });
  write(dir, 'docs/superpowers/plans/2026-12-18-lanes.md', '# Plan\n- [x] one\n- [x] two\n- [ ] three\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'The plan.\n\nReports: #12');
  write(dir, 'a.txt', 'a\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'Refresh brings the sections up as one pull request.\n\nReports: #12');
  // The worktree's own copy of the plan, ticked further and not committed, is what counts.
  write(dir, 'docs/superpowers/plans/2026-12-18-lanes.md', '# Plan\n- [x] one\n- [x] two\n- [X] three\n- [ ] four\n');
  const s = read(r.dir, ghIssues([issue(12, ['building']), issue(13, ['building']), issue(9, ['building'])]),
    [entry('feat/12-lanes', [12, 13]), entry('fix/9-gone', [9])]);
  const work = s.items.find((i) => i.number === 12).work;
  assert.equal(work.commits, 2);
  assert.equal(work.subject, 'Refresh brings the sections up as one pull request.');
  assert.ok(!Number.isNaN(Date.parse(work.at)));
  assert.deepEqual(work.plan, { done: 3, total: 4 });
  // Only the lead issue carries it; a branch with no ref here, none, and no problem.
  assert.equal(s.items.find((i) => i.number === 13).work, null);
  assert.equal(s.items.find((i) => i.number === 9).work, null);
  assert.deepEqual(s.problems, []);
});

test("an issue waiting on his merge carries its pull request's draft and checks, as the roadmap's reading gives them", () => {
  const r = project(['v0.46.0']);
  const prs = [{ number: 61, headRefName: 'feat/1-look', body: 'Reports: #1', isDraft: true, statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'FAILURE' }] },
    { number: 62, headRefName: 'feat/2-ok', body: '', isDraft: false, statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }, { state: 'PENDING' }] }];
  const s = read(r.dir, ghIssues([issue(1, ['to-look']), issue(2, ['to-look']), issue(3, ['to-look'])], prs));
  assert.deepEqual(s.items.map((i) => [i.number, i.pullRequest, i.draft, i.checks]), [[1, 61, true, 'failing'], [2, 62, false, 'pending'], [3, null, null, null]]);
});

test("an issue still out carries the session holding it on the board, where its Merge button is; the later claim wins, and none for merged or not started", () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(1, ['to-look']), issue(2, ['building']), issue(3, ['finished']), issue(4, ['planned']), issue(5, ['to-look'])]);
  const s = read(r.dir, exec, [
    { ...entry('feat/1-old', [1, 2], 'handed-over'), sessionId: 'old' },
    { ...entry('feat/1-look', [1, 3]), sessionId: 'abc' },
    { ...entry('feat/5-none', [5]), sessionId: null },
  ]);
  assert.deepEqual(s.items.map((i) => [i.number, i.session]), [[1, 'abc'], [5, null], [2, 'old'], [3, null], [4, null]]);
});

test("the pieces the app's Merge button merged, waiting on finish.mjs --after-merge, are read from GitHub; none without a board", () => {
  const r = tempRepo();
  write(r.dir, '.claude/dev-toolkit.json', { ...settings, branches: { develop: 'develop' } });
  r.git('add', '.');
  r.git('commit', '-m', 'Settings');
  const merged = [{ number: 7, title: 'Bills', url: 'u', headRefName: 'feat/12-bills', baseRefName: 'develop', body: 'Reports: #12', mergedAt: '2026-12-10T00:00:00Z' }];
  const exec = execWith({ 'gh issue list': JSON.stringify([issue(12, ['to-look'])]), 'gh pr list --repo o/portal --state merged': JSON.stringify(merged) });
  const s = read(r.dir, exec, [entry('feat/12-bills', [12], 'handed-over'), entry('feat/13-due', [13])]);
  assert.deepEqual(s.afterMerge, [{ branch: 'feat/12-bills', pullRequest: 7 }]);
  assert.deepEqual(read(r.dir, execWith({ 'gh issue list': '[]' })).afterMerge, []);
  const down = execWith({ 'gh issue list': '[]', 'gh pr list --repo o/portal --state merged': new Error('offline') });
  const failed = read(r.dir, down, [entry('feat/12-bills', [12], 'handed-over')]);
  assert.deepEqual(failed.afterMerge, []);
  assert.match(failed.problems.join('\n'), /could not read the merged pull requests: offline/);
});

test('the text names the session holding a look that waits on him, where its Merge button is (#85)', async () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(143, ['to-look'], 'Work in hand')]);
  const printed = [];
  await main(['--cwd', r.dir, '--data', dataFolder([entry('feat/143-work', [143], 'handed-over')])], { exec, out: (t) => printed.push(t) });
  assert.match(printed.join('\n'), /#143 Work in hand\s+waiting on you, in #143 feat\/143-work/);
});
