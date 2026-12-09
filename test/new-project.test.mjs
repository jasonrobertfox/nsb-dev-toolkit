import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planNewProject, createProject } from '../plugins/devkit/scripts/new-project.mjs';
import { STATUS_LABELS } from '../plugins/devkit/scripts/labels.mjs';
import { validateSettings } from '../plugins/devkit/scripts/lib/settings.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { fakeExec } from './helpers.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const SCRIPT = join(PLUGIN, 'scripts', 'new-project.mjs');
const TEMPLATE = readFileSync(join(PLUGIN, 'templates', 'claude-md-section.md'), 'utf8');
const FIRST_COMMIT = "The project's first commit: the development toolkit's basics";

const madeDirs = [];
after(() => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

/** A new, empty projects folder whose name holds a space. */
function projectsRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'devkit projects '));
  madeDirs.push(dir);
  return dir;
}

const configAt = (root) => ({ owner: 'jasonrobertfox', projectsRoot: root, visibility: 'private' });
const config = configAt('C:/Software Development');

/**
 * A runner that sends git to the real `run` (with a test identity) and gh to a
 * fakeExec built from `ghTable`. Records every call, with its cwd, in order.
 */
function testExec(ghTable) {
  const gh = fakeExec(ghTable);
  const calls = [];
  const exec = (cmd, args = [], opts = {}) => {
    calls.push({ key: `${cmd} ${args.join(' ')}`, cmd, args, cwd: opts.cwd });
    if (cmd === 'git') {
      return run('git', [
        '-c', 'user.name=Devkit Test', '-c', 'user.email=devkit-test@example.invalid',
        '-c', 'commit.gpgsign=false', ...args,
      ], opts);
    }
    return gh(cmd, args, opts);
  };
  exec.calls = calls;
  return exec;
}

const notOnGitHub = {
  'gh repo view': new Error('gh repo view failed: GraphQL: Could not resolve to a Repository'),
  'gh repo create': 'https://github.com/jasonrobertfox/tank-level-alarm',
  'gh label list': '[]',
  'gh label create': '',
};

test('planNewProject: the repo, the folder and the settings', () => {
  const plan = planNewProject({ name: 'Tank Level Alarm', effort: 'Wood Boiler', config, toolkitVersion: '0.1.0' });
  assert.equal(plan.repo, 'jasonrobertfox/tank-level-alarm');
  assert.ok(plan.dir.endsWith('tank-level-alarm'));
  assert.equal(plan.visibility, 'private');
  assert.deepEqual(Object.keys(plan.files).sort(), ['.claude/dev-toolkit.json', '.gitignore', 'CLAUDE.md', 'README.md']);

  const s = JSON.parse(plan.files['.claude/dev-toolkit.json']);
  assert.deepEqual(validateSettings(s), []);
  assert.equal(s.level, 'basics');
  assert.equal(s.shipping, 'light');
  assert.deepEqual(s.keepEfforts, ['Wood Boiler']);
  assert.equal(s.toolkit, '0.1.0');
  assert.equal(s.project, 'Tank Level Alarm');
  assert.equal(s.repo, 'jasonrobertfox/tank-level-alarm');
  assert.equal(s.commands.check, 'echo no checks yet');
  assert.equal('remoteControlAtStartup' in s, false);

  assert.match(plan.files['CLAUDE.md'], /<!-- devkit:start -->/);
  assert.match(plan.files['.gitignore'], /^\.env$/m);
  assert.match(plan.files['.gitignore'], /^node_modules$/m);
  assert.match(plan.files['.gitignore'], /^\.claude\/worktrees$/m);
  assert.equal(plan.files['README.md'], '# Tank Level Alarm\n');
});

