import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLine } from '../plugins/devkit/hooks/session-start.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { recordArchitect, takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { claim, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'hooks', 'session-start.mjs');
const PLUGIN_VERSION = JSON.parse(readFileSync(
  join(dirname(HOOK), '..', '.claude-plugin', 'plugin.json'), 'utf8',
)).version;

const settings = {
  toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', keepEfforts: [],
  branches: { main: 'main', production: null },
  commands: { check: 'npm test', ship: null, patch: null, rollback: null, live: null },
  guard: { commands: [] }, counters: {}, devServer: null, shipping: 'light',
};
const basics = { ...settings, level: 'basics' };
const holder = { sessionId: 'mgr', title: 'Release manager (v0.53.0)', since: '2026-12-09T10:00:00.000Z' };
const base = { settings, role: null, sessionId: 'abc', unmerged: 0, isGitHubRepo: true };

const lineCount = (text) => text.trimEnd().split('\n').length;

// startLine: what it says in each case

test('not a GitHub repo: nothing', () => {
  assert.equal(startLine({ ...base, isGitHubRepo: false }), '');
  assert.equal(startLine({ ...base, settings: null, isGitHubRepo: false }), '');
});

test('a GitHub repo with no settings file: not on the toolkit, and how to adopt it', () => {
  const text = startLine({ ...base, settings: null });
  assert.match(text, /not on the toolkit/);
  assert.match(text, /bring this project up to standard/);
  assert.match(text, /Session id: abc/);
});

test('basics: the project and its level, and no release manager suggestion under two unmerged worktrees', () => {
  for (const unmerged of [0, 1]) {
    const text = startLine({ ...base, settings: basics, unmerged });
    assert.match(text, /Portal/);
    assert.match(text, /basics/);
    assert.doesNotMatch(text, /start a release manager/);
    assert.match(text, /Session id: abc/);
  }
});

test('basics with two or more unmerged worktrees suggests a release manager', () => {
  const text = startLine({ ...base, settings: basics, unmerged: 2 });
  assert.match(text, /start a release manager/);
  assert.match(text, /\b2\b/);
});

test('managed, this session holds the role: it is the release manager', () => {
  const text = startLine({ ...base, role: holder, sessionId: 'mgr' });
  assert.match(text, /Portal/);
  assert.match(text, /managed/);
  assert.match(text, /This session is the release manager/);
  assert.match(text, /Session id: mgr/);
  assert.doesNotMatch(text, /never pushes main/);
});

test('managed, another session holds it: the holder, never pushes main, and this session id', () => {
  const text = startLine({ ...base, role: holder });
  assert.match(text, /Release manager \(v0\.53\.0\)/);
  assert.match(text, /never pushes main/);
  assert.match(text, /Session id: abc/);
});

test('managed, no holder: nobody holds the role, and this session id', () => {
  const text = startLine({ ...base });
  assert.match(text, /No session holds the release manager role/);
  assert.match(text, /Session id: abc/);
});

test('settings on any toolkit, or naming none, say nothing of the toolkit', () => {
  const { toolkit, ...none } = settings;
  for (const s of [basics, settings, { ...settings, toolkit: '0.0.1' }, none]) {
    const text = startLine({ ...base, settings: s });
    assert.doesNotMatch(text, /behind|toolkit \d|\/devkit:refresh/, text);
  }
});

test('an invalid settings file: says it has problems and names the first', () => {
  const text = startLine({ ...base, settings: null, settingsProblems: ['level is required', 'repo is wrong'] });
  assert.match(text, /\.claude\/dev-toolkit\.json has problems/);
  assert.match(text, /level is required/);
  assert.doesNotMatch(text, /repo is wrong/);
  assert.match(text, /Session id: abc/);
});

