import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUS_LABELS } from '../plugins/devkit/scripts/labels.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { SettingsError } from '../plugins/devkit/scripts/lib/settings.mjs';
import { READY_TO_SHIP, batchesOf, main, standing } from '../plugins/devkit/scripts/standing.mjs';
import { fakeExec, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'standing.mjs');

const settings = { toolkit: '0.1.0', project: 'Portal', repo: 'o/portal', level: 'managed', commands: { check: 'npm test' } };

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
  const gh = fakeExec(table);
  const exec = (cmd, args, opts) => (cmd === 'git' ? run(cmd, args, opts) : gh(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}
const ghIssues = (issues) => execWith({ 'gh issue list': JSON.stringify(issues) });

test('the status order follows the labels', () => {
  assert.deepEqual(STATUS_LABELS, ['planned', 'building', 'to-look', 'finished']);
});

test('an old label is read as its new one; two statuses count at the one furthest along', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, ghIssues([
    issue(1, ['to-look']), issue(2, ['handed-over']), issue(3, ['in-release']), issue(4, ['finished']),
    issue(5, ['building']), issue(6, ['building', 'in-release']),
  ]));
  assert.deepEqual(s.items.map((i) => [i.number, i.status]), [
    [1, 'to-look'], [2, 'building'], [5, 'building'], [3, 'finished'], [4, 'finished'], [6, 'finished'],
  ]);
});

test('a project: live version and date, next release, items waiting on him first and finished last, later', () => {
  const r = project(['v0.45.0', 'v0.46.0', 'not-a-version']);
  const exec = ghIssues([
    issue(150, ['planned']),
    issue(151, ['planned', 'building']),
    issue(146, ['handed-over'], 'Log time from chat'),
    issue(160, []),
    issue(143, ['bug', 'to-look'], 'Work in hand'),
    issue(147, ['in-release'], 'Waiting sheets'),
    issue(161, ['bug']),
    issue(149, ['building', 'handed-over']),
  ]);
  const tagsBefore = r.git('tag', '--list');
  const statusBefore = r.git('status', '--porcelain');

  const s = standing(r.dir, exec);

  assert.equal(r.git('tag', '--list'), tagsBefore);
  assert.equal(r.git('status', '--porcelain'), statusBefore);
  assert.equal(s.project, 'Portal');
  assert.equal(s.repo, 'o/portal');
  assert.equal(s.folder, r.dir, 'the project names its folder');
  assert.equal(s.level, 'managed');
  assert.equal(s.shipping, 'light');
  assert.deepEqual(s.live, { version: 'v0.46.0', date: '2026-12-08' });
  assert.equal(s.next, 'v0.47.0');
  assert.deepEqual(s.items.map((i) => [i.number, i.status]), [
    [143, 'to-look'], [146, 'building'], [149, 'building'], [151, 'building'], [147, 'finished'],
  ]);
  assert.deepEqual(s.items[4], { number: 147, title: 'Waiting sheets', status: 'finished', url: 'https://github.com/o/portal/issues/147' });
  assert.equal(s.later, 3, 'planned and unlabelled issues are later');
  assert.deepEqual(s.needsYou, [{ number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' }]);
  assert.deepEqual(s.problems, []);
  assert.ok(!Number.isNaN(Date.parse(s.readAt)));
  assert.deepEqual(exec.calls, ['gh issue list --repo o/portal --state open --limit 200 --json number,title,labels,url']);
});

test('lastWork is the newest commit on any local branch, for putting active projects first', () => {
  const r = project(['v0.1.0']);
  r.git('switch', '-c', 'feat/9-later');
  commitOn(r, '2027-01-05', 'Later work on a branch');
  r.git('switch', '-');
  assert.match(standing(r.dir, ghIssues([])).lastWork, /^2027-01-05T12:00:00/);
  const none = standing(r.dir, (cmd, args, opts) => (cmd === 'git' && args[0] === 'for-each-ref' ? '' : ghIssues([])(cmd, args, opts)));
  assert.equal(none.lastWork, null);
});

test('progress counts the pieces in progress: building, waiting on a look, finished', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, ghIssues([
    issue(1, ['finished']), issue(2, ['handed-over']), issue(3, ['in-release']),
    issue(4, ['to-look']), issue(5, ['building']), issue(6, ['planned']), issue(7, []),
  ]));
  assert.deepEqual(s.progress, { total: 5, building: 2, waiting: 1, finished: 2 });
  assert.deepEqual(standing(r.dir, ghIssues([issue(6, ['planned'])])).progress, { total: 0, building: 0, waiting: 0, finished: 0 });
});

test('everything finished and nothing building or waiting on his look: ready to ship on his yes', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, ghIssues([issue(146, ['finished']), issue(150, ['planned']), issue(147, ['in-release'])]));
  assert.equal(READY_TO_SHIP, 'everything is finished: ready to ship on your yes');
  assert.deepEqual(s.needsYou, [{ number: null, title: 'v0.47.0', why: READY_TO_SHIP, url: null }]);
});

