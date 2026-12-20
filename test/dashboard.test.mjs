import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  byActivity, dashboard, defaultRoot, gatherNeedsYou, main, projectsUnder, renderHtml, renderText,
} from '../plugins/devkit/scripts/dashboard.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { fakeExec } from './helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '..', 'plugins', 'devkit', 'scripts', 'dashboard.mjs');
const CONFIG = join(HERE, '..', 'plugins', 'devkit', 'config.json');

const made = [];
process.on('exit', () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
/** A new empty folder whose name holds a space. */
function tempDir(prefix = 'devkit dashboard ') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** A git repo at root/name with settings for `repo`, and one version tag. */
function project(root, name, { project: title, repo, tag }) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  const git = (...args) => run('git', args, { cwd: dir });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Devkit Test');
  git('config', 'user.email', 'devkit-test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write(dir, '.claude/dev-toolkit.json', { project: title, repo, commands: { check: 'npm test' } });
  git('add', '.');
  git('commit', '-m', 'Settings');
  if (tag) git('tag', tag);
  return dir;
}

const issue = (repo, number, labels, title = `Issue ${number}`) => ({
  number, title, labels: labels.map((name) => ({ name })), url: `https://github.com/${repo}/issues/${number}`,
});

/** git runs for real; gh answers from the table. */
function execWith(table) {
  const gh = fakeExec({ 'gh pr list': '[]', ...table });
  return (cmd, args, opts) => (cmd === 'git' ? run(cmd, args, opts) : gh(cmd, args, opts));
}

/** A projects folder: two projects, one with broken settings, and folders that are not projects. */
function projectsFolder() {
  const root = tempDir();
  project(root, 'Timber Frame Analyzer', { project: 'Timber Frame Analyzer', repo: 'o/timber', tag: 'v0.52.0' });
  project(root, 'nsb portal', { project: 'NSB portal', repo: 'o/portal', tag: 'v0.46.0' });
  write(root, 'broken/.claude/dev-toolkit.json', '{ not json');
  mkdirSync(join(root, 'no settings'));
  write(root, 'group/inner/.claude/dev-toolkit.json', { project: 'Too deep' });
  write(root, 'a file.txt', 'not a folder');
  return root;
}

const portalIssues = [
  issue('o/portal', 147, ['finished'], 'Waiting sheets'),
  issue('o/portal', 143, ['to-look'], 'Work in hand'),
  issue('o/portal', 150, []),
];
const timberIssues = [issue('o/timber', 12, ['building'], 'App rename')];

test('projectsUnder: the direct subfolders holding settings, sorted by name', () => {
  const root = projectsFolder();
  assert.deepEqual(projectsUnder(root), ['broken', 'nsb portal', 'Timber Frame Analyzer'].map((n) => join(root, n)));
});

test('projectsUnder: two folders for one repo show once; a real clone beats a worktree, else the first by name', () => {
  const root = tempDir();
  project(root, 'z clone', { project: 'Portal', repo: 'o/portal' });
  write(root, 'a worktree/.git', 'gitdir: elsewhere');
  write(root, 'a worktree/.claude/dev-toolkit.json', { project: 'Portal', repo: 'o/portal', commands: { check: 'npm test' } });
  project(root, 'm first', { project: 'Timber', repo: 'o/timber' });
  project(root, 'n second', { project: 'Timber', repo: 'o/timber' });
  assert.deepEqual(projectsUnder(root), ['m first', 'z clone'].map((n) => join(root, n)));
});

test('dashboard: a repo found in two folders carries a problem line naming the other', () => {
  const root = tempDir();
  project(root, 'z clone', { project: 'Portal', repo: 'o/portal' });
  write(root, 'a worktree/.git', 'gitdir: elsewhere');
  write(root, 'a worktree/.claude/dev-toolkit.json', { project: 'Portal', repo: 'o/portal', commands: { check: 'npm test' } });
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({ 'gh issue list --repo o/portal': '[]' }));
  assert.equal(d.projects.length, 1);
  assert.ok(d.projects[0].problems.includes(`also found in ${join(root, 'a worktree')}`), d.projects[0].problems.join('; '));
});

/** A project at root/name whose folder is on feat/school-site, a branch without the settings file. */
function offMain(root, name, opts) {
  const dir = project(root, name, opts);
  const git = (...args) => run('git', args, { cwd: dir });
  git('checkout', '-q', '-b', 'feat/school-site');
  git('rm', '-q', '.claude/dev-toolkit.json');
  git('commit', '-q', '-m', 'A branch without the settings');
  return { dir, git };
}

test('dashboard: a project whose folder is on a branch without the settings is found through its worktree on main, once, under its own folder', () => {
  const root = tempDir();
  const { dir, git } = offMain(root, 'wabi sabi', { project: 'Wabi Sabi web', repo: 'o/wabi' });
  // A worktree on another branch, whose settings name the project otherwise: main's win.
  git('branch', 'old', 'main');
  git('worktree', 'add', '-q', '.claude/worktrees/old', 'old');
  write(join(dir, '.claude/worktrees/old'), '.claude/dev-toolkit.json', { project: 'Old name', repo: 'o/wabi', commands: { check: 'npm test' } });
  git('worktree', 'add', '-q', '.claude/worktrees/main', 'main');

  assert.deepEqual(projectsUnder(root), [dir]);
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({ 'gh issue list --repo o/wabi': JSON.stringify([issue('o/wabi', 61, ['building'], 'School site match')]) }));
  assert.equal(d.projects.length, 1);
  const [wabi] = d.projects;
  assert.equal(wabi.project, 'Wabi Sabi web');
  assert.equal(wabi.folder, dir);
  assert.deepEqual(wabi.items.map((i) => i.number), [61]);
  assert.ok(wabi.problems.includes('its folder is on feat/school-site, not main'), wabi.problems.join('; '));
});

test('dashboard: a clone on main and a folder of the same repo on a feature branch are listed once, the clone kept', () => {
  const root = tempDir();
  offMain(root, 'a feature folder', { project: 'Portal', repo: 'o/portal' }).git('worktree', 'add', '-q', '.claude/worktrees/main', 'main');
  const clone = project(root, 'z clone', { project: 'Portal', repo: 'o/portal' });
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({ 'gh issue list --repo o/portal': '[]' }));
  assert.deepEqual(d.projects.map((p) => p.folder), [clone]);
  assert.ok(d.projects[0].problems.includes(`also found in ${join(root, 'a feature folder')}`), d.projects[0].problems.join('; '));
});