test('managed: names the open release, or says nothing of one when there is none', () => {
  assert.match(startLine({ ...base, openRelease: 'release/v0.47.0' }), /Open release: release\/v0\.47\.0/);
  assert.doesNotMatch(startLine({ ...base, openRelease: null }), /release\//);
  assert.doesNotMatch(startLine({ ...base, settings: basics, openRelease: 'release/v0.47.0' }), /Open release/);
});

test('the level comes with how the project ships, light or full', () => {
  assert.match(startLine({ ...base, settings: basics }), /basics level, ships light/);
  assert.match(startLine({ ...base }), /managed, ships light/);
  assert.match(startLine({ ...base, settings: { ...settings, shipping: 'full' }, role: holder }), /managed, ships full/);
  assert.match(startLine({ ...base, settings: { ...basics, shipping: 'full' } }), /basics level, ships full/);
});

const bills = { branch: 'feat/12-bills', paths: ['src/bills'], state: 'building' };
const login = { branch: 'fix/14-login', paths: ['src/login'], state: 'handed-over' };

test('the work in flight: each branch with its area, or handed over', () => {
  const text = startLine({ ...base, work: [bills, login] });
  assert.match(text, /^In flight: feat\/12-bills \(src\/bills\), fix\/14-login \(handed over\)$/m);
});

test('the work in flight names three and how many more', () => {
  const work = [bills, login, { branch: 'feat/15-a', paths: [], state: 'building' }, { branch: 'feat/16-b', paths: ['x'], state: 'building' }];
  const text = startLine({ ...base, work });
  assert.match(text, /In flight: feat\/12-bills \(src\/bills\), fix\/14-login \(handed over\), feat\/15-a, \+1 more\n/);
  assert.doesNotMatch(text, /feat\/16-b/);
});

test('the work in flight leaves out the session\'s own branch, and no work adds no line', () => {
  const text = startLine({ ...base, work: [bills, login], branch: 'feat/12-bills' });
  assert.match(text, /In flight: fix\/14-login \(handed over\)\n/);
  assert.doesNotMatch(text, /feat\/12-bills/);
  assert.doesNotMatch(startLine({ ...base, work: [] }), /In flight/);
  assert.doesNotMatch(startLine({ ...base, work: [bills], branch: 'feat/12-bills' }), /In flight/);
  assert.doesNotMatch(startLine({ ...base }), /In flight/);
});

test('the work in flight says when a job is running on a branch, and an ended job says nothing', () => {
  const job = (more = {}) => ({ ref: null, agent: 'codex', task: 't', log: null, since: '2026-12-17T10:00:00.000Z', ended: null, result: null, ...more });
  const withJob = { ...bills, jobs: [job()] };
  const bare = { branch: 'feat/15-a', paths: [], state: 'building', jobs: [job(), job({ agent: 'other' })] };
  const ended = { ...login, jobs: [job({ ended: '2026-12-17T11:00:00.000Z', result: 'ok' })] };
  const text = startLine({ ...base, work: [withJob, bare, ended] });
  assert.match(text, /^In flight: feat\/12-bills \(src\/bills; codex job running\), feat\/15-a \(2 jobs running\), fix\/14-login \(handed over\)$/m);
});

test('every case is seven lines at most', () => {
  const cases = [
    { ...base, settings: null },
    { ...base, settings: null, settingsProblems: ['x'] },
    { ...base, settings: { ...basics, toolkit: '0.0.1' }, unmerged: 5 },
    { ...base, settings: { ...settings, toolkit: '0.0.1' }, role: holder, openRelease: 'release/v0.1.0' },
    { ...base, settings: { ...settings, toolkit: '0.0.1' }, role: holder, sessionId: 'mgr', openRelease: 'release/v0.1.0' },
    { ...base, settings: { ...settings, toolkit: '0.0.1' }, openRelease: 'release/v0.1.0' },
    { ...base, settings: { ...settings, toolkit: '0.0.1', shipping: 'full' }, openRelease: 'release/v0.1.0' },
  ];
  const work = [bills, login, bills, login, bills];
  for (const input of cases) assert.ok(lineCount(startLine({ ...input, work })) <= 7, startLine({ ...input, work }));
});

// The hook as a process

const dataDirs = [];
process.on('exit', () => {
  for (const dir of dataDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dataDirs.push(dir);
  return dir;
}

function writeSettings(dir, obj) {
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), typeof obj === 'string' ? obj : JSON.stringify(obj));
}

/** A repo whose origin is on GitHub, with origin/main known locally. */
function gitHubRepo(level) {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n.git');
  repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  if (level) {
    writeSettings(repo.dir, {
      toolkit: PLUGIN_VERSION, project: 'Portal', repo: 'o/n', level, commands: { check: 'npm test' },
    });
  }
  return { ...repo, data: tempDir('devkit data ') };
}

function hook(data, input, env) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  return spawnSync(process.execPath, [HOOK, '--data', data], {
    input: stdin, encoding: 'utf8', env: env ?? process.env,
  });
}

