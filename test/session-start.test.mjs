import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLine } from '../plugins/devkit/hooks/session-start.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { recordArchitect } from '../plugins/devkit/scripts/lib/role.mjs';
import { claim, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { filledAgentsSection, filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'hooks', 'session-start.mjs');

const settings = {
  project: 'Portal', repo: 'o/n', acronym: 'PT', keepEfforts: [],
  branches: { main: 'main', develop: 'develop', production: null },
  commands: { check: 'npm test', ship: null, patch: null, rollback: null, live: null },
  guard: { commands: [] }, devServer: null,
};
const architect = { sessionId: 'arch', title: 'PT Architect · RC v0.2.0', since: '2026-12-17T09:00:00.000Z', agent: 'claude' };
const installed = { state: 'installed', inWorkTree: false };
const base = { settings, sessionId: 'abc', isGitHubRepo: true, architect, hook: installed, installCommand: 'node git-hook.mjs install' };

const MERGES = 'A work session merges its own pull request with finish.mjs; only ship.mjs pushes main.';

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

test('an invalid settings file: says it has problems and names the first', () => {
  const text = startLine({ ...base, settings: null, settingsProblems: ['commands.check is required', 'repo is wrong'] });
  assert.match(text, /\.claude\/dev-toolkit\.json has problems/);
  assert.match(text, /commands\.check is required/);
  assert.doesNotMatch(text, /repo is wrong/);
  assert.match(text, /Session id: abc/);
});

test('a project: the acronym, the Architect, and once that a work session merges its own pull request', () => {
  const text = startLine(base);
  assert.match(text, /^devkit: Portal \(PT\) is on the toolkit\. The Architect is "PT Architect · RC v0\.2\.0"\.\n/);
  assert.equal(text.split(MERGES).length, 2, 'said once');
  assert.match(text, /Session id: abc/);
  assert.doesNotMatch(text, /release role|release manager|Integrator|managed|basics|ships|git hook|behind|\/devkit:refresh/);
});

test('a project not current with the toolkit gets one line saying so; a current one nothing', () => {
  const old = startLine({ ...base, oldRules: true });
  assert.equal(old.split('\n').filter((l) => l === 'This project is on the old toolkit rules: say refresh.').length, 1);
  assert.doesNotMatch(startLine(base), /old toolkit rules/);
  assert.doesNotMatch(startLine({ ...base, settings: null, oldRules: true }), /old toolkit rules/, 'a project not on the toolkit is told to adopt it');
});

test("a checkout whose sections lag develop's is told once that the toolkit's pages win, and not when it is told to refresh", () => {
  const lags = startLine({ ...base, sectionsLag: true });
  assert.equal(lags.split('\n').filter((l) => l.startsWith("This checkout's toolkit sections lag")).length, 1);
  assert.doesNotMatch(startLine({ ...base, sectionsLag: true, oldRules: true }), /sections lag/);
});

test('no Architect recorded, and a session that is the Architect', () => {
  const none = startLine({ ...base, architect: null });
  assert.match(none, /No Architect is recorded\./);
  assert.ok(none.includes(MERGES));
  assert.match(startLine({ ...base, sessionId: 'arch' }), /This session is the Architect\./);
});

test('a git hook missing or out of date gets one line with the install command; installed says nothing of it', () => {
  const missing = startLine({ ...base, hook: { state: 'not installed', inWorkTree: false } });
  assert.match(missing, /The push guard's git hook is not in this clone: node git-hook\.mjs install\n/);
  assert.match(startLine({ ...base, hook: { state: 'another pre-push', inWorkTree: false } }), /is not in this clone: node git-hook\.mjs install/);
  assert.match(startLine({ ...base, hook: { state: 'out of date', inWorkTree: false } }), /The push guard's git hook in this clone is out of date: node git-hook\.mjs install\n/);
  assert.match(startLine({ ...base, hook: { state: 'not installed', inWorkTree: true } }), /cannot go in this clone: git's hooks folder is inside the project/);
  assert.doesNotMatch(startLine({ ...base, hook: null }), /git hook/);
});

test('names the open release, or says nothing of one when there is none', () => {
  assert.match(startLine({ ...base, openRelease: 'develop, 2 commits not on main yet' }), /Open release: develop, 2 commits not on main yet\n/);
  assert.doesNotMatch(startLine({ ...base, openRelease: null }), /Open release/);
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
    { ...base, openRelease: 'develop, 1 commit not on main yet', hook: { state: 'out of date', inWorkTree: false }, oldRules: true },
    { ...base, architect: null, openRelease: 'release/v0.1.0' },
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

/** The settings file of a project on the toolkit, naming develop. */
const SETTINGS_FILE = { project: 'Portal', repo: 'o/n', commands: { check: 'npm test' }, branches: { develop: 'develop' } };

/** A repo whose origin is on GitHub, with origin/main known locally, and settings (none when `settingsFile` is null). */
function gitHubRepo(settingsFile = SETTINGS_FILE) {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n.git');
  repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  if (settingsFile) writeSettings(repo.dir, settingsFile);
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

test('the hook names the open release from local and remote-tracking refs, the highest winning', () => {
  const { dir, data, git } = gitHubRepo();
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
  const { dir, data, git } = gitHubRepo();
  git('update-ref', 'refs/remotes/origin/release/v0.3.0', 'HEAD');
  assert.match(says(hook(data, start(dir))), /Open release: release\/v0\.3\.0\n/);
});

const OLD = 'This project is on the old toolkit rules: say refresh.';
const LAGS = "This checkout's toolkit sections lag origin/develop's until the project's next release: where they differ, the toolkit's pages win.";
const VERSION = JSON.parse(readFileSync(join(dirname(HOOK), '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;
/** A project current with the toolkit on local files: its settings, both sections and the git hooks. */
function currentRepo() {
  const repo = gitHubRepo();
  const filled = { ...SETTINGS_FILE, branches: { main: 'main', develop: 'develop', production: null } };
  writeSettings(repo.dir, filled);
  writeFileSync(join(repo.dir, 'CLAUDE.md'), `# Portal\n\n${filledSection(filled)}`);
  writeFileSync(join(repo.dir, 'AGENTS.md'), filledAgentsSection(filled));
  install(repo.dir);
  return repo;
}

test('the hook says, from local files only, when the project is on the old toolkit rules: refresh would change it, or the rules check names a line', () => {
  const current = currentRepo();
  assert.doesNotMatch(says(hook(current.data, start(current.dir))), /old toolkit rules/);
  // A section that differs from the template.
  const lagging = currentRepo();
  writeFileSync(join(lagging.dir, 'CLAUDE.md'), '# Portal\n\n<!-- devkit:start -->\n- An older rule.\n<!-- devkit:end -->\n');
  assert.ok(says(hook(lagging.data, start(lagging.dir))).includes(`${OLD}\n`));
  // Settings with keys refresh takes out.
  const dropped = currentRepo();
  writeSettings(dropped.dir, { ...SETTINGS_FILE, branches: { main: 'main', develop: 'develop', production: null }, roles: 'split', level: 'managed' });
  assert.ok(says(hook(dropped.data, start(dropped.dir))).includes(OLD));
  // A line the rules check names.
  const retired = currentRepo();
  writeFileSync(join(retired.dir, 'CLAUDE.local.md'), 'Ask the release manager.\n');
  assert.ok(says(hook(retired.data, start(retired.dir))).includes(OLD));
  // The git hooks missing.
  const unhooked = currentRepo();
  run('git', ['config', 'core.hooksPath', join(tempDir('devkit hooks '), 'none')], { cwd: unhooked.dir });
  assert.ok(says(hook(unhooked.data, start(unhooked.dir))).includes(OLD));
});

test('the hook records the toolkit version a session starts on, keeping the one a resumed session has; outside the toolkit none', () => {
  const { dir, data } = currentRepo();
  says(hook(data, start(dir)));
  const record = join(data, 'sessions', 'abc.json');
  assert.deepEqual(JSON.parse(readFileSync(record, 'utf8')), { toolkit: VERSION });
  writeFileSync(record, JSON.stringify({ toolkit: '0.0.1' }));
  says(hook(data, { ...start(dir), source: 'resume' }));
  assert.deepEqual(JSON.parse(readFileSync(record, 'utf8')), { toolkit: '0.0.1' }, 'told at its next turn instead');
  const plain = gitHubRepo(null);
  says(hook(plain.data, start(plain.dir)));
  assert.equal(existsSync(join(plain.data, 'sessions')), false);
});

test("a checkout whose sections lag origin's develop, as a main checkout on main does until the next release, is told the toolkit's pages win", () => {
  const p = currentRepo();
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'Current sections.\n\nReports: #1');
  p.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  assert.doesNotMatch(says(hook(p.data, start(p.dir))), /lag/);
  writeFileSync(join(p.dir, 'CLAUDE.md'), '# Portal\n\n<!-- devkit:start -->\n- The Integrator ships.\n<!-- devkit:end -->\n');
  const said = says(hook(p.data, start(p.dir)));
  assert.ok(said.includes(`${LAGS}\n`), said);
  assert.doesNotMatch(said, /old toolkit rules/, "develop is current: there is nothing to refresh");
});

test('the hook names the first problem of an invalid settings file and exits 0', () => {
  const { dir, data } = gitHubRepo(null);
  writeSettings(dir, { project: 'Portal', repo: 'o/n' });
  let text = says(hook(data, start(dir)));
  assert.match(text, /\.claude\/dev-toolkit\.json has problems: commands\.check is required/);
  assert.match(text, /Session id: abc/);

  writeSettings(dir, '{ "toolkit": ');
  text = says(hook(data, start(dir)));
  assert.match(text, /has problems: not valid JSON/);
});

test('the hook reads its project from a cwd inside the repo', () => {
  const { dir, data } = gitHubRepo();
  const text = says(hook(data, start(join(dir, '.claude'))));
  assert.match(text, /^devkit: Portal \(P\) is on the toolkit\./);
});

test('the hook prints nothing and exits 0 on garbage or missing input', () => {
  const data = tempDir('devkit data ');
  quiet(hook(data, 'not json {'));
  quiet(hook(data, ''));
  quiet(hook(data, 'null'));
  const { dir } = gitHubRepo();
  const noData = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(start(dir)), encoding: 'utf8' });
  quiet(noData);
});

test('the hook never calls the network: no gh in its source, and git runs no remote command', () => {
  // gh: a source check, since run() starts programs without a shell and so a
  // stand-in gh script on the PATH would not be found on Windows anyway.
  const source = readFileSync(HOOK, 'utf8');
  assert.doesNotMatch(source, /['"`]gh['"`]/);

  // git: every git command the hook runs is traced, and none reaches a remote.
  const { dir, data, git } = gitHubRepo();
  git('worktree', 'add', '-q', '-b', 'feat/1-a', join(tempDir('devkit worktree '), 'tree'));
  const trace = join(tempDir('devkit trace '), 'git trace.txt');
  says(hook(data, start(dir), { ...process.env, GIT_TRACE: trace }));
  const commands = readFileSync(trace, 'utf8');
  assert.match(commands, /remote/, 'the trace holds the hook\'s git commands');
  assert.doesNotMatch(commands, /\b(fetch|ls-remote|pull|push|remote-https|remote update)\b/);
});

function codexStart(dir, home, id, data) {
  const local = join(home, '.codex', 'plugins', 'data', 'devkit-nsb');
  const env = { ...process.env, HOME: home, USERPROFILE: home, PLUGIN_DATA: local, CLAUDE_PLUGIN_DATA: local };
  if (data) env.DEVKIT_DATA = data;
  else delete env.DEVKIT_DATA;
  return says(spawnSync(process.execPath, [HOOK, '--codex'], {
    input: JSON.stringify(start(dir, id)), encoding: 'utf8', env,
  }));
}

test('Codex sees the same Architect and work as Claude even with a separate plugin data folder', () => {
  const { dir } = gitHubRepo();
  const home = tempDir('devkit home ');
  const shared = join(home, '.claude', 'plugins', 'data', 'devkit-nsb');
  recordArchitect(shared, 'o/n', { sessionId: 'arch', title: 'Portal Architect', agent: 'claude' });
  claim(shared, 'o/n', { branch: 'feat/12-bills', sessionId: 'other', title: '#12 Bills', issues: [12], paths: [] });
  const text = codexStart(dir, home, 'thread-1');
  assert.match(text, /The Architect is "Portal Architect"/);
  assert.match(text, /In flight: feat\/12-bills/);
  assert.match(text, /Session id: codex-thread-1\n/);
  assert.equal(text, says(hook(shared, start(dir, 'codex-thread-1'))));
});

test('Codex uses DEVKIT_DATA for a drill and recognizes its own Architect session', () => {
  const { dir, data } = gitHubRepo();
  const home = tempDir('devkit home ');
  recordArchitect(data, 'o/n', { sessionId: 'codex-thread-2', title: 'Drill Architect', agent: 'codex' });
  const text = codexStart(dir, home, 'thread-2', data);
  assert.match(text, /This session is the Architect\./);
  assert.match(text, /Session id: codex-thread-2\n/);
  assert.equal(codexStart(dir, home, 'codex-thread-2', data), text);
  assert.match(says(hook(data, start(dir, 'thread-2'))), /Session id: thread-2\n/);
});

test('the hook names the work in flight from the board, leaving out its own branch', () => {
  const { dir, data, git } = gitHubRepo();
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
  const { dir, data } = gitHubRepo();
  mkdirSync(workFile(data, 'o/n'), { recursive: true });
  const text = says(hook(data, start(dir)));
  assert.doesNotMatch(text, /In flight/);
  assert.match(text, /Session id: abc/);
});

// develop

/** A project naming develop, with origin/main and origin/develop at HEAD. */
function developRepo() {
  const repo = gitHubRepo();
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

test('a project refreshed onto develop, its main still on the older settings, says nothing of the toolkit, and develop is its open release', () => {
  const repo = gitHubRepo(null);
  const old = { toolkit: '0.0.1', project: 'Portal', repo: 'o/n', roles: 'split', commands: { check: 'npm test' } };
  const refreshed = { project: 'Portal', repo: 'o/n', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop', production: null } };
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
  assert.ok(text.includes(MERGES), text);
  assert.doesNotMatch(text, /behind/);
  assert.doesNotMatch(text, /release\/v0\.2\.0/);
});

test('the hook: the Architect from its record, and the install line until the git hook is in', () => {
  const repo = gitHubRepo({ ...SETTINGS_FILE, project: 'Portal Tools' });
  recordArchitect(repo.data, 'o/n', { sessionId: 'arch', title: 'PT Architect · RC v0.2.0' });
  const before = says(hook(repo.data, start(repo.dir)));
  assert.match(before, /^devkit: Portal Tools \(PT\) is on the toolkit\. The Architect is "PT Architect · RC v0\.2\.0"\./);
  assert.ok(before.includes(MERGES), before);
  assert.match(before, /The push guard's git hook is not in this clone: node ".+git-hook\.mjs" install --cwd \.\n/);
  install(repo.dir);
  assert.doesNotMatch(says(hook(repo.data, start(repo.dir))), /git hook/);
});

test('the hook still prints when the Architect\'s file cannot be read', () => {
  const { dir, data } = gitHubRepo();
  mkdirSync(join(data, 'roles', 'o__n.json'), { recursive: true });
  const text = says(hook(data, start(dir)));
  assert.match(text, /No Architect is recorded/);
  assert.match(text, /Session id: abc/);
});