test('planNewProject: CLAUDE.md is the name, then the template filled in', () => {
  const plan = planNewProject({ name: 'Tank Level Alarm', config, toolkitVersion: '0.1.0' });
  const expected = '# Tank Level Alarm\n\n'
    + TEMPLATE.replaceAll('{{project}}', 'Tank Level Alarm').replaceAll('{{check}}', 'echo no checks yet');
  assert.equal(plan.files['CLAUDE.md'], expected);
  assert.doesNotMatch(plan.files['CLAUDE.md'], /\{\{/);
});

test('planNewProject: no effort means no keep efforts', () => {
  const plan = planNewProject({ name: 'Tank Level Alarm', config, toolkitVersion: '0.1.0' });
  assert.deepEqual(JSON.parse(plan.files['.claude/dev-toolkit.json']).keepEfforts, []);
});

test('planNewProject: a given slug names the folder and the repo', () => {
  const plan = planNewProject({ name: 'Tank Level Alarm', slug: 'tank-alarm', config, toolkitVersion: '0.1.0' });
  assert.equal(plan.repo, 'jasonrobertfox/tank-alarm');
  assert.ok(plan.dir.endsWith('tank-alarm'));
  assert.equal(JSON.parse(plan.files['.claude/dev-toolkit.json']).project, 'Tank Level Alarm');
});

test('planNewProject: every word of a long name goes into the slug', () => {
  const plan = planNewProject({ name: 'The Big Shop Tank Level Alarm Two', config, toolkitVersion: '0.1.0' });
  assert.equal(plan.repo, 'jasonrobertfox/the-big-shop-tank-level-alarm-two');
});

test('planNewProject: refuses a bad name or slug', () => {
  const base = { config, toolkitVersion: '0.1.0' };
  assert.throws(() => planNewProject({ ...base, name: '  ' }), /name/);
  assert.throws(() => planNewProject({ ...base, name: '!!!' }), /slug/);
  assert.throws(() => planNewProject({ ...base, name: 'Café Menu' }), /slug/);
  for (const bad of ['Tank', '-tank', 'tank_alarm', 'tank alarm', 'tank/alarm']) {
    assert.throws(() => planNewProject({ ...base, name: 'Tank', slug: bad }), /slug/, bad);
  }
});

test('createProject: the folder, the four files, one commit on main, the repo and the labels', () => {
  const root = projectsRoot();
  const plan = planNewProject({ name: 'Tank Level Alarm', effort: 'Wood Boiler', config: configAt(root), toolkitVersion: '0.1.0' });
  const exec = testExec(notOnGitHub);

  createProject(plan, exec);

  assert.equal(plan.dir, join(root, 'tank-level-alarm'));
  for (const [path, text] of Object.entries(plan.files)) {
    assert.equal(readFileSync(join(plan.dir, path), 'utf8'), text, path);
  }
  const git = (...args) => run('git', args, { cwd: plan.dir });
  assert.equal(git('branch', '--show-current'), 'main');
  assert.equal(git('rev-list', '--count', 'HEAD'), '1');
  assert.equal(git('log', '-1', '--format=%s'), FIRST_COMMIT);
  assert.equal(git('status', '--porcelain'), '');
  assert.deepEqual(git('ls-files').split('\n').sort(), ['.claude/dev-toolkit.json', '.gitignore', 'CLAUDE.md', 'README.md']);

  const ghCalls = exec.calls.filter((call) => call.cmd === 'gh');
  assert.equal(ghCalls[0].key, 'gh repo view jasonrobertfox/tank-level-alarm');
  assert.deepEqual(ghCalls[1].args, ['repo', 'create', 'jasonrobertfox/tank-level-alarm', '--private', '--source', '.', '--push']);
  assert.equal(ghCalls[1].cwd, plan.dir);
  assert.match(ghCalls[2].key, /^gh label list --repo jasonrobertfox\/tank-level-alarm/);
  const created = ghCalls.slice(3).map((call) => call.args[2]);
  assert.deepEqual(created, STATUS_LABELS);
  assert.equal(ghCalls.length, 3 + STATUS_LABELS.length);

  const keys = exec.calls.map((call) => call.key);
  const viewAt = keys.indexOf('gh repo view jasonrobertfox/tank-level-alarm');
  const commitAt = keys.findIndex((key) => key.startsWith('git commit'));
  const createAt = keys.findIndex((key) => key.startsWith('gh repo create'));
  assert.ok(viewAt < commitAt && commitAt < createAt, keys.join('\n'));
  for (const call of exec.calls.filter((c) => c.cmd === 'git')) assert.equal(call.cwd, plan.dir);
});

test('createProject: a second run refuses, calls nothing and leaves the folder alone', () => {
  const root = projectsRoot();
  const plan = planNewProject({ name: 'Tank Level Alarm', config: configAt(root), toolkitVersion: '0.1.0' });
  createProject(plan, testExec(notOnGitHub));
  const head = run('git', ['rev-parse', 'HEAD'], { cwd: plan.dir });

  const again = testExec(notOnGitHub);
  assert.throws(() => createProject(plan, again), /already exists/);
  assert.deepEqual(again.calls, []);
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: plan.dir }), head);
});

