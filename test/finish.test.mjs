import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { develop } from '../plugins/devkit/scripts/develop.mjs';
import { finish } from '../plugins/devkit/scripts/finish.mjs';
import { dropRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { readWork, setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { ghFake, moveOver, piece, project } from './helpers.mjs';

/** A check stand-in that answers `ok` and counts its runs. */
function checker(ok = true) {
  const runs = [];
  const runCheck = (command, cwd) => {
    runs.push(cwd);
    return { ok };
  };
  runCheck.runs = runs;
  return runCheck;
}

/** A piece pushed and handed over, as hand-over.mjs leaves it. */
function handed(p, branch, opts) {
  const w = piece(p, branch, opts);
  w.git('push', '-q', '-u', 'origin', branch);
  setState(p.data, 'o/n', branch, 'handed-over');
  return w;
}

const originHas = (p, ref) => {
  try {
    return run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: p.bare });
  } catch {
    return null;
  }
};
const developTree = (p) => join(p.dir, '.claude', 'worktrees', 'develop');
const onDevelop = (p, file) => {
  try {
    run('git', ['cat-file', '-e', `refs/heads/develop:${file}`], { cwd: p.bare });
    return true;
  } catch {
    return false;
  }
};

test('merges the pieces, checks once, pushes develop, labels them finished and sweeps them', () => {
  const p = project();
  const a = handed(p, 'feat/12-bills', { issues: [12] });
  handed(p, 'feat/13-due', { issues: [13] });
  const exec = ghFake();
  const runCheck = checker();
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills', 'feat/13-due'], exec, runCheck });
  assert.deepEqual(done.merged, ['feat/12-bills', 'feat/13-due']);
  assert.equal(runCheck.runs.length, 1);
  assert.ok(onDevelop(p, 'feat-12-bills.txt') && onDevelop(p, 'feat-13-due.txt'), 'develop on origin holds both');
  for (const n of [12, 13]) assert.ok(exec.calls.some((c) => c.startsWith(`gh issue edit ${n} --repo o/n --add-label finished`)), exec.calls.join('\n'));
  assert.equal(existsSync(a.tree), false, 'the worktree is gone');
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch on GitHub is gone');
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), [], 'off the board');
  const message = run('git', ['log', '-1', '--format=%B', 'refs/heads/develop^{/feat.13-due is merged}'], { cwd: p.bare });
  assert.match(message, /^The work on feat\/13-due is merged into develop\./);
  assert.match(message, /^Reports: #13$/m);
});

test('refuses a patch, pointing to ship.mjs', () => {
  const p = project();
  handed(p, 'fix/14-total', { base: 'main', issues: [14] });
  assert.throws(() => finish(p.dir, p.data, { branches: ['fix/14-total'], exec: ghFake(), runCheck: checker() }), /patch.*ship\.mjs --branch fix\/14-total/s);
});

test('refuses a piece still building', () => {
  const p = project();
  piece(p, 'feat/12-bills');
  assert.throws(() => finish(p.dir, p.data, { branches: ['feat/12-bills'], exec: ghFake(), runCheck: checker() }), /not handed over/);
});

test('a conflict stops with the files named and develop not pushed', () => {
  const p = project();
  handed(p, 'feat/12-bills', { files: { 'shared.txt': 'mine\n' }, issues: [12] });
  handed(p, 'feat/13-due', { files: { 'shared.txt': 'theirs\n' }, issues: [13] });
  const before = originHas(p, 'refs/heads/develop');
  const runCheck = checker();
  assert.throws(() => finish(p.dir, p.data, { branches: ['feat/12-bills', 'feat/13-due'], exec: ghFake(), runCheck }),
    (err) => /conflict/.test(err.message) && /shared\.txt/.test(err.message) && /run finish\.mjs again/.test(err.message));
  assert.equal(originHas(p, 'refs/heads/develop'), before);
  assert.equal(runCheck.runs.length, 0);
});