test('dashboard: with no worktree holding the settings, they are read from the main branch through git', () => {
  const root = tempDir();
  const { dir } = offMain(root, 'wabi sabi', { project: 'Wabi Sabi web', repo: 'o/wabi' });
  assert.deepEqual(projectsUnder(root), [dir]);
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({ 'gh issue list --repo o/wabi': '[]' }));
  assert.deepEqual(d.projects.map((p) => [p.project, p.folder]), [['Wabi Sabi web', dir]]);
  assert.ok(d.projects[0].problems.includes('its folder is on feat/school-site, not main'), d.projects[0].problems.join('; '));
});

test('dashboard: the main branch is the one origin/HEAD names', () => {
  const root = tempDir();
  const dir = join(root, 'trunk project');
  mkdirSync(dir);
  const git = (...args) => run('git', args, { cwd: dir });
  git('init', '-q', '-b', 'trunk');
  git('config', 'user.name', 'Devkit Test');
  git('config', 'user.email', 'devkit-test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write(dir, '.claude/dev-toolkit.json', { project: 'Trunk', repo: 'o/trunk', branches: { main: 'trunk' }, commands: { check: 'npm test' } });
  git('add', '.');
  git('commit', '-q', '-m', 'Settings');
  git('update-ref', 'refs/remotes/origin/trunk', 'trunk');
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
  git('checkout', '-q', '-b', 'feat/x');
  git('branch', '-q', '-D', 'trunk');
  git('rm', '-q', '.claude/dev-toolkit.json');
  git('commit', '-q', '-m', 'A branch without the settings');
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({ 'gh issue list --repo o/trunk': '[]' }));
  assert.deepEqual(d.projects.map((p) => p.project), ['Trunk']);
  assert.ok(d.projects[0].problems.includes('its folder is on feat/x, not trunk'), d.projects[0].problems.join('; '));
});

test('dashboard: a git folder with no settings on its main branch, and a plain folder, are not projects', () => {
  const root = tempDir();
  const repo = join(root, 'just a repo');
  mkdirSync(repo);
  run('git', ['init', '-q', '-b', 'main'], { cwd: repo });
  write(repo, 'README.md', 'no toolkit here');
  mkdirSync(join(root, 'plain folder'));
  // A repo around the root: git in the plain folder would find it, and its settings, if it were asked.
  const around = project(tempDir(), 'around', { project: 'Around', repo: 'o/around' });
  mkdirSync(join(around, 'inner'));
  assert.deepEqual(projectsUnder(root), []);
  assert.deepEqual(projectsUnder(around), []);
  assert.deepEqual(dashboard({ root, data: tempDir('devkit data ') }, execWith({})).projects, []);
});

test('dashboard: settings on the main branch that are not JSON list the folder with its settings problem', () => {
  const root = tempDir();
  const { dir, git } = offMain(root, 'broken main', { project: 'Broken', repo: 'o/broken' });
  git('checkout', '-q', 'main');
  write(dir, '.claude/dev-toolkit.json', '{ not json');
  git('commit', '-q', '-am', 'Broken settings');
  git('checkout', '-q', 'feat/school-site');
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({}));
  assert.equal(d.projects.length, 1);
  assert.equal(d.projects[0].folder, dir);
  assert.match(d.projects[0].problems[0], /dev-toolkit\.json is invalid/);
});

test('dashboard: every project, the broken one with its problem, and what needs him', () => {
  const root = projectsFolder();
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const d = dashboard({ root, data: tempDir('devkit data ') }, exec);
  assert.ok(!Number.isNaN(Date.parse(d.at)));
  assert.equal(d.root, root);
  assert.deepEqual(d.projects.map((p) => p.project), ['NSB portal', 'Timber Frame Analyzer', 'broken'], 'a project that cannot be read comes last');
  const [portal, timber, broken] = d.projects;
  assert.equal(broken.folder, join(root, 'broken'));
  assert.equal(broken.problems.length, 1);
  assert.match(broken.problems[0], /dev-toolkit\.json is invalid/);
  assert.deepEqual(portal.live.version, 'v0.46.0');
  assert.equal(portal.later, 1);
  assert.deepEqual(timber.items.map((i) => i.number), [12]);
  assert.deepEqual(d.needsYou, [{ project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on you', url: 'https://github.com/o/portal/issues/143', session: null }]);
});

test('dashboard: with the data folder, each project carries the batches on its board', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  write(data, 'work/o__portal.json', [
    { branch: 'feat/143-two-at-once', sessionId: 's', title: '#143 two at once', issues: [143, 147, 148], paths: [], state: 'handed-over' },
  ]);
  const exec = execWith({
    // #147 is merged: no session's work any more, so not in the batch.
    'gh issue list --repo o/portal': JSON.stringify([...portalIssues, issue('o/portal', 148, ['building'], 'Crew')]),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const batches = (d) => Object.fromEntries(d.projects.map((p) => [p.project, p.batches]));
  assert.deepEqual(batches(dashboard({ root, data }, exec)), {
    'NSB portal': [{ branch: 'feat/143-two-at-once', title: '#143 two at once', state: 'handed-over', issues: [143, 148] }],
    'Timber Frame Analyzer': [],
    broken: undefined,
  });
  assert.deepEqual(batches(dashboard({ root, data: tempDir('devkit data ') }, exec))['NSB portal'], []);
  // The CLI reads the board from its --data folder.
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], { exec, out: (t) => printed.push(t) });
  assert.deepEqual(JSON.parse(printed.join('\n')).projects[0].batches.map((b) => b.issues), [[143, 148]]);
});

test('dashboard: each project carries the plans of its building pieces, and --json prints them; the page and text do not', async () => {
  const root = projectsFolder();
  const tree = join(tempDir('devkit worktree '), 'feat 143');
  run('git', ['worktree', 'add', '-b', 'feat/143-lanes', tree], { cwd: join(root, 'nsb portal') });
  write(tree, 'docs/superpowers/plans/p.md', '### Task 1\n**Lane:** Dashboard script\n### Task 2\n**Lane:** Panel card\n');
  write(tree, '.superpowers/sdd/p/plan-path', 'docs/superpowers/plans/p.md\n');
  write(tree, '.superpowers/sdd/p/progress.md', 'Task 2: complete\n');
  const data = tempDir('devkit data ');
  write(data, 'work/o__portal.json', [
    { branch: 'feat/143-lanes', sessionId: 's', title: '#143 lanes', issues: [143], paths: [], state: 'building' },
  ]);
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const lanes = [{ name: 'Dashboard script', tasks: ['todo'] }, { name: 'Panel card', tasks: ['done'] }];
  const d = dashboard({ root, data }, exec);
  const plans = Object.fromEntries(d.projects.map((p) => [p.project, p.plans]));
  assert.deepEqual(plans, {
    'NSB portal': [{ branch: 'feat/143-lanes', issues: [143], lanes }],
    'Timber Frame Analyzer': [],
    broken: undefined,
  });
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], { exec, out: (t) => printed.push(t) });
  const portal = JSON.parse(printed.join('\n')).projects.find((p) => p.project === 'NSB portal');
  assert.deepEqual(portal.plans, [{ branch: 'feat/143-lanes', issues: [143], lanes }]);
  for (const shown of [renderText(d), renderHtml(d)]) assert.doesNotMatch(shown, /Dashboard script|Panel card/);
});

