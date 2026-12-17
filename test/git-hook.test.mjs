import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookStatus, install, remove } from '../plugins/devkit/scripts/git-hook.mjs';
import { takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { commitOn, project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/git-hook.mjs', import.meta.url));

/** The environment of a plain terminal: no Claude variables, no DEVKIT_ROLE. */
function plainEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^CLAUDE/i.test(key) && key !== 'DEVKIT_ROLE'));
  return { ...env, ...extra };
}

/** `git push <args>` from `cwd` as a plain terminal would run it. */
function push(cwd, args, extra = {}) {
  try {
    execFileSync('git', ['push', '-q', ...args], { cwd, env: plainEnv(extra), encoding: 'utf8', stdio: 'pipe', windowsHide: true });
    return { ok: true, stderr: '' };
  } catch (err) {
    return { ok: false, stderr: String(err.stderr ?? '') };
  }
}

/** A project that has moved: its settings say split, committed on main and develop; the role held by `integrator-1`. */
function movedProject() {
  const p = project();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  const settings = { ...JSON.parse(readFileSync(file, 'utf8')), roles: 'split' };
  writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
  p.git('commit', '-q', '-am', 'The project moves.');
  commitOn(p.dir, 'develop', { '.claude/dev-toolkit.json': `${JSON.stringify(settings, null, 2)}\n` }, 'The project moves, on develop.');
  takeRole(p.data, 'o/n', { sessionId: 'integrator-1', title: 'P Integrator · v0.2.0' });
  return p;
}

const hooks = (p) => join(p.dir, '.git', 'hooks');
/** The same folder, however each path spells it (short names, slashes, case). */
const sameFolder = (a, b) => assert.equal(realpathSync.native(a).toLowerCase(), realpathSync.native(b).toLowerCase());

test('installed in a moved project: a feature branch pushes, main and develop only with the holder\'s DEVKIT_ROLE', () => {
  const p = movedProject();
  const done = install(p.dir, p.data);
  sameFolder(done.folder, hooks(p));
  assert.ok(existsSync(join(hooks(p), 'pre-push')));
  assert.ok(existsSync(join(hooks(p), 'devkit-pre-push.mjs')));

  p.git('checkout', '-q', '-b', 'feat/12-due');
  p.git('commit', '-q', '--allow-empty', '-m', 'A piece.');
  assert.equal(push(p.dir, ['-u', 'origin', 'feat/12-due']).ok, true);
  p.git('checkout', '-q', 'main');

  const toMain = push(p.dir, ['origin', 'main']);
  assert.equal(toMain.ok, false);
  assert.match(toMain.stderr, /this push to main is refused/);
  assert.match(toMain.stderr, /P Integrator · v0\.2\.0/);
  assert.equal(push(p.dir, ['origin', 'develop']).ok, false);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'architect-1' }).ok, false);

  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'integrator-1' }).ok, true);
  assert.equal(push(p.dir, ['origin', 'develop'], { DEVKIT_ROLE: 'integrator-1' }).ok, true);
  assert.equal(run('git', ['rev-parse', 'refs/heads/main'], { cwd: p.bare }), p.git('rev-parse', 'main'));
});

test('a push from a linked worktree meets the same hook', () => {
  const p = movedProject();
  install(p.dir, p.data);
  const tree = join(p.dir, '.claude', 'worktrees', 'piece');
  p.git('worktree', 'add', '-q', '-b', 'feat/13-x', tree, 'develop');
  const git = (...args) => run('git', args, { cwd: tree });
  git('commit', '-q', '--allow-empty', '-m', 'A piece.');
  assert.equal(push(tree, ['origin', 'feat/13-x']).ok, true);
  assert.equal(push(tree, ['origin', 'HEAD:develop']).ok, false);
  assert.equal(push(tree, ['origin', 'HEAD:develop'], { DEVKIT_ROLE: 'integrator-1' }).ok, true);
});

test('a project that has not moved pushes main as before, hook or no hook', () => {
  const p = project();
  install(p.dir, p.data);
  p.git('commit', '-q', '--allow-empty', '-m', 'Work.');
  assert.equal(push(p.dir, ['origin', 'main']).ok, true);
});

test('core.hooksPath outside the work tree is where it goes, and it works there', () => {
  const p = movedProject();
  const folder = join(mkdtempSync(join(tmpdir(), 'devkit hooks ')), 'shared');
  p.git('config', 'core.hooksPath', folder);
  const done = install(p.dir, p.data);
  sameFolder(done.folder, folder);
  assert.ok(existsSync(join(folder, 'pre-push')));
  assert.ok(!existsSync(join(hooks(p), 'pre-push')));
  assert.equal(push(p.dir, ['origin', 'main']).ok, false);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'integrator-1' }).ok, true);
});