test('run again after the conflict is resolved, it skips what is merged', () => {
  const p = project();
  handed(p, 'feat/12-bills', { files: { 'shared.txt': 'mine\n' }, issues: [12] });
  handed(p, 'feat/13-due', { files: { 'shared.txt': 'theirs\n' }, issues: [13] });
  const branches = ['feat/12-bills', 'feat/13-due'];
  assert.throws(() => finish(p.dir, p.data, { branches, exec: ghFake(), runCheck: checker() }), /conflict/);
  const d = developTree(p);
  writeFileSync(join(d, 'shared.txt'), 'both\n');
  run('git', ['add', 'shared.txt'], { cwd: d });
  run('git', ['commit', '-q', '--no-edit'], { cwd: d });
  const done = finish(p.dir, p.data, { branches, exec: ghFake(), runCheck: checker() });
  assert.deepEqual(done.merged, []);
  assert.deepEqual(done.skipped, branches);
  assert.equal(done.pushed, true);
  assert.equal(run('git', ['rev-list', '--count', '--merges', 'refs/heads/develop'], { cwd: p.bare }), '2', 'each piece merged once');
});

test('a failed check pushes nothing and labels nothing', () => {
  const p = project();
  handed(p, 'feat/12-bills');
  const before = originHas(p, 'refs/heads/develop');
  const exec = ghFake();
  assert.throws(() => finish(p.dir, p.data, { branches: ['feat/12-bills'], exec, runCheck: checker(false) }), /check failed/);
  assert.equal(originHas(p, 'refs/heads/develop'), before);
  assert.deepEqual(exec.calls, []);
});

test('a piece built on another merges after it, whatever the order given', () => {
  const p = project();
  handed(p, 'feat/9-money', { issues: [9] });
  const w = piece(p, 'feat/12-bills', { base: 'feat/9-money', issues: [12] });
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  setState(p.data, 'o/n', 'feat/12-bills', 'handed-over');
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills', 'feat/9-money'], exec: ghFake(), runCheck: checker() });
  assert.deepEqual(done.merged, ['feat/9-money', 'feat/12-bills']);
});

test('--no-sweep leaves the worktrees and branches', () => {
  const p = project();
  const a = handed(p, 'feat/12-bills');
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills'], sweep: false, exec: ghFake(), runCheck: checker() });
  assert.equal(done.pushed, true);
  assert.equal(existsSync(a.tree), true);
  assert.ok(originHas(p, 'refs/heads/feat/12-bills'));
});

test('with --as its push of develop goes through the push guard\'s hook as the release role holder', () => {
  const p = project();
  moveOver(p);
  handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.equal(done.pushed, true);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
});

test('in a moved project it refuses before anything moves: no --as, an --as not holding the release role, or no holder', () => {
  const p = project();
  moveOver(p);
  handed(p, 'feat/12-bills', { issues: [12] });
  const before = originHas(p, 'refs/heads/develop');
  const go = (as) => finish(p.dir, p.data, { branches: ['feat/12-bills'], as, exec: ghFake(), runCheck: checker() });
  assert.throws(() => go(undefined), /run this with --as <id>/);
  assert.throws(() => go('architect-1'), /architect-1 does not hold the release role.*"Portal Integrator · v0\.2\.0" does/);
  dropRole(p.data, 'o/n');
  assert.throws(() => go('integrator-1'), /no session holds the release role/);
  assert.equal(originHas(p, 'refs/heads/develop'), before, 'nothing moved on origin');
  assert.equal(existsSync(developTree(p)), false, 'no checkout was made');
});

test('a project that has not moved takes --as only to set DEVKIT_ROLE', () => {
  const p = project();
  handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills'], as: 'anyone', exec: ghFake(), runCheck: checker() });
  assert.equal(done.pushed, true);
});

// A project whose roles are split: the Integrator's checkout and the live folder

const INTEGRATE = ['.claude', 'worktrees', 'integrate'];
const LIVE = '.claude/worktrees/develop';