test('something still being built: nothing is ready to ship', () => {
  const r = project(['v0.46.0']);
  assert.deepEqual(standing(r.dir, ghIssues([issue(146, ['finished']), issue(148, ['building'])])).needsYou, []);
  assert.deepEqual(standing(r.dir, ghIssues([issue(146, ['finished']), issue(148, ['handed-over'])])).needsYou, []);
});

test('something waiting on his look: that look waits on him, and the release is not ready', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, ghIssues([issue(146, ['finished']), issue(143, ['to-look'], 'Work in hand')]));
  assert.deepEqual(s.needsYou, [{ number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143' }]);
});

test('only planned work: nothing in progress, nothing waits on him', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, ghIssues([issue(150, ['planned']), issue(151, [])]));
  assert.deepEqual(s.items, []);
  assert.equal(s.later, 2);
  assert.deepEqual(s.needsYou, []);
});

test('exactly 200 issues back: a problem line, and no guess that the release is ready', () => {
  const r = project(['v0.46.0']);
  const issues = Array.from({ length: 200 }, (_, i) => issue(i + 1, i === 0 ? ['finished'] : []));
  const s = standing(r.dir, ghIssues(issues));
  assert.equal(s.items.length, 1);
  assert.equal(s.later, 199);
  assert.deepEqual(s.problems, ['showing the 200 newest open issues; older ones are not counted']);
  assert.deepEqual(s.needsYou, []);
  const fewer = standing(r.dir, ghIssues(issues.slice(0, 199)));
  assert.deepEqual(fewer.problems, []);
  assert.equal(fewer.needsYou.length, 1);
});

test('no version tag: nothing live, and the next release is v0.1.0', () => {
  const r = project([]);
  const s = standing(r.dir, ghIssues([]));
  assert.equal(s.live, null);
  assert.equal(s.next, 'v0.1.0');
  assert.deepEqual(s.items, []);
  assert.equal(s.later, 0);
});

test('a failing gh does not throw: no items and one plain problem', () => {
  const r = project(['v0.46.0']);
  const s = standing(r.dir, execWith({ 'gh issue list': new Error('gh issue list failed: not logged in') }));
  assert.deepEqual(s.items, []);
  assert.equal(s.later, 0);
  assert.deepEqual(s.needsYou, []);
  assert.equal(s.problems.length, 1);
  assert.equal(s.problems[0], 'could not read GitHub issues: gh issue list failed: not logged in');
  assert.deepEqual(s.live, { version: 'v0.46.0', date: '2026-12-08' });
});

test('a failing tag read does not throw: nothing known as live, and one problem', () => {
  const r = project(['v0.46.0']);
  const exec = (cmd, args, opts) => {
    if (cmd === 'git') throw new Error('git tag --list failed: not a git repository');
    return JSON.stringify([issue(146, ['finished'])]);
  };
  const s = standing(r.dir, exec);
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

test('with the data folder, a project carries its batches from the board; without it, none', () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(12, ['building']), issue(9, ['handed-over']), issue(8, ['planned']), issue(5, ['building'])]);
  const data = dataFolder([entry('feat/12-overhaul', [12, 9, 8]), entry('fix/5-one', [5])]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  // #8 is planned, so not an item: the batch is #12 and #9, its lead first.
  assert.deepEqual(s.batches, [{ branch: 'feat/12-overhaul', title: '#12 feat/12-overhaul', state: 'building', issues: [12, 9] }]);
  assert.deepEqual(s.problems, []);
  assert.deepEqual(standing(r.dir, exec).batches, []);
  // A finished issue is no part of a batch: with #9 finished, #12 is alone.
  const done = ghIssues([issue(12, ['building']), issue(9, ['finished']), issue(11, ['to-look'])]);
  assert.deepEqual(standing(r.dir, done, new Date(), { dataDir: dataFolder([entry('feat/12-overhaul', [12, 9])]) }).batches, []);
  assert.deepEqual(standing(r.dir, done, new Date(), { dataDir: dataFolder([entry('feat/12-overhaul', [12, 9, 11])]) }).batches,
    [{ branch: 'feat/12-overhaul', title: '#12 feat/12-overhaul', state: 'building', issues: [12, 11] }]);
  // A data folder with no board for the repo: no batches, and no problem.
  const bare = standing(r.dir, exec, new Date(), { dataDir: dataFolder() });
  assert.deepEqual([bare.batches, bare.problems], [[], []]);
});