const start = (cwd, sessionId = 'abc') => ({ session_id: sessionId, cwd, hook_event_name: 'SessionStart' });

function quiet(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
}

function says(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.ok(lineCount(result.stdout) <= 7, result.stdout);
  return result.stdout;
}

test('the hook prints nothing in a folder that is not a git repo', () => {
  quiet(hook(tempDir('devkit data '), start(tempDir('devkit not a repo '))));
});

test('the hook prints nothing in a repo with no origin, with no gh needed', () => {
  const { dir } = tempRepo();
  // A PATH holding only git itself: no gh, and nothing else to fall back on.
  const gitOnly = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
  env.PATH = gitOnly;
  quiet(hook(tempDir('devkit data '), start(dir), env));
  // The same PATH is enough to say something in a GitHub repo, so the quiet above is not a missing git.
  const gitHub = gitHubRepo(null);
  assert.match(says(hook(gitHub.data, start(gitHub.dir), env)), /not on the toolkit/);
});

test('the hook prints nothing when origin is not on GitHub', () => {
  const { dir, git } = tempRepo();
  git('remote', 'add', 'origin', 'https://gitlab.com/o/n.git');
  quiet(hook(tempDir('devkit data '), start(dir)));
});

test('the hook says a GitHub repo with no settings file is not on the toolkit', () => {
  const { dir, data } = gitHubRepo(null);
  assert.match(dir, / /, 'the project folder holds a space');
  const text = says(hook(data, start(dir)));
  assert.match(text, /not on the toolkit/);
  assert.match(text, /bring this project up to standard/);
  assert.match(text, /Session id: abc/);
});

test('the hook gives the basics level, and suggests a release manager for two unmerged worktrees', () => {
  const { dir, data, git } = gitHubRepo('basics');
  let text = says(hook(data, start(dir)));
  assert.match(text, /Portal/);
  assert.match(text, /basics level, ships light/);
  assert.doesNotMatch(text, /start a release manager/);
  assert.doesNotMatch(text, /behind/);
  assert.match(text, /Session id: abc/);

  for (const name of ['feat/1-a', 'feat/2-b']) {
    const at = join(tempDir('devkit worktree '), 'tree');
    git('worktree', 'add', '-q', '-b', name, at);
    spawnSync('git', ['commit', '-q', '--allow-empty', '-m', `Work on ${name}`], { cwd: at });
  }
  // a third worktree with nothing origin/main lacks does not count
  git('worktree', 'add', '-q', '-b', 'feat/3-c', join(tempDir('devkit worktree '), 'tree'));
  text = says(hook(data, start(dir)));
  assert.match(text, /start a release manager/);
  assert.match(text, /\b2\b/);
});

test('the hook tells the holder it is the release manager', () => {
  const { dir, data } = gitHubRepo('managed');
  takeRole(data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.53.0)' });
  const text = says(hook(data, start(dir, 'mgr')));
  assert.match(text, /This session is the release manager/);
  assert.match(text, /Session id: mgr/);
});

test('the hook tells another session who holds the role and that it never pushes main', () => {
  const { dir, data } = gitHubRepo('managed');
  takeRole(data, 'o/n', { sessionId: 'mgr', title: 'Release manager (v0.53.0)' });
  const text = says(hook(data, start(dir, 'abc')));
  assert.match(text, /Release manager \(v0\.53\.0\)/);
  assert.match(text, /never pushes main/);
  assert.match(text, /Session id: abc/);
});