/** A split project whose live folder, named by a relative path, is a checkout of develop; the Integrator's checkout made. */
function splitProject({ liveFolder = { path: LIVE }, liveBranch = 'develop' } = {}) {
  const p = project({ extra: liveFolder ? { liveFolder } : {} });
  moveOver(p);
  p.root = realpathSync.native(p.dir);
  if (liveBranch) {
    const live = join(p.root, ...LIVE.split('/'));
    if (liveBranch === 'develop') p.git('worktree', 'add', '-q', live, 'develop');
    else p.git('worktree', 'add', '-q', '-b', liveBranch, live, 'origin/develop');
    p.live = live;
  }
  p.integrate = develop(p.dir, AS(p), run).worktree;
  return p;
}
const head = (dir) => run('git', ['rev-parse', 'HEAD'], { cwd: dir });
/** The release role's holder, as moveOver records it. */
const AS = (p) => ({ as: 'integrator-1', dataDir: p.data });

test('split: run in the Integrator\'s checkout, it pushes develop from there and fast-forwards the live folder', () => {
  const p = splitProject();
  assert.equal(realpathSync.native(p.integrate), join(p.root, ...INTEGRATE));
  handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(p.integrate, p.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.equal(done.pushed, true);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
  assert.equal(originHas(p, 'refs/heads/develop'), head(p.integrate), 'develop on origin is the Integrator\'s HEAD');
  assert.throws(() => run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: p.integrate }), 'the Integrator\'s checkout holds no branch');
  assert.deepEqual(done.live, { folder: p.live, moved: true, why: null });
  assert.equal(head(p.live), originHas(p, 'refs/heads/develop'));
  assert.ok(existsSync(join(p.live, 'feat-12-bills.txt')));
});

for (const [name, spoil, why] of [
  ['uncommitted changes', (p) => writeFileSync(join(p.live, 'finished.txt'), 'changed by hand\n'), /uncommitted changes/],
  ['a commit of its own', (p) => {
    writeFileSync(join(p.live, 'local.txt'), 'local\n');
    run('git', ['add', 'local.txt'], { cwd: p.live });
    run('git', ['commit', '-q', '-m', 'Local'], { cwd: p.live });
  }, /cannot fast-forward/],
  ['no branch', (p) => run('git', ['checkout', '-q', '--detach'], { cwd: p.live }), /on no branch/],
]) {
  test(`split: a live folder with ${name} is left as it is, saying why, and the rest still happens`, () => {
    const p = splitProject();
    spoil(p);
    const before = head(p.live);
    handed(p, 'feat/12-bills', { issues: [12] });
    const done = finish(p.integrate, p.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
    assert.equal(done.pushed, true);
    assert.ok(onDevelop(p, 'feat-12-bills.txt'));
    assert.equal(done.live.moved, false);
    assert.match(done.live.why, why);
    assert.equal(head(p.live), before);
    assert.deepEqual(readWork(p.data, 'o/n'), [], 'swept');
  });
}

test('split: a live folder on another branch, missing, or of another project is left, saying why', () => {
  const other = splitProject({ liveBranch: 'other' });
  handed(other, 'feat/12-bills', { issues: [12] });
  let done = finish(other.integrate, other.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.match(done.live.why, /on other, not develop/);

  const missing = splitProject({ liveFolder: { path: 'no/such/folder' }, liveBranch: null });
  handed(missing, 'feat/12-bills', { issues: [12] });
  done = finish(missing.integrate, missing.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.deepEqual(done.live, { folder: join(missing.root, 'no', 'such', 'folder'), moved: false, why: 'it is not there' });

  const stranger = project({ develop: false });
  const elsewhere = splitProject({ liveFolder: { path: stranger.dir }, liveBranch: null });
  handed(elsewhere, 'feat/12-bills', { issues: [12] });
  done = finish(elsewhere.integrate, elsewhere.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.match(done.live.why, /not a checkout of this project/);
});

test('a project naming no live folder has no live result', () => {
  const p = splitProject({ liveFolder: null, liveBranch: null });
  handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(p.integrate, p.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.equal(done.live, null);
  const old = project();
  handed(old, 'feat/12-bills', { issues: [12] });
  assert.equal(finish(old.dir, old.data, { branches: ['feat/12-bills'], exec: ghFake(), runCheck: checker() }).live, null);
});
