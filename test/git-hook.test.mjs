import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookStatus, install, remove } from '../plugins/devkit/scripts/git-hook.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { commitOn, project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/git-hook.mjs', import.meta.url));

/** The environment of a plain terminal: no Claude variables, no DEVKIT_PUSH. */
function plainEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^CLAUDE/i.test(key) && !/^DEVKIT_(PUSH|ROLE)$/.test(key)));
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

/** A project on the toolkit with a commit on main and on develop that origin lacks, so a push of either has something to send. */
function onToolkit() {
  const p = project();
  p.git('commit', '-q', '--allow-empty', '-m', 'Work on main.');
  commitOn(p.dir, 'develop', { 'more.txt': 'more\n' }, 'Work on develop.');
  return p;
}

const hooks = (p) => join(p.dir, '.git', 'hooks');
/** The same folder, however each path spells it (short names, slashes, case). */
const sameFolder = (a, b) => assert.equal(realpathSync.native(a).toLowerCase(), realpathSync.native(b).toLowerCase());

test('installed in a project on the toolkit: a piece branch, main and develop push only with a toolkit script\'s DEVKIT_PUSH', () => {
  const p = onToolkit();
  const done = install(p.dir);
  sameFolder(done.folder, hooks(p));
  assert.ok(existsSync(join(hooks(p), 'pre-push')));
  assert.ok(existsSync(join(hooks(p), 'devkit-pre-push.mjs')));

  p.git('checkout', '-q', '-b', 'feat/12-due');
  p.git('commit', '-q', '--allow-empty', '-m', 'A piece.\n\nReports: #12');
  const byHand = push(p.dir, ['-u', 'origin', 'feat/12-due']);
  assert.equal(byHand.ok, false);
  assert.match(byHand.stderr, /pushes through \/devkit:hand-over/);
  assert.equal(push(p.dir, ['-u', 'origin', 'feat/12-due'], { DEVKIT_PUSH: 'hand-over.mjs' }).ok, true);
  p.git('checkout', '-q', 'main');

  const toMain = push(p.dir, ['origin', 'main']);
  assert.equal(toMain.ok, false);
  assert.match(toMain.stderr, /this push to main is refused/);
  assert.match(toMain.stderr, /"Merge it" button its session offers, or Jason's "merge it": finish\.mjs merges it/);
  assert.equal(push(p.dir, ['origin', 'develop']).ok, false);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_ROLE: 'integrator-1' }).ok, false, 'the old variable is no pass');

  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_PUSH: 'ship.mjs' }).ok, true);
  assert.equal(push(p.dir, ['origin', 'develop'], { DEVKIT_PUSH: 'ship.mjs' }).ok, true);
  assert.equal(run('git', ['rev-parse', 'refs/heads/main'], { cwd: p.bare }), p.git('rev-parse', 'main'));
});

test('a push from a linked worktree meets the same hook', () => {
  const p = onToolkit();
  install(p.dir);
  const tree = join(p.dir, '.claude', 'worktrees', 'piece');
  p.git('worktree', 'add', '-q', '-b', 'feat/13-x', tree, 'develop');
  const git = (...args) => run('git', args, { cwd: tree });
  git('commit', '-q', '--allow-empty', '-m', 'A piece.\n\nReports: #12');
  assert.equal(push(tree, ['origin', 'feat/13-x']).ok, false);
  assert.equal(push(tree, ['origin', 'feat/13-x'], { DEVKIT_PUSH: 'hand-over.mjs' }).ok, true);
  assert.equal(push(tree, ['origin', 'HEAD:develop']).ok, false);
  assert.equal(push(tree, ['origin', 'HEAD:develop'], { DEVKIT_PUSH: 'ship.mjs' }).ok, true);
});

test('a clone with no settings pushes main as before, hook or no hook', () => {
  const p = project();
  install(p.dir);
  p.git('rm', '-q', '.claude/dev-toolkit.json');
  p.git('commit', '-q', '-m', 'Off the toolkit.\n\nReports: #12');
  p.git('update-ref', '-d', 'refs/remotes/origin/develop');
  assert.equal(push(p.dir, ['origin', 'main']).ok, true);
});

test('core.hooksPath outside the work tree is where it goes, and it works there', () => {
  const p = onToolkit();
  const folder = join(mkdtempSync(join(tmpdir(), 'devkit hooks ')), 'shared');
  p.git('config', 'core.hooksPath', folder);
  const done = install(p.dir);
  sameFolder(done.folder, folder);
  assert.ok(existsSync(join(folder, 'pre-push')));
  assert.ok(!existsSync(join(hooks(p), 'pre-push')));
  assert.equal(push(p.dir, ['origin', 'main']).ok, false);
  assert.equal(push(p.dir, ['origin', 'main'], { DEVKIT_PUSH: 'ship.mjs' }).ok, true);
});

test('core.hooksPath inside the work tree is refused, saying why, and nothing changes', () => {
  const p = onToolkit();
  mkdirSync(join(p.dir, '.husky'));
  writeFileSync(join(p.dir, '.husky', 'pre-push'), '#!/bin/sh\nexit 0\n');
  p.git('config', 'core.hooksPath', '.husky');
  assert.throws(() => install(p.dir), /inside the project.*not installed/s);
  assert.deepEqual(readdirSync(join(p.dir, '.husky')), ['pre-push']);
  assert.equal(readFileSync(join(p.dir, '.husky', 'pre-push'), 'utf8'), '#!/bin/sh\nexit 0\n');
});