test('dashboard --json: each project carries its running jobs, for the side panel: branch, issues, agent, task, since, log and ref', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  const job = (task, since, more = {}) => ({ ref: null, agent: 'codex', task, log: null, since, ended: null, result: null, ...more });
  write(data, 'work/o__portal.json', [
    { branch: 'feat/146-log', sessionId: 's', title: '#146', issues: [146], paths: [], state: 'building', jobs: [
      job('task 3', '2026-12-17T10:00:00.000Z', { log: 'C:/logs/run 3.log', ref: 'thread-3' }),
      job('task 2', '2026-12-17T09:00:00.000Z', { ended: '2026-12-17T09:30:00.000Z', result: 'ok' }),
    ] },
  ]);
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], { exec, out: (t) => printed.push(t) });
  const projects = Object.fromEntries(JSON.parse(printed.join('\n')).projects.map((p) => [p.project, p.jobs]));
  assert.deepEqual(projects, {
    'NSB portal': [{ branch: 'feat/146-log', issues: [146], agent: 'codex', task: 'task 3', since: '2026-12-17T10:00:00.000Z', log: 'C:/logs/run 3.log', ref: 'thread-3' }],
    'Timber Frame Analyzer': [],
    broken: undefined,
  });
});

test('dashboard --json: with the data folder, each project carries its Architect and every builder on its board, and no roles', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  write(data, 'roles/o__portal.json', {
    sessionId: 'r1', title: 'NP Integrator · v0.48.0', since: '2026-12-17T09:00:00.000Z', agent: 'claude',
    architect: { sessionId: 'a1', title: 'NP Architect · RC v0.48.0', since: '2026-12-16T09:00:00.000Z', agent: 'claude' },
  });
  write(data, 'work/o__portal.json', [
    { branch: 'feat/143-work', sessionId: 'b1', title: 'NP Builder #143 · work', issues: [143], paths: [], state: 'building' },
    { branch: 'feat/150-pair', sessionId: 'b2', title: 'NP Builder #150 · pair', issues: [150, 147], paths: [], state: 'handed-over' },
  ]);
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], { exec, out: (t) => printed.push(t) });
  const byName = Object.fromEntries(JSON.parse(printed.join('\n')).projects.map((p) => [p.project, p]));
  const portal = byName['NSB portal'];
  assert.deepEqual(portal.architect, { sessionId: 'a1', title: 'NP Architect · RC v0.48.0', since: '2026-12-16T09:00:00.000Z', agent: 'claude' });
  assert.equal('roles' in portal, false);
  assert.deepEqual(portal.builders, [
    { branch: 'feat/143-work', title: 'NP Builder #143 · work', sessionId: 'b1', issues: [143], state: 'building' },
    { branch: 'feat/150-pair', title: 'NP Builder #150 · pair', sessionId: 'b2', issues: [150, 147], state: 'handed-over' },
  ]);
  // A project with no Architect recorded and no board: none, and no builders.
  assert.equal(byName['Timber Frame Analyzer'].architect, null);
  assert.deepEqual(byName['Timber Frame Analyzer'].builders, []);
  assert.equal(byName.broken.architect, null);
  assert.deepEqual(byName.broken.builders, []);
});

test('dashboard: with no data folder there is no Architect and no builder; the page and the text name no role', () => {
  const root = projectsFolder();
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const d = dashboard({ root, data: tempDir('devkit data ') }, exec);
  for (const p of d.projects) {
    assert.equal(p.architect, null);
    assert.deepEqual(p.builders, []);
  }
  assert.doesNotMatch(renderText(d), /Architect|Integrator/);
  assert.doesNotMatch(renderHtml(d), /Architect|Integrator/);
});

test('dashboard: the active projects first, waiting on him, then the newest commit', () => {
  const root = tempDir();
  const on = (date, make) => {
    const before = process.env.GIT_COMMITTER_DATE;
    process.env.GIT_COMMITTER_DATE = `${date}T12:00:00`;
    try {
      return make();
    } finally {
      if (before === undefined) delete process.env.GIT_COMMITTER_DATE;
      else process.env.GIT_COMMITTER_DATE = before;
    }
  };
  on('2026-01-05', () => project(root, 'alpha', { project: 'Alpha', repo: 'o/alpha' }));
  on('2026-12-01', () => project(root, 'bravo', { project: 'Bravo', repo: 'o/bravo' }));
  on('2025-06-01', () => project(root, 'charlie', { project: 'Charlie', repo: 'o/charlie' }));
  on('2025-06-01', () => project(root, 'delta', { project: 'Delta', repo: 'o/delta' }));
  const exec = execWith({
    'gh issue list --repo o/alpha': '[]',
    'gh issue list --repo o/bravo': '[]',
    'gh issue list --repo o/charlie': JSON.stringify([issue('o/charlie', 4, ['to-look'])]),
    'gh issue list --repo o/delta': '[]',
  });
  const d = dashboard({ root, data: tempDir('devkit data ') }, exec);
  assert.deepEqual(d.projects.map((p) => p.project), ['Charlie', 'Bravo', 'Alpha', 'Delta']);
  assert.match(d.projects[1].lastWork, /^2026-12-01T12:00:00/);
  assert.equal(byActivity({ project: 'x', items: [], lastWork: null }, { project: 'y', items: [], lastWork: null }), 0, 'alike keeps their order');
  assert.ok(byActivity({ project: 'broken' }, { project: 'y', items: [], lastWork: null }) > 0, 'unread last');
});