test('the hook names the open release from local and remote-tracking refs, the highest winning', () => {
  const { dir, data, git } = gitHubRepo('managed');
  assert.doesNotMatch(says(hook(data, start(dir))), /Open release/);

  git('branch', 'release/v0.2.0');
  assert.match(says(hook(data, start(dir))), /Open release: release\/v0\.2\.0\n/);

  git('update-ref', 'refs/remotes/origin/release/v0.3.0', 'HEAD');
  assert.match(says(hook(data, start(dir))), /Open release: release\/v0\.3\.0\n/);

  git('branch', 'release/v0.9.0');
  git('update-ref', 'refs/remotes/origin/release/v0.10.0', 'HEAD');
  const text = says(hook(data, start(dir)));
  assert.match(text, /Open release: release\/v0\.10\.0\n/);
  assert.equal(text.match(/Open release/g).length, 1);
});

test('the hook names a release known only as origin/release/v0.3.0', () => {
  const { dir, data, git } = gitHubRepo('managed');
  git('update-ref', 'refs/remotes/origin/release/v0.3.0', 'HEAD');
  assert.match(says(hook(data, start(dir))), /Open release: release\/v0\.3\.0\n/);
});

test('the hook does not count main or production worktrees as unmerged', () => {
  const { dir, data, git } = gitHubRepo(null);
  writeSettings(dir, {
    toolkit: PLUGIN_VERSION, project: 'Portal', repo: 'o/n', level: 'basics', commands: { check: 'x' },
    branches: { main: 'main', production: 'production' },
  });
  git('commit', '-q', '--allow-empty', '-m', 'Local main ahead of origin/main');
  const production = join(tempDir('devkit worktree '), 'tree');
  git('worktree', 'add', '-q', '-b', 'production', production);
  spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'On production'], { cwd: production });
  const feature = join(tempDir('devkit worktree '), 'tree');
  git('worktree', 'add', '-q', '-b', 'feat/1-a', feature);
  spawnSync('git', ['commit', '-q', '--allow-empty', '-m', 'Feature work'], { cwd: feature });
  assert.doesNotMatch(says(hook(data, start(dir))), /start a release manager/);
});

test('the hook still prints when the role file cannot be read', () => {
  const { dir, data } = gitHubRepo('managed');
  mkdirSync(join(data, 'roles', 'o__n.json'), { recursive: true });
  const text = says(hook(data, start(dir)));
  assert.match(text, /No session holds the release manager role/);
  assert.match(text, /Session id: abc/);
});

test('the hook says when nobody holds the role', () => {
  const { dir, data } = gitHubRepo('managed');
  const text = says(hook(data, start(dir, 'abc')));
  assert.match(text, /managed, ships light/);
  assert.match(text, /No session holds the release manager role/);
  assert.match(text, /Session id: abc/);
});

test('the hook says nothing of the toolkit for settings on an old one, or a section that differs from the template', () => {
  const { dir, data } = gitHubRepo(null);
  writeSettings(dir, { toolkit: '0.0.1', project: 'Portal', repo: 'o/n', level: 'basics', commands: { check: 'x' } });
  writeFileSync(join(dir, 'CLAUDE.md'), '# Portal\n\n<!-- devkit:start -->\n- An older rule.\n<!-- devkit:end -->\n');
  assert.doesNotMatch(says(hook(data, start(dir))), /behind|toolkit \d|\/devkit:refresh/);
});

test('the hook writes no record of the session', () => {
  const { dir, data } = gitHubRepo('basics');
  says(hook(data, start(dir)));
  assert.equal(existsSync(join(data, 'sessions')), false);
});

test('the hook names the first problem of an invalid settings file and exits 0', () => {
  const { dir, data } = gitHubRepo(null);
  writeSettings(dir, { toolkit: '0.1.0', project: 'Portal', repo: 'o/n', commands: { check: 'x' } });
  let text = says(hook(data, start(dir)));
  assert.match(text, /\.claude\/dev-toolkit\.json has problems: level is required/);
  assert.match(text, /Session id: abc/);

  writeSettings(dir, '{ "toolkit": ');
  text = says(hook(data, start(dir)));
  assert.match(text, /has problems: not valid JSON/);
});