test('a pre-push already there is kept, runs after the guard with the same ref lines, and still stops a push', () => {
  const p = onToolkit();
  const seen = join(p.data, 'seen.txt').replace(/\\/g, '/');
  const theirs = `#!/bin/sh\necho "args: $1" > '${seen}'\ncat >> '${seen}'\nif [ -f '${seen}.stop' ]; then exit 1; fi\nexit 0\n`;
  writeFileSync(join(hooks(p), 'pre-push'), theirs, { mode: 0o755 });

  const done = install(p.dir);
  assert.equal(done.chained, true);
  assert.equal(readFileSync(join(hooks(p), 'pre-push.before-devkit'), 'utf8'), theirs);

  p.git('checkout', '-q', '-b', 'feat/14-y');
  p.git('commit', '-q', '--allow-empty', '-m', 'A piece.\n\nReports: #12');
  assert.equal(push(p.dir, ['origin', 'feat/14-y'], { DEVKIT_PUSH: 'hand-over.mjs' }).ok, true);
  const text = readFileSync(seen, 'utf8');
  assert.match(text, /^args: origin/);
  assert.match(text, /refs\/heads\/feat\/14-y [0-9a-f]{40} refs\/heads\/feat\/14-y 0{40}/);

  writeFileSync(`${seen}.stop`, '');
  p.git('commit', '-q', '--allow-empty', '-m', 'More.\n\nReports: #12');
  assert.equal(push(p.dir, ['origin', 'feat/14-y'], { DEVKIT_PUSH: 'hand-over.mjs' }).ok, false, 'their refusal still stops the push');

  // The guard's refusal comes first: theirs does not run.
  writeFileSync(seen, 'untouched');
  p.git('checkout', '-q', 'main');
  assert.equal(push(p.dir, ['origin', 'main']).ok, false);
  assert.equal(readFileSync(seen, 'utf8'), 'untouched');
});

test('install twice chains one hook, not two; status says each state; remove puts the old hook back', () => {
  const p = onToolkit();
  assert.equal(hookStatus(p.dir).state, 'not installed');

  writeFileSync(join(hooks(p), 'pre-push'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  assert.deepEqual(
    (({ state, chained }) => ({ state, chained }))(hookStatus(p.dir)),
    { state: 'another pre-push', chained: false },
  );

  install(p.dir);
  install(p.dir);
  assert.deepEqual(readdirSync(hooks(p)).filter((name) => !name.endsWith('.sample')).sort(),
    ['commit-msg', 'devkit-commit-msg.mjs', 'devkit-pre-push.mjs', 'pre-push', 'pre-push.before-devkit']);
  assert.deepEqual((({ state, chained }) => ({ state, chained }))(hookStatus(p.dir)), { state: 'installed', chained: true });

  writeFileSync(join(hooks(p), 'devkit-pre-push.mjs'), '// an older copy\n');
  assert.equal(hookStatus(p.dir).state, 'out of date', 'an older copy of the hook');
  install(p.dir);
  assert.equal(hookStatus(p.dir).state, 'installed');
  // The commit message check is one of the hooks: missing, or another's, is out of date; install chains another's.
  rmSync(join(hooks(p), 'commit-msg'));
  assert.equal(hookStatus(p.dir).state, 'out of date', 'no commit message check');
  writeFileSync(join(hooks(p), 'commit-msg'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  assert.equal(hookStatus(p.dir).state, 'out of date', "another's commit-msg");
  install(p.dir);
  assert.equal(readFileSync(join(hooks(p), 'commit-msg.before-devkit'), 'utf8'), '#!/bin/sh\nexit 0\n');
  assert.equal(hookStatus(p.dir).state, 'installed');

  const gone = remove(p.dir);
  assert.equal(gone.restored, true);
  assert.deepEqual(readdirSync(hooks(p)).filter((name) => !name.endsWith('.sample')).sort(), ['commit-msg', 'pre-push']);
  assert.equal(readFileSync(join(hooks(p), 'pre-push'), 'utf8'), '#!/bin/sh\nexit 0\n');
  assert.equal(hookStatus(p.dir).state, 'another pre-push');
});

test('the hook names no data folder: it reads only the project', () => {
  const p = onToolkit();
  install(p.dir);
  const text = readFileSync(join(hooks(p), 'pre-push'), 'utf8');
  assert.doesNotMatch(text, /DEVKIT_DATA|--data/);
});

test('the command line: install, status and remove, plain and --json', () => {
  const p = onToolkit();
  const cli = (...args) => execFileSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir],
    { encoding: 'utf8', env: plainEnv(), stdio: 'pipe', windowsHide: true });
  assert.match(cli('status'), /not installed/);
  assert.match(cli('install'), /installed in /);
  assert.equal(JSON.parse(cli('status', '--json')).state, 'installed');
  assert.match(cli('remove'), /removed/);
  assert.throws(() => cli('nonsense'), /install\|status\|remove/);
  assert.throws(() => cli('status', '--data', p.data), /"--data" is not an option/);
});