test('core.hooksPath inside the work tree is refused, saying why, and nothing changes', () => {
  const p = movedProject();
  mkdirSync(join(p.dir, '.husky'));
  writeFileSync(join(p.dir, '.husky', 'pre-push'), '#!/bin/sh\nexit 0\n');
  p.git('config', 'core.hooksPath', '.husky');
  assert.throws(() => install(p.dir, p.data), /inside the project.*not installed/s);
  assert.deepEqual(readdirSync(join(p.dir, '.husky')), ['pre-push']);
  assert.equal(readFileSync(join(p.dir, '.husky', 'pre-push'), 'utf8'), '#!/bin/sh\nexit 0\n');
});

test('a pre-push already there is kept, runs after the guard with the same ref lines, and still stops a push', () => {
  const p = movedProject();
  const seen = join(p.data, 'seen.txt').replace(/\\/g, '/');
  const theirs = `#!/bin/sh\necho "args: $1" > '${seen}'\ncat >> '${seen}'\nif [ -f '${seen}.stop' ]; then exit 1; fi\nexit 0\n`;
  writeFileSync(join(hooks(p), 'pre-push'), theirs, { mode: 0o755 });

  const done = install(p.dir, p.data);
  assert.equal(done.chained, true);
  assert.equal(readFileSync(join(hooks(p), 'pre-push.before-devkit'), 'utf8'), theirs);

  p.git('checkout', '-q', '-b', 'feat/14-y');
  p.git('commit', '-q', '--allow-empty', '-m', 'A piece.');
  assert.equal(push(p.dir, ['origin', 'feat/14-y']).ok, true);
  const text = readFileSync(seen, 'utf8');
  assert.match(text, /^args: origin/);
  assert.match(text, /refs\/heads\/feat\/14-y [0-9a-f]{40} refs\/heads\/feat\/14-y 0{40}/);

  writeFileSync(`${seen}.stop`, '');
  p.git('commit', '-q', '--allow-empty', '-m', 'More.');
  assert.equal(push(p.dir, ['origin', 'feat/14-y']).ok, false, 'their refusal still stops the push');

  // The guard's refusal comes first: theirs does not run.
  writeFileSync(seen, 'untouched');
  p.git('checkout', '-q', 'main');
  assert.equal(push(p.dir, ['origin', 'main']).ok, false);
  assert.equal(readFileSync(seen, 'utf8'), 'untouched');
});

test('install twice chains one hook, not two; status says each state; remove puts the old hook back', () => {
  const p = movedProject();
  assert.equal(hookStatus(p.dir, p.data).state, 'not installed');

  writeFileSync(join(hooks(p), 'pre-push'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  assert.deepEqual(
    (({ state, chained }) => ({ state, chained }))(hookStatus(p.dir, p.data)),
    { state: 'another pre-push', chained: false },
  );

  install(p.dir, p.data);
  install(p.dir, p.data);
  assert.deepEqual(readdirSync(hooks(p)).filter((name) => !name.endsWith('.sample')).sort(),
    ['devkit-pre-push.mjs', 'pre-push', 'pre-push.before-devkit']);
  assert.deepEqual((({ state, chained }) => ({ state, chained }))(hookStatus(p.dir, p.data)), { state: 'installed', chained: true });

  assert.equal(hookStatus(p.dir, join(p.data, 'elsewhere')).state, 'out of date', 'another data folder');
  writeFileSync(join(hooks(p), 'devkit-pre-push.mjs'), '// an older copy\n');
  assert.equal(hookStatus(p.dir, p.data).state, 'out of date', 'an older copy of the hook');
  install(p.dir, p.data);
  assert.equal(hookStatus(p.dir, p.data).state, 'installed');

  const gone = remove(p.dir);
  assert.equal(gone.restored, true);
  assert.deepEqual(readdirSync(hooks(p)).filter((name) => !name.endsWith('.sample')), ['pre-push']);
  assert.equal(readFileSync(join(hooks(p), 'pre-push'), 'utf8'), '#!/bin/sh\nexit 0\n');
  assert.equal(hookStatus(p.dir, p.data).state, 'another pre-push');
});

test('a data folder with a quote and spaces is written into the hook safely', () => {
  const p = movedProject();
  const data = join(mkdtempSync(join(tmpdir(), 'devkit data ')), "it's here");
  mkdirSync(data);
  takeRole(data, 'o/n', { sessionId: 'integrator-2', title: 'T' });
  install(p.dir, data);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'integrator-1' }).ok, false);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'integrator-2' }).ok, true);
});

test('the command line: install, status and remove, plain and --json', () => {
  const p = movedProject();
  const cli = (...args) => execFileSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir, '--data', p.data],
    { encoding: 'utf8', env: plainEnv(), stdio: 'pipe', windowsHide: true });
  assert.match(cli('status'), /not installed/);
  assert.match(cli('install'), /installed in /);
  assert.equal(JSON.parse(cli('status', '--json')).state, 'installed');
  assert.match(cli('remove'), /removed/);
  assert.throws(() => cli('nonsense'), /install\|status\|remove/);
});