test('a failing gh for one project leaves the other intact', () => {
  const root = projectsFolder();
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': new Error('gh issue list failed: Could not resolve to a Repository'),
  });
  const d = dashboard({ root, data: tempDir('devkit data ') }, exec);
  const portal = d.projects.find((p) => p.project === 'NSB portal');
  const timber = d.projects.find((p) => p.project === 'Timber Frame Analyzer');
  assert.deepEqual(portal.items.map((i) => i.status), ['waiting on you', 'merged', 'not started']);
  assert.deepEqual(portal.problems, []);
  assert.deepEqual(timber.items, []);
  assert.equal(timber.problems.length, 1);
  assert.match(timber.problems[0], /^could not read GitHub: could not read the open issues and pull requests of o\/timber: /);
  assert.deepEqual(timber.live, { version: 'v0.52.0', date: timber.live.date });
});

test('no projects: an empty list, and the text says how one starts', () => {
  const root = tempDir();
  const d = dashboard({ root, data: tempDir('devkit data ') }, execWith({}));
  assert.deepEqual(d.projects, []);
  assert.deepEqual(d.needsYou, []);
  const text = renderText(d);
  assert.equal(text.split('\n').length, 1);
  assert.ok(text.includes(root));
  assert.match(text, /\/devkit:adopt/);
});

// A made-up dashboard for the renderers.
const AT = '2026-12-09T15:04:00.000Z';
const gh = (repo, n) => `https://github.com/o/${repo}/issues/${n}`;
const portalStanding = {
  project: 'NSB portal', repo: 'o/portal',
  live: { version: 'v0.46.0', date: '2026-12-08' }, next: 'v0.47.0',
  items: [
    { number: 143, title: 'Work in hand', status: 'waiting on you', url: gh('portal', 143) },
    { number: 146, title: 'Log time from chat', status: 'building', url: gh('portal', 146) },
    { number: 147, title: 'Waiting sheets', status: 'merged', url: gh('portal', 147) },
  ],
  progress: { total: 3, building: 1, waiting: 1, merged: 1 },
  later: 3,
  needsYou: [{ number: 143, title: 'Work in hand', why: 'waiting on you', url: gh('portal', 143) }],
  readAt: AT, problems: [],
};
const timberStanding = {
  project: 'Timber Frame Analyzer', repo: 'o/timber',
  live: { version: 'v0.52.0', date: '2026-12-05' }, next: 'v0.53.0',
  items: [{ number: 12, title: 'App rename', status: 'building', url: gh('timber', 12) }],
  progress: { total: 1, building: 1, waiting: 0, merged: 0 },
  later: 0, needsYou: [], readAt: AT, problems: [],
};
const sample = {
  root: 'C:/Projects', at: AT,
  projects: [portalStanding, timberStanding],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on you', url: gh('portal', 143) },
    { project: 'Timber Frame Analyzer', number: null, title: 'v0.53.0', why: 'everything is merged: ready to ship on your yes', url: null },
  ],
};

/** A project whose every piece is merged, with the ready-to-ship entry standing gives it. */
const readyStanding = {
  ...timberStanding,
  items: [
    { number: 20, title: 'Joinery table', status: 'merged', url: gh('timber', 20) },
    { number: 21, title: 'Beam sizes', status: 'merged', url: gh('timber', 21) },
  ],
  progress: { total: 2, building: 0, waiting: 0, merged: 2 },
  needsYou: [{ number: null, title: 'v0.53.0', why: 'everything is merged: ready to ship on your yes', url: null }],
};

/** `n` pieces with the given statuses, in order. */
function pieces(counts) {
  const items = [];
  for (const [status, n] of counts) {
    for (let i = 0; i < n; i++) items.push({ number: items.length + 1, title: `Piece ${items.length + 1}`, status, url: gh('big', items.length + 1) });
  }
  return items;
}

/** The section of the page for the project whose headline names `project`. */
function sectionOf(page, project) {
  const sections = page.split('<section class="project">').slice(1).map((s) => s.split('</section>')[0]);
  return sections.find((s) => s.includes(`<span class="proj">${project}</span>`));
}

test('renderText: what needs him, then each project led by its next release, what is merged, building and waiting, and what is live', () => {
  assert.equal(renderText(sample), [
    'NEEDS YOU',
    '  NSB portal             #143 Work in hand  waiting on you',
    '  Timber Frame Analyzer  v0.53.0            everything is merged: ready to ship on your yes',
    '',
    'NSB portal             next v0.47.0  ◆ 1 merged  1 building  1 waiting on you  live v0.46.0 (2026-12-08)',
    '  #143 Work in hand        waiting on you',
    '  #146 Log time from chat  building',
    '  later: 3 not started',
    '',
    'Timber Frame Analyzer  next v0.53.0              1 building                    live v0.52.0 (2026-12-05)',
    '  #12  App rename          building',
  ].join('\n'));
});

/** The portal with a Codex job running on #146, its log under the home folder, and one on an issue it does not list. */
const jobsStanding = {
  ...portalStanding,
  jobs: [
    { branch: 'feat/146-log', issues: [146], agent: 'codex', task: 'task 3 <of> the plan', since: AT, log: join(homedir(), 'logs', 'run 3.log'), ref: 't-3' },
    { branch: 'feat/150-x', issues: [150], agent: 'codex', task: 'task 1', since: AT, log: null, ref: null },
  ],
};