test('createProject: a repo already on GitHub is refused before any folder is made', () => {
  const root = projectsRoot();
  const plan = planNewProject({ name: 'Tank Level Alarm', config: configAt(root), toolkitVersion: '0.1.0' });
  const exec = testExec({ 'gh repo view': '{"name":"tank-level-alarm"}' });
  assert.throws(() => createProject(plan, exec), /already on GitHub/);
  assert.deepEqual(exec.calls.map((call) => call.key), ['gh repo view jasonrobertfox/tank-level-alarm']);
  assert.equal(existsSync(plan.dir), false);
  assert.deepEqual(readdirSync(root), []);
});

test('createProject: gh repo create failing stops, keeps the folder and says what was made', () => {
  const root = projectsRoot();
  const plan = planNewProject({ name: 'Tank Level Alarm', config: configAt(root), toolkitVersion: '0.1.0' });
  const exec = testExec({ ...notOnGitHub, 'gh repo create': new Error('gh repo create failed: HTTP 401 Bad credentials') });

  assert.throws(
    () => createProject(plan, exec),
    /made the folder and the first commit; the GitHub repo was not created: gh repo create failed: HTTP 401 Bad credentials/,
  );
  assert.equal(exec.calls.some((call) => call.key.startsWith('gh label')), false);
  assert.equal(run('git', ['log', '-1', '--format=%s'], { cwd: plan.dir }), FIRST_COMMIT);
});

test('createProject: the labels failing says the repo was made', () => {
  const root = projectsRoot();
  const plan = planNewProject({ name: 'Tank Level Alarm', config: configAt(root), toolkitVersion: '0.1.0' });
  const exec = testExec({ ...notOnGitHub, 'gh label list': new Error('gh label list failed: HTTP 502') });
  assert.throws(
    () => createProject(plan, exec),
    /made the folder, the first commit and the GitHub repo; the status labels were not made: gh label list failed: HTTP 502/,
  );
  assert.ok(existsSync(plan.dir));
});

/** Run the script with no git or gh reachable: an empty folder as the only PATH. */
function cliWithoutTools(...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path'));
  env.PATH = projectsRoot();
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env });
}

test('--dry-run prints the plan and makes nothing', () => {
  const root = projectsRoot();
  const result = cliWithoutTools('--dry-run', '--name', 'Scratch Lark', '--effort', 'Wood Boiler', '--projects-root', root);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const plan = planNewProject({
    name: 'Scratch Lark', effort: 'Wood Boiler',
    config: { ...JSON.parse(readFileSync(join(PLUGIN, 'config.json'), 'utf8')), projectsRoot: root },
    toolkitVersion: JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version,
  });
  assert.ok(result.stdout.includes(plan.dir), 'the folder');
  assert.ok(result.stdout.includes('jasonrobertfox/scratch-lark'), 'the repo');
  for (const [path, text] of Object.entries(plan.files)) {
    assert.ok(result.stdout.includes(path), path);
    assert.ok(result.stdout.includes(text), `the text of ${path}`);
  }
  assert.deepEqual(readdirSync(root), []);
});

test('the command line refuses bad arguments with a plain message and makes nothing', () => {
  const root = projectsRoot();
  for (const [args, message] of [
    [[], /--name/],
    [['--name'], /--name/],
    [['--name', 'Tank', '--slug', 'Bad_Slug'], /slug/],
    [['--name', 'Tank', '--colour', 'red'], /--colour/],
  ]) {
    const result = cliWithoutTools(...args, '--projects-root', root);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
  assert.deepEqual(readdirSync(root), []);
});

test('config.json names the owner, the projects folder and the visibility', () => {
  assert.deepEqual(JSON.parse(readFileSync(join(PLUGIN, 'config.json'), 'utf8')), {
    owner: 'jasonrobertfox', projectsRoot: 'C:/Software Development', visibility: 'private',
  });
});