test('the hook reads its project from a cwd inside the repo', () => {
  const { dir, data } = gitHubRepo('managed');
  const text = says(hook(data, start(join(dir, '.claude'))));
  assert.match(text, /No session holds/);
});

test('the hook prints nothing and exits 0 on garbage or missing input', () => {
  const data = tempDir('devkit data ');
  quiet(hook(data, 'not json {'));
  quiet(hook(data, ''));
  quiet(hook(data, 'null'));
  const { dir } = gitHubRepo('managed');
  const noData = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(start(dir)), encoding: 'utf8' });
  quiet(noData);
});

test('the hook never calls the network: no gh in its source, and git runs no remote command', () => {
  // gh: a source check, since run() starts programs without a shell and so a
  // stand-in gh script on the PATH would not be found on Windows anyway.
  const source = readFileSync(HOOK, 'utf8');
  assert.doesNotMatch(source, /['"`]gh['"`]/);

  // git: every git command the hook runs is traced, and none reaches a remote.
  const { dir, data, git } = gitHubRepo('basics');
  git('worktree', 'add', '-q', '-b', 'feat/1-a', join(tempDir('devkit worktree '), 'tree'));
  const trace = join(tempDir('devkit trace '), 'git trace.txt');
  says(hook(data, start(dir), { ...process.env, GIT_TRACE: trace }));
  const commands = readFileSync(trace, 'utf8');
  assert.match(commands, /remote/, 'the trace holds the hook\'s git commands');
  assert.doesNotMatch(commands, /\b(fetch|ls-remote|pull|push|remote-https|remote update)\b/);
});

test('the hook names the work in flight from the board, leaving out its own branch', () => {
  const { dir, data, git } = gitHubRepo('managed');
  assert.doesNotMatch(says(hook(data, start(dir))), /In flight/);
  claim(data, 'o/n', { branch: 'feat/12-bills', sessionId: null, title: '#12 Bills', issues: [12], paths: ['src/bills'] });
  claim(data, 'o/n', { branch: 'fix/14-login', sessionId: 'x', title: '#14 Login', issues: [14], paths: [] });
  assert.match(says(hook(data, start(dir))), /In flight: feat\/12-bills \(src\/bills\), fix\/14-login\n/);

  git('add', '-A');
  git('commit', '-q', '-m', 'Settings, so the worktree has them');
  const tree = join(tempDir('devkit worktree '), 'tree');
  git('worktree', 'add', '-q', '-b', 'feat/12-bills', tree);
  assert.match(says(hook(data, start(tree))), /In flight: fix\/14-login\n/);
});

test('the hook still prints, with no in-flight line, when the board cannot be read', () => {
  const { dir, data } = gitHubRepo('managed');
  mkdirSync(workFile(data, 'o/n'), { recursive: true });
  const text = says(hook(data, start(dir)));
  assert.doesNotMatch(text, /In flight/);
  assert.match(text, /Session id: abc/);
});

// develop

const withDevelop = { ...settings, branches: { main: 'main', develop: 'develop', production: null } };

test('managed with develop: the release manager alone pushes main and develop', () => {
  assert.match(startLine({ ...base, settings: withDevelop, role: holder, sessionId: 'mgr' }), /only it pushes main and develop\./);
  assert.match(startLine({ ...base, settings: withDevelop, role: holder }), /never pushes main and develop;/);
  assert.match(startLine({ ...base, settings: withDevelop }), /before pushing main or develop\./);
  assert.doesNotMatch(startLine({ ...base, role: holder }), /develop/);
});

/** A managed project naming develop, with origin/main and origin/develop at HEAD. */
function developRepo(level = 'managed') {
  const repo = gitHubRepo(null);
  writeSettings(repo.dir, {
    toolkit: PLUGIN_VERSION, project: 'Portal', repo: 'o/n', level, commands: { check: 'npm test' },
    branches: { main: 'main', develop: 'develop', production: null },
  });
  repo.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  return repo;
}

test('the hook names develop as the open release when it holds commits main lacks, and no release branch', () => {
  const { dir, data, git } = developRepo();
  git('branch', 'release/v0.2.0');
  assert.doesNotMatch(says(hook(data, start(dir))), /Open release/);
  git('commit', '-q', '--allow-empty', '-m', 'A piece on develop');
  git('commit', '-q', '--allow-empty', '-m', 'Another piece on develop');
  git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  const text = says(hook(data, start(dir)));
  assert.match(text, /Open release: develop, 2 commits not on main yet\n/);
  assert.doesNotMatch(text, /release\/v0\.2\.0/);
  git('commit', '-q', '--allow-empty', '-m', 'A third');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD~2');
  assert.match(says(hook(data, start(dir))), /Open release: develop, 1 commit not on main yet\n/);
});

test('the hook names a release branch, as before, while origin has no develop yet', () => {
  const { dir, data, git } = developRepo();
  git('update-ref', '-d', 'refs/remotes/origin/develop');
  assert.doesNotMatch(says(hook(data, start(dir))), /Open release/);
  git('branch', 'release/v0.2.0');
  assert.match(says(hook(data, start(dir))), /Open release: release\/v0\.2\.0\n/);
});

test('the hook counts unmerged worktrees against the base: work cut from develop with nothing of its own does not count', () => {
  const { dir, data, git } = developRepo('basics');
  git('commit', '-q', '--allow-empty', '-m', 'On develop, not main');
  git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  for (const name of ['feat/1-a', 'feat/2-b']) git('worktree', 'add', '-q', '-b', name, join(tempDir('devkit worktree '), 'tree'), 'origin/develop');
  assert.doesNotMatch(says(hook(data, start(dir))), /start a release manager/);
});

test('a project refreshed onto develop, its main still on the older settings, says nothing of the toolkit, and develop is its open release', () => {
  const repo = gitHubRepo(null);
  const old = { toolkit: '0.0.1', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' } };
  const refreshed = { ...old, toolkit: PLUGIN_VERSION, branches: { main: 'main', develop: 'develop', production: null } };
  writeSettings(repo.dir, old);
  writeFileSync(join(repo.dir, 'CLAUDE.md'), '# Portal\n\n<!-- devkit:start -->\nolder rules\n<!-- devkit:end -->\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'On the older toolkit');
  repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  repo.git('branch', 'release/v0.2.0');
  assert.doesNotMatch(says(hook(repo.data, start(repo.dir))), /behind/, 'nor before develop holds the refresh');

  developAhead(repo, { '.claude/dev-toolkit.json': refreshed, 'CLAUDE.md': `# Portal\n\n${filledSection(refreshed)}` });
  const text = says(hook(repo.data, start(repo.dir)));
  assert.match(text, /Open release: develop, 1 commit not on main yet\n/);
  assert.match(text, /ask Jason which session ships before pushing main or develop\./);
  assert.doesNotMatch(text, /behind/);
  assert.doesNotMatch(text, /release\/v0\.2\.0/);
});

// A project that works as Architect, builders and Integrator

const split = { ...settings, roles: 'split', acronym: 'PT', shipping: 'full', branches: { main: 'main', develop: 'develop', production: null } };
const integrator = { sessionId: 'int', title: 'PT Integrator · v0.2.0', since: '2026-12-17T10:00:00.000Z', agent: 'claude' };
const architect = { sessionId: 'arch', title: 'PT Architect · RC v0.2.0', since: '2026-12-17T09:00:00.000Z', agent: 'claude' };
const installed = { state: 'installed', inWorkTree: false };
const splitBase = { ...base, settings: split, architect, hook: installed, installCommand: 'node git-hook.mjs install' };

test('split: the acronym, the Architect, the release role\'s holder, and that this session never pushes the live branches', () => {
  const text = startLine({ ...splitBase, role: integrator });
  assert.match(text, /^devkit: Portal \(PT\) works as Architect, builders and Integrator\. The Architect is "PT Architect · RC v0\.2\.0"\.\n/);
  assert.match(text, /"PT Integrator · v0\.2\.0" holds the release role\. This session never pushes main and develop; hand work over with \/devkit:hand-over\./);
  assert.match(text, /Session id: abc/);
  assert.doesNotMatch(text, /release manager|managed|ships full|git hook/);
});

test('split: this session holds the release role, so only it pushes, with --as its own id', () => {
  const text = startLine({ ...splitBase, role: integrator, sessionId: 'int' });
  assert.match(text, /This session holds the release role \("PT Integrator · v0\.2\.0"\): only it pushes main and develop, through the toolkit's scripts run with --as int\./);
  assert.doesNotMatch(text, /never pushes/);
});

test('split: no holder, no Architect recorded, and a session that is the Architect', () => {
  const none = startLine({ ...splitBase, architect: null });
  assert.match(none, /No Architect is recorded\./);
  assert.match(none, /No session holds the release role: this session never pushes main and develop unless it takes it\./);
  assert.match(startLine({ ...splitBase, sessionId: 'arch' }), /This session is the Architect\./);
  const all = startLine({ ...splitBase, role: { ...integrator, sessionId: 'arch' }, sessionId: 'arch' });
  assert.match(all, /This session is the Architect\./);
  assert.match(all, /This session holds the release role/, 'one session may hold every role');
});

test('split: a git hook missing or out of date gets one line with the install command; installed says nothing of it', () => {
  const missing = startLine({ ...splitBase, hook: { state: 'not installed', inWorkTree: false } });
  assert.match(missing, /The push guard's git hook is not in this clone: node git-hook\.mjs install\n/);
  assert.match(startLine({ ...splitBase, hook: { state: 'another pre-push', inWorkTree: false } }), /is not in this clone: node git-hook\.mjs install/);
  assert.match(startLine({ ...splitBase, hook: { state: 'out of date', inWorkTree: false } }), /The push guard's git hook in this clone is out of date: node git-hook\.mjs install\n/);
  assert.match(startLine({ ...splitBase, hook: { state: 'not installed', inWorkTree: true } }), /cannot go in this clone: git's hooks folder is inside the project/);
  assert.doesNotMatch(startLine({ ...splitBase, hook: null }), /git hook/);
});

test('the hook in a split project: the holder and Architect from the role record, and the install line until the git hook is in', () => {
  const repo = gitHubRepo(null);
  writeSettings(repo.dir, { project: 'Portal Tools', repo: 'o/n', roles: 'split', commands: { check: 'npm test' }, branches: { develop: 'develop' } });
  takeRole(repo.data, 'o/n', { sessionId: 'int', title: 'PT Integrator · v0.2.0' });
  recordArchitect(repo.data, 'o/n', { sessionId: 'arch', title: 'PT Architect · RC v0.2.0' });
  const before = says(hook(repo.data, start(repo.dir)));
  assert.match(before, /^devkit: Portal Tools \(PT\) works as Architect, builders and Integrator\. The Architect is "PT Architect · RC v0\.2\.0"\./);
  assert.match(before, /"PT Integrator · v0\.2\.0" holds the release role/);
  assert.match(before, /The push guard's git hook is not in this clone: node ".+git-hook\.mjs" install --cwd \. --data ".+"\n/);
  install(repo.dir, repo.data);
  assert.doesNotMatch(says(hook(repo.data, start(repo.dir))), /git hook/);
});

test('the hook in a project moved on develop, its main still on the older settings, speaks of the split roles', () => {
  const repo = gitHubRepo('managed');
  developAhead(repo, { '.claude/dev-toolkit.json': {
    project: 'Portal', repo: 'o/n', roles: 'split', commands: { check: 'npm test' }, branches: { develop: 'develop' },
  } });
  const text = says(hook(repo.data, start(repo.dir)));
  assert.match(text, /^devkit: Portal \(P\) works as Architect, builders and Integrator\./);
  assert.match(text, /No session holds the release role/);
});