test('renderText: each running job under its project: agent, issue, task, since and log, the home folder as ~', () => {
  const text = renderText({ ...sample, projects: [jobsStanding, timberStanding] });
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.includes('codex on #146'));
  assert.ok(at > lines.indexOf('  #146 Log time from chat  building'), 'after the item rows');
  assert.match(lines[at], /^ {2}▸ codex on #146: task 3 <of> the plan, since \d{1,2} Dec \d\d:\d\d, log ~[\\/]logs[\\/]run 3\.log$/);
  assert.match(lines[at + 1], /^ {2}▸ codex on #150: task 1, since \d{1,2} Dec \d\d:\d\d$/);
  assert.doesNotMatch(renderText(sample), /▸/, 'a standing with no jobs shows none');
});

test('the page: each running job under its project, the agent as a chip, the issue linked, the task escaped, the log in muted text', () => {
  const page = renderHtml({ ...sample, projects: [jobsStanding, timberStanding] });
  const portal = sectionOf(page, 'NSB portal');
  assert.match(portal, /<ul class="jobs">/);
  assert.ok(portal.indexOf('<ul class="jobs">') > portal.indexOf('<ul class="rows">'), 'under the rows');
  assert.ok(portal.includes('<span class="chip st-building">codex</span>'));
  assert.ok(portal.includes('<a href="https://github.com/o/portal/issues/146">#146</a>'));
  assert.ok(portal.includes('#150'), 'an issue it does not list is shown, unlinked');
  assert.ok(portal.includes('task 3 &lt;of&gt; the plan'));
  assert.match(portal, /since <time datetime="2026-12-09T15:04:00.000Z">/);
  assert.match(portal, /<span class="log">~[\\/]logs[\\/]run 3\.log<\/span>/);
  assert.doesNotMatch(sectionOf(page, 'Timber Frame Analyzer'), /class="jobs"/);
  assert.doesNotMatch(renderHtml(sample), /class="jobs"/, 'a standing with no jobs shows none');
});

test('renderText: no word of the old labels, no bar', () => {
  const text = renderText(sample);
  for (const old of ['back', 'in release', 'handed over', '■', '□']) assert.ok(!text.includes(old), old);
});

test("renderText: a stale piece is listed as stale, and one not started is counted, not listed", () => {
  const items = [
    { number: 1, title: 'Done', status: 'merged', url: gh('portal', 1) },
    { number: 2, title: 'Left', status: 'stale', url: gh('portal', 2) },
    { number: 3, title: 'Later', status: 'not started', url: gh('portal', 3) },
  ];
  const lines = renderText({ ...sample, needsYou: [], projects: [{ ...portalStanding, items, progress: undefined }] }).split('\n');
  assert.match(lines[2], /next v0\.47\.0  ◆ 1 merged  live/);
  assert.deepEqual(lines.filter((l) => l.startsWith('  #')), ['  #2 Left  stale']);
});

test('renderText: nothing waiting, nothing in flight, nothing shipped, problems, long titles', () => {
  const long = 'A title that runs on well past the forty-eight characters allowed';
  const d = {
    root: 'C:/Projects', at: AT, needsYou: [],
    projects: [
      { ...timberStanding, items: [], progress: { total: 0, building: 0, waiting: 0, merged: 0 }, live: null, next: 'v0.1.0' },
      { ...portalStanding, items: [{ ...portalStanding.items[1], title: long }], progress: { total: 1, building: 1, waiting: 0, merged: 0 }, later: 0, problems: ['could not read the version tags: boom'] },
      { project: 'broken', folder: 'C:/Projects/broken', problems: ['.claude/dev-toolkit.json is invalid: not valid JSON'] },
    ],
  };
  const lines = renderText(d).split('\n');
  assert.equal(lines[0], 'NEEDS YOU: nothing');
  const timber = lines.find((l) => l.startsWith('Timber'));
  const portal = lines.find((l) => l.startsWith('NSB portal'));
  assert.match(timber, /^Timber Frame Analyzer  next v0\.1\.0 +nothing shipped yet$/, 'nothing in progress: no count');
  assert.equal(timber.indexOf('nothing shipped'), portal.indexOf('live '), 'the columns line up');
  assert.match(portal, /next v0\.47\.0  1 building  live/, 'a column no project fills is left out');
  assert.ok(lines.includes('  nothing in flight'));
  const cut = lines.find((l) => l.startsWith('  #146 '));
  assert.ok(cut.includes(`${long.slice(0, 47)}…`), cut);
  assert.ok(!cut.includes(long.slice(0, 48)));
  assert.ok(lines.includes('  ! could not read the version tags: boom'));
  assert.ok(lines.includes('broken'));
  assert.ok(lines.includes('  ! .claude/dev-toolkit.json is invalid: not valid JSON'));
  assert.ok(!lines.some((l) => l.includes('later:')));
});

test('renderText: everything merged lists no piece, and says nothing is in flight only when nothing has merged either', () => {
  const lines = renderText({ ...sample, needsYou: [], projects: [readyStanding] }).split('\n');
  assert.match(lines[2], /^Timber Frame Analyzer  next v0\.53\.0  ◆ 2 merged  live v0\.52\.0/);
  assert.ok(!lines.some((l) => l.startsWith('  #')));
  assert.ok(!lines.includes('  nothing in flight'));
});

test('the page escapes issue numbers and the later count, and sets problems in the body face', () => {
  const odd = { ...portalStanding, items: [{ number: '1<b>', title: 'x', status: 'building', url: 'https://github.com/o/n/issues/1' }],
    progress: { total: 1, building: 1, waiting: 0, merged: 0 }, later: '2<i>' };
  const page = renderHtml({ ...sample, needsYou: [{ project: 'NSB portal', number: '3<u>', title: 't', why: 'w', url: null }], projects: [odd] });
  assert.doesNotMatch(page, /<b>|<i>|<u>/);
  assert.match(page, /#1&lt;b&gt;/);
  assert.match(page, /Later: 2&lt;i&gt; not started/);
  assert.match(styleOf(page), /\.warn \{[^}]*font-family: var\(--font-body\)/);
});

// The page

const html = renderHtml(sample);
const styleOf = (page) => /<style>([\s\S]*?)<\/style>/.exec(page)[1];

test('the page: a complete document titled "Development standing", a plain search line after the title', () => {
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.trimEnd().endsWith('</html>'));
  const m = /<title>Development standing<\/title>\s*<meta name="claude:search" content="([^"]*)">/.exec(html);
  assert.ok(m, 'the search meta must follow the title');
  const content = m[1];
  assert.ok(content.length > 0 && content.length < 600);
  const sentences = content.split(/(?<=\.)\s+/).filter(Boolean);
  assert.ok(sentences.length >= 2 && sentences.length <= 4, content);
  assert.match(content, /live version/);
  assert.match(content, /next release/);
  assert.match(content, /progress bar/);
  for (const name of ['NSB', 'portal', 'Timber', 'Jason', 'o/portal', 'github']) {
    assert.ok(!content.toLowerCase().includes(name.toLowerCase()), `the search line names ${name}`);
  }
});

