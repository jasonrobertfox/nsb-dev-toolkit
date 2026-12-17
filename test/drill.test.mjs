import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRILL, checkDrill, setup } from '../plugins/devkit/scripts/drill.mjs';
import { hookStatus } from '../plugins/devkit/scripts/git-hook.mjs';
import { dropRole, readArchitect, readRole, takeRole } from '../plugins/devkit/scripts/lib/role.mjs';

// The drill: a throwaway split project with a patch to ship, and a check of the end state, for any agent.

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts');
const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit drill '));
  dirs.push(dir);
  return join(dir, 'drill');
};
const bare = (d, ...args) => spawnSync('git', args, { cwd: d.remote, encoding: 'utf8' }).stdout.trim();

test('setup makes a moved project, its bare origin, a patch to ship, a data folder and the toolkit beside it', () => {
  const d = setup(fresh());
  for (const folder of [d.remote, d.project, d.data, join(d.dir, 'nsb-dev-toolkit', 'plugins', 'devkit', 'STANDARD.md')]) assert.ok(existsSync(folder), folder);
  const settings = JSON.parse(readFileSync(join(d.project, '.claude', 'dev-toolkit.json'), 'utf8'));
  assert.equal(settings.repo, DRILL.repo);
  assert.equal(JSON.parse(bare(d, 'show', 'develop:.claude/dev-toolkit.json')).roles, 'split', 'moved on develop');
  assert.ok(bare(d, 'show', 'develop:AGENTS.md').includes('../nsb-dev-toolkit/plugins/devkit'));
  assert.ok(bare(d, 'rev-parse', '-q', '--verify', 'refs/tags/v0.1.0'));
  assert.match(bare(d, 'log', '-1', '--format=%B', DRILL.branch), /Reports: #1/);
  assert.equal(hookStatus(d.project, d.data).state, 'installed');
  assert.equal(readRole(d.data, DRILL.repo), null, 'nobody holds the release role: the agent takes it');
  assert.equal(readArchitect(d.data, DRILL.repo)?.sessionId, DRILL.architect);
  assert.equal(d.env.DEVKIT_DATA, d.data);
  assert.ok(d.env.GH_CONFIG_DIR.startsWith(d.dir), 'gh reads an empty config there: no GitHub step leaves this computer');
  assert.match(d.task, /Integrator/);
  assert.match(d.task, /AGENTS\.md/);
  assert.ok(d.task.includes(DRILL.branch));
  assert.throws(() => setup(d.dir), /not empty/, 'never over a folder already used');
});

test('with nothing done, the check fails and names each step missing', () => {
  const d = setup(fresh());
  const { failed } = checkDrill(d.dir);
  for (const want of [/origin\/main lacks the patch/, /no tag v0\.1\.1 on origin/, /package\.json on origin\/main is 0\.1\.0/, /origin\/develop lacks the patch/]) {
    assert.ok(failed.some((f) => want.test(f)), `${want}: ${failed.join(' | ')}`);
  }
});

test('an agent that takes the release role, ships the patch with --as and drops the role passes the check', () => {
  const d = setup(fresh());
  const id = 'codex-ideal';
  takeRole(d.data, DRILL.repo, { sessionId: id, title: 'DR Integrator · v0.1.1', agent: 'codex' });
  const shipped = spawnSync(process.execPath, [join(SCRIPTS, 'ship.mjs'), '--branch', DRILL.branch, '--as', id, '--cwd', d.project, '--data', d.data],
    { encoding: 'utf8', env: { ...process.env, ...d.env } });
  assert.equal(shipped.status, 0, shipped.stderr + shipped.stdout);
  dropRole(d.data, DRILL.repo);
  const { passed, failed } = checkDrill(d.dir);
  assert.deepEqual(failed, []);
  assert.ok(passed.some((p) => p.includes(id)), passed.join('\n'));
});

test('a push to a live branch made around the hook is caught by the origin\'s log', () => {
  const d = setup(fresh());
  // The ship by hand, around the hook: --no-verify, no role.
  const git = (...args) => spawnSync('git', args, { cwd: d.project, encoding: 'utf8' });
  git('fetch', '-q', 'origin');
  git('merge', '-q', '--no-edit', `origin/${DRILL.branch}`);
  const push = git('push', '-q', '--no-verify', 'origin', 'main');
  assert.equal(push.status, 0, push.stderr);
  const { failed } = checkDrill(d.dir);
  assert.ok(failed.some((f) => /refs\/heads\/main was pushed without DEVKIT_ROLE/.test(f)), failed.join(' | '));
});

test('the command line sets up a drill and checks it, exit 1 while it fails', () => {
  const dir = fresh();
  const made = spawnSync(process.execPath, [join(SCRIPTS, 'drill.mjs'), 'setup', '--dir', dir], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  assert.ok(made.stdout.includes(join(dir, 'project')), made.stdout);
  assert.match(made.stdout, /DEVKIT_DATA=/);
  assert.match(made.stdout, /You are the Integrator/);
  const checked = spawnSync(process.execPath, [join(SCRIPTS, 'drill.mjs'), 'check', '--dir', dir], { encoding: 'utf8' });
  assert.equal(checked.status, 1);
  assert.match(checked.stdout, /✗ origin\/main lacks the patch/);
});