test('with the data folder, a project carries the jobs running on its board, oldest first; ended ones and no data folder, none', () => {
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
  assert.deepEqual(standing(r.dir, exec).jobs, []);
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
  const exec = ghIssues([issue(12, ['building']), issue(5, ['handed-over'])]);
  const data = dataFolder([entry('feat/12-lanes', [12]), entry('fix/5-one', [5], 'handed-over')]);
  const s = standing(r.dir, exec, new Date(), { dataDir: data });
  // The handed-over entry has a plan too, but only a piece being built shows its lanes.
  assert.deepEqual(s.plans, [{ branch: 'feat/12-lanes', issues: [12], lanes: LANES }]);
  assert.deepEqual(s.problems, []);
  assert.deepEqual(standing(r.dir, exec).plans, [], 'without the data folder, none');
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
  const gh = fakeExec({ 'gh issue list': JSON.stringify([issue(12, ['building'])]) });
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
  const exec = ghIssues([issue(12, ['handed-over'])]);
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
  const s = standing(r.dir, execWith({ 'gh issue list': new Error(long) }));
  const [line] = s.problems;
  assert.ok(line.startsWith('could not read GitHub issues: gh failed: config at ~'), line);
  assert.ok(!line.includes(home));
  assert.ok(!line.includes('second line'));
  const detail = line.slice('could not read GitHub issues: '.length);
  assert.equal(detail.length, 120);
  assert.ok(detail.endsWith('…'));
});

test('missing or invalid settings throw SettingsError', () => {
  const r = tempRepo();
  assert.throws(() => standing(r.dir, ghIssues([])), SettingsError);
  write(r.dir, '.claude/dev-toolkit.json', '{ not json');
  assert.throws(() => standing(r.dir, ghIssues([])), SettingsError);
});

test('the CLI prints the project in the dashboard\'s text form, or as JSON', async () => {
  const r = project(['v0.46.0']);
  const exec = ghIssues([issue(143, ['to-look'], 'Work in hand')]);
  const printed = [];
  await main(['--cwd', r.dir], { exec, out: (t) => printed.push(t) });
  const lines = printed.join('\n').split('\n');
  assert.equal(lines[0], 'NEEDS YOU');
  assert.match(lines[1], /^ {2}Portal {2}#143 Work in hand {2}waiting on you$/);
  assert.ok(lines.some((l) => /^Portal {2}next v0\.47\.0 {2}1 waiting on you {2}live v0\.46\.0 \(2026-12-08\)$/.test(l)), lines.join('\n'));
  printed.length = 0;
  await main(['--cwd', r.dir, '--json'], { exec, out: (t) => printed.push(t) });
  assert.equal(JSON.parse(printed.join('\n')).project, 'Portal');
  // --data names the toolkit's data folder, for the batches on its board.
  printed.length = 0;
  await main(['--cwd', r.dir, '--data', dataFolder([entry('feat/143-two', [143, 144])]), '--json'], {
    exec: ghIssues([issue(143, ['to-look']), issue(144, ['building'])]), out: (t) => printed.push(t),
  });
  assert.deepEqual(JSON.parse(printed.join('\n')).batches.map((b) => b.issues), [[143, 144]]);
  await assert.rejects(main(['--cwd', r.dir, '--data'], { exec, out: () => {} }), /--data needs a folder/);
});

test('the CLI explains bad settings and fails, from a path with a space', () => {
  const r = tempRepo();
  const res = spawnSync(process.execPath, [SCRIPT, '--cwd', r.dir], { encoding: 'utf8' });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /dev-toolkit\.json is missing/);
});