test('the page: one inline style, one font stylesheet from Google Fonts, nothing else external, no script, frame or form', () => {
  assert.equal(html.match(/<style>/g)?.length, 1);
  const links = html.match(/<link [^>]*>/g) ?? [];
  assert.equal(links.length, 1, 'one external stylesheet at most');
  assert.match(links[0], /^<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]*display=swap">$/);
  assert.doesNotMatch(links[0], /family=(Inter|Space\+Grotesk)\b/);
  for (const banned of [/<script/i, /<img/i, /<iframe/i, /<form/i, /<object/i, /<canvas/i, /<svg/i, /@import/i, /url\(/i, /@font-face/i, /src=/i, /gradient\(/i]) {
    assert.doesNotMatch(html, banned);
  }
});

test('the page: the plan is the :root block at the top of the style, and everything is styled through it', () => {
  const style = styleOf(html).trim();
  assert.ok(style.startsWith(':root {'), 'the :root block comes first');
  const root = /^:root \{([^}]*)\}/.exec(style)[1];
  const colours = [...root.matchAll(/--([a-z-]+):\s*#[0-9a-f]{6}/gi)].map((m) => m[1]);
  const statuses = colours.filter((name) => name.startsWith('st-'));
  const plain = colours.filter((name) => !name.startsWith('st-'));
  assert.deepEqual(statuses.sort(), ['st-building', 'st-look', 'st-merged']);
  assert.ok(plain.length >= 4 && plain.length <= 6, plain.join(', '));
  assert.match(root, /--font-display:[^;]*sans-serif;/);
  assert.match(root, /--font-body:[^;]*system-ui[^;]*sans-serif;/);
  assert.match(root, /\/\* layout: [^*]+\*\//);
  assert.match(root, /color-scheme: light;/);
  const rest = style.slice(style.indexOf('}') + 1).replace(/:root[^{]*\{[^}]*\}/g, '');
  assert.doesNotMatch(rest, /#[0-9a-f]{3,6}\b/i, 'colours outside the token blocks');
  assert.match(rest, /body \{[^}]*background: var\(--bg\)/);
  assert.match(rest, /font-family: var\(--font-display\)/);
  assert.match(rest, /font-family: var\(--font-body\)/);
  assert.match(rest, /font-variant-numeric: tabular-nums/);
  assert.match(rest, /text-wrap: balance/);
  assert.match(rest, /a:focus-visible \{[^}]*outline:/);
});

test('the page: dark under prefers-color-scheme unless light is chosen, and again under data-theme="dark"', () => {
  const style = styleOf(html);
  const media = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{([^}]*)\}\s*\}/.exec(style);
  const chosen = /:root\[data-theme="dark"\] \{([^}]*)\}/.exec(style);
  assert.ok(media, 'the dark palette under prefers-color-scheme, guarded');
  assert.ok(chosen, 'the dark palette under data-theme="dark"');
  assert.equal(media[1].trim(), chosen[1].trim());
  assert.match(chosen[1], /color-scheme: dark;/);
  const light = /^\s*:root \{([^}]*)\}/.exec(style)[1];
  const names = (block) => [...block.matchAll(/--([a-z-]+):\s*#/g)].map((m) => m[1]).sort();
  assert.deepEqual(names(chosen[1]), names(light), 'the dark theme sets every colour the light one does');
});

test('the page: text keeps 4.5:1 on its background, and on every status chip, light and dark', () => {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const style = styleOf(html);
  const mix = /\.chip \{[^}]*background: color-mix\(in srgb, var\(--st\) (\d+)%, var\(--bg\)\)/.exec(style);
  assert.ok(mix, 'a chip is its status colour mixed into the background');
  const share = Number(mix[1]) / 100;
  const blocks = [/^\s*:root \{([^}]*)\}/.exec(style)[1], /:root\[data-theme="dark"\] \{([^}]*)\}/.exec(style)[1]];
  for (const block of blocks) {
    const t = Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], hex(m[2])]));
    for (const name of ['ink', 'muted', 'accent']) {
      assert.ok(ratio(t[name], t.bg) >= 4.5, `--${name} on --bg: ${ratio(t[name], t.bg).toFixed(2)}`);
    }
    for (const st of ['st-merged', 'st-look', 'st-building']) {
      const chip = t[st].map((c, i) => Math.round(c * share + t.bg[i] * (1 - share)));
      assert.ok(ratio(t.ink, chip) >= 4.5, `--ink on the ${st} chip: ${ratio(t.ink, chip).toFixed(2)}`);
    }
  }
});

test('the page: a phone viewport without viewport-fit, a side gutter, rows that stack, no sideways scrolling', () => {
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.doesNotMatch(html, /viewport-fit/);
  const style = styleOf(html);
  assert.match(style, /overflow-wrap: anywhere/);
  assert.match(style, /main \{[^}]*max-width:[^}]*padding:[^;]*max\(1rem/);
  assert.match(style, /gap:/);
  assert.match(style, /@media \(max-width: [\d.]+rem\) \{[^@]*\.row \{/);
});

test('the page: each project leads with its next release, then a quieter live line with a short date', () => {
  const portal = sectionOf(html, 'NSB portal');
  assert.match(portal, /<h2[^>]*><span class="rel">v0\.47\.0<\/span> <span class="proj">NSB portal<\/span><\/h2>/);
  assert.match(portal, /<p class="live">Live v0\.46\.0, shipped 8 Dec<\/p>/);
  assert.ok(portal.indexOf('class="rel"') < portal.indexOf('class="live"'));
  assert.doesNotMatch(html, /2026-12-08</, 'the page shows dates in the short form');
});

test('the page: one bar segment per piece still out, in list order, coloured by status, with a caption and the same aria-label', () => {
  const big = { ...portalStanding, items: [...portalStanding.items, { number: 150, title: 'Crew calendar', status: 'building', url: gh('portal', 150) }], progress: { total: 4, building: 2, waiting: 1, merged: 1 } };
  const page = renderHtml({ ...sample, needsYou: [], projects: [big] });
  const portal = sectionOf(page, 'NSB portal');
  const bar = /<div class="bar" role="img" aria-label="([^"]*)">([\s\S]*?)<\/div>/.exec(portal);
  assert.ok(bar, 'a bar with role="img" and an aria-label');
  assert.equal(bar[1], '2 building · 1 waiting on you · ◆ 1 merged');
  const segs = [...bar[2].matchAll(/<span class="seg st-([a-z-]+)"><\/span>/g)].map((m) => m[1]);
  assert.deepEqual(segs, ['to-look', 'building', 'building'], 'a merged piece has no segment');
  assert.match(portal, /<p class="caption">2 building · 1 waiting on you · ◆ 1 merged<\/p>/);
  const chips = [...portal.matchAll(/<span class="chip st-([a-z-]+)">([^<]*)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(chips, [
    ['to-look', 'waiting on you'], ['building', 'building'], ['building', 'building'], ['merged', 'merged'],
  ], 'the pieces still out, then the merged ones under them');
  const style = styleOf(page);
  for (const [cls, token] of [['merged', 'merged'], ['to-look', 'look'], ['building', 'building']]) {
    assert.match(style, new RegExp(`\\.st-${cls} \\{ --st: var\\(--st-${token}\\); \\}`));
  }
  assert.match(style, /\.seg \{[^}]*background: var\(--st\)/);
});

test('the page: no word or colour of the old labels', () => {
  const page = renderHtml({ ...sample, projects: [portalStanding, readyStanding] });
  for (const old of ['in release', 'handed over', 'st-release', 'st-handed', 'st-in-release', 'st-handed-over']) {
    assert.ok(!page.includes(old), old);
  }
  assert.doesNotMatch(page, /\d+ of \d+ back|All \d+ back/);
  const staleItems = [{ number: 1, title: 'Old', status: 'stale', url: gh('portal', 1) }, { number: 2, title: 'Older', status: 'merged', url: gh('portal', 2) }];
  const block = sectionOf(renderHtml({ ...sample, needsYou: [], projects: [{ ...portalStanding, items: staleItems, progress: undefined }] }), 'NSB portal');
  const chips = [...block.matchAll(/<span class="chip st-([a-z-]+)">([^<]*)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(chips, [['stale', 'stale'], ['merged', 'merged']], 'a stale piece has its own chip, in the building grey');
  assert.match(styleOf(renderHtml(sample)), /\.st-stale \{ --st: var\(--st-building\); \}/);
});

test('the page: everything merged has no bar and says it is ready to ship on his yes', () => {
  const page = renderHtml({ ...sample, needsYou: [], projects: [readyStanding] });
  const block = sectionOf(page, 'Timber Frame Analyzer');
  assert.doesNotMatch(block, /class="bar/);
  assert.match(block, /<p class="caption ready">◆ 2 merged: ready to ship on your yes<\/p>/);
  assert.match(styleOf(page), /\.caption\.ready \{[^}]*color: var\(--accent\)/);
  const notCalled = renderHtml({ ...sample, needsYou: [], projects: [{ ...readyStanding, needsYou: [] }] });
  assert.match(sectionOf(notCalled, 'Timber Frame Analyzer'), /<p class="caption">◆ 2 merged<\/p>/, 'no ready call that standing did not make');
});

test('the page: nothing in progress is an empty track and says so', () => {
  const page = renderHtml({ ...sample, needsYou: [], projects: [{ ...timberStanding, items: [], progress: { total: 0, building: 0, waiting: 0, merged: 0 } }] });
  const block = sectionOf(page, 'Timber Frame Analyzer');
  assert.match(block, /<div class="bar empty" role="img" aria-label="Nothing in progress"><\/div>/);
  assert.match(block, /<p class="caption">Nothing in progress<\/p>/);
});

test('the page: beyond 24 pieces still out the bar is one proportional block per status', () => {
  const items = pieces([['waiting on you', 5], ['building', 20], ['merged', 10]]);
  const page = renderHtml({ ...sample, needsYou: [], projects: [{ ...portalStanding, items, progress: { total: 35, building: 20, waiting: 5, merged: 10 } }] });
  const bar = /<div class="bar" role="img" aria-label="([^"]*)">([\s\S]*?)<\/div>/.exec(sectionOf(page, 'NSB portal'));
  assert.equal(bar[1], '20 building · 5 waiting on you · ◆ 10 merged');
  const blocks = [...bar[2].matchAll(/<span class="seg st-([a-z-]+)" style="flex-grow: (\d+)"><\/span>/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(blocks, [['to-look', 5], ['building', 20]]);
  const exactly24 = renderHtml({ ...sample, needsYou: [], projects: [{ ...portalStanding, items: items.slice(0, 24), progress: { total: 24, building: 19, waiting: 5, merged: 0 } }] });
  assert.equal(sectionOf(exactly24, 'NSB portal').match(/class="seg /g).length, 24);
});

test('the page: text from a project or GitHub is escaped', () => {
  const evil = '<script>alert(1)</script> & "x"';
  const d = {
    ...sample,
    projects: [{
      ...portalStanding,
      project: `${evil} project`,
      next: `v1<b>`,
      live: { version: '<v>', date: '2026-12-08' },
      items: [{ number: 1, title: evil, status: 'waiting on you', url: 'https://github.com/o/portal/issues/1?a="b"&c' }],
      progress: { total: 1, building: 0, waiting: 1, merged: 0 },
      problems: [`problem ${evil}`],
    }, { project: `<i>broken</i>`, folder: 'x', problems: [evil] }],
    needsYou: [{ project: `${evil} project`, number: 1, title: evil, why: 'waiting on you', url: null }],
  };
  const page = renderHtml(d);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /<i>broken/);
  assert.doesNotMatch(page, /v1<b>/);
  assert.ok(page.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;'));
  assert.ok(page.includes('href="https://github.com/o/portal/issues/1?a=&quot;b&quot;&amp;c"'));
});

test('the page: issue numbers link to GitHub, and only to GitHub', () => {
  assert.ok(html.includes('<a href="https://github.com/o/portal/issues/147">#147</a>'));
  const d = {
    ...sample, needsYou: [],
    projects: [{ ...portalStanding, items: [
      { number: 5, title: 'Elsewhere', status: 'building', url: 'https://example.com/o/portal/issues/5' },
      { number: 6, title: 'Script', status: 'building', url: 'javascript:alert(1)' },
      { number: 7, title: 'Lookalike', status: 'building', url: 'https://github.com.evil.example/x' },
      { number: 8, title: 'Userinfo', status: 'building', url: 'https://github.com@evil.example/x' },
    ], progress: { total: 4, building: 4, waiting: 0, merged: 0 } }],
  };
  const page = renderHtml(d);
  assert.ok(!page.includes('example.com'));
  assert.ok(!page.includes('javascript:'));
  assert.ok(!page.includes('evil.example'));
  assert.match(page, />#5</);
  assert.equal(page.match(/<a /g), null);
});

test('the page: needs you first and set off with one accent edge, then each project, then when it was built', () => {
  const needs = html.indexOf('<section class="needs">');
  const portal = html.indexOf('<span class="proj">NSB portal</span>');
  const timber = html.indexOf('<span class="proj">Timber Frame Analyzer</span>');
  const built = html.indexOf('Built ');
  assert.ok(needs !== -1 && needs < portal && portal < timber && timber < built, `${needs} ${portal} ${timber} ${built}`);
  assert.match(html, /<h2>Needs you<\/h2>/);
  assert.match(html, /Release v0\.53\.0/);
  assert.match(html, /everything is merged: ready to ship on your yes/);
  const needsRule = /\.needs \{([^}]*)\}/.exec(styleOf(html))[1];
  assert.match(needsRule, /border-left: [^;]*var\(--st-look\)/);
  assert.doesNotMatch(needsRule, /background|box-shadow/, 'one device, not three');
  const portalBlock = sectionOf(html, 'NSB portal');
  assert.match(portalBlock, /Later: 3 not started/);
  assert.match(portalBlock, new RegExp(`Read <time datetime="${AT}">`));
  assert.match(html, new RegExp(`Built <time datetime="${AT}">`));
  assert.doesNotMatch(html, /in flight/, 'the page says "in progress", consistently');
});

test('the page: nothing waiting is one quiet line; a problem is a plain warning; no projects', () => {
  const d = {
    ...sample, needsYou: [],
    projects: [
      { ...timberStanding, items: [], progress: { total: 0, building: 0, waiting: 0, merged: 0 }, live: null, problems: ['could not read GitHub issues: offline'] },
      { project: 'broken', folder: 'x', problems: ['settings are invalid'] },
    ],
  };
  const page = renderHtml(d);
  assert.match(page, /<p class="needs-none">Nothing is waiting on you\.<\/p>/);
  assert.doesNotMatch(page, /<section class="needs">/);
  assert.match(page, /<p class="live">Nothing shipped yet<\/p>/);
  assert.match(page, /<p class="warn"><strong>Problem:<\/strong> could not read GitHub issues: offline<\/p>/);
  assert.match(page, /<p class="warn"><strong>Problem:<\/strong> settings are invalid<\/p>/);
  const none = renderHtml({ ...sample, projects: [], needsYou: [] });
  assert.match(none, /No project under C:\/Projects uses the toolkit yet/);
});

// The command line

test('the CLI writes index.html, prints the text, and names the page on the last line', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const printed = [];
  await main(['--data', data, '--root', root], { exec, out: (t) => printed.push(t) });
  const page = join(data, 'dashboard', 'index.html');
  assert.ok(existsSync(page));
  assert.match(readFileSync(page, 'utf8'), /^<!DOCTYPE html>/);
  const lines = printed.join('\n').split('\n');
  assert.equal(lines.at(-1), `Page: ${page}`);
  assert.equal(lines[0], 'NEEDS YOU');

  const out = tempDir('devkit out ');
  await main(['--data', data, '--root', root, '--out', join(out, 'here')], { exec, out: () => {} });
  assert.ok(existsSync(join(out, 'here', 'index.html')));
});

test('the CLI with --json prints the data and writes nothing', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], {
    exec: execWith({ 'gh issue list': '[]' }), out: (t) => printed.push(t),
  });
  const d = JSON.parse(printed.join('\n'));
  assert.equal(d.projects.length, 3);
  assert.ok(!existsSync(join(data, 'dashboard')));
});

test('the CLI needs --data, and --root defaults to the config\'s projectsRoot', async () => {
  await assert.rejects(main([], { exec: execWith({}), out: () => {} }), /--data/);
  assert.equal(defaultRoot(), JSON.parse(readFileSync(CONFIG, 'utf8')).projectsRoot);
});

test('the CLI runs from a path with a space', () => {
  const root = tempDir();
  const data = tempDir('devkit data ');
  const res = spawnSync(process.execPath, [SCRIPT, '--data', data, '--root', root], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.trim().split('\n');
  assert.match(lines[0], /^No project under /);
  assert.equal(lines.at(-1), `Page: ${join(data, 'dashboard', 'index.html')}`);
});

test("the text cuts a long session title in needs you as it cuts an issue's, and the page keeps it whole (#93)", () => {
  const long = 'NBP Builder #143 · the partner side, from bid to invoice, and back';
  const holder = { branch: 'feat/143-work-in-hand', title: long, sessionId: 's', issues: [143], state: 'handed-over' };
  const projects = [{ ...portalStanding, builders: [holder] }];
  const needs = gatherNeedsYou(projects);
  const row = renderText({ ...sample, needsYou: needs, projects }).split('\n').find((l) => l.includes('#143 '));
  assert.ok(row.endsWith(`waiting on you, in ${long.slice(0, 47)}…`), row);
  assert.ok(!row.includes(long.slice(0, 48)), row);
  assert.ok(renderHtml({ ...sample, needsYou: needs, projects }).includes(`in ${long}`), 'the page wraps it whole');
});

test('needs you names the session holding a waiting piece, where its Merge button is, never a GitHub link (#85)', () => {
  const holder = { branch: 'feat/143-work-in-hand', title: 'NBP Builder #143 · work in hand', sessionId: 's', issues: [140, 143], state: 'handed-over' };
  const projects = [{ ...portalStanding, builders: [holder] }, { ...readyStanding, builders: [] }];
  const needs = gatherNeedsYou(projects);
  assert.deepEqual(needs.map((n) => [n.number, n.session]), [[143, 'NBP Builder #143 · work in hand'], [null, null]]);
  const page = renderHtml({ ...sample, needsYou: needs, projects });
  const start = page.indexOf('<section class="needs">');
  const section = page.slice(start, page.indexOf('</section>', start));
  assert.doesNotMatch(section, /<a /, 'no link to GitHub: the Merge button is in the session');
  assert.match(section, /<span class="num">#143<\/span> Work in hand/);
  assert.match(section, /in NBP Builder #143 · work in hand/);
  assert.match(renderText({ ...sample, needsYou: needs, projects }), /#143 Work in hand\s+waiting on you, in NBP Builder #143 · work in hand/);
  const unheld = gatherNeedsYou([{ ...portalStanding, builders: [] }]);
  assert.equal(unheld[0].session, null, 'a look no session holds names none');
  assert.doesNotMatch(renderHtml({ ...sample, needsYou: unheld, projects }).split('</section>')[0], /<a /);
});
