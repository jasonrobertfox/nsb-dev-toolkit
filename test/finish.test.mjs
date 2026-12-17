import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { finish } from '../plugins/devkit/scripts/finish.mjs';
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

test('with --as its push of develop runs as the release role holder; without, the push guard\'s hook stops it', () => {
  const p = project();
  moveOver(p);
  handed(p, 'feat/12-bills', { issues: [12] });
  const before = originHas(p, 'refs/heads/develop');
  assert.throws(() => finish(p.dir, p.data, { branches: ['feat/12-bills'], exec: ghFake(), runCheck: checker() }),
    /this push to develop is refused/);
  assert.equal(originHas(p, 'refs/heads/develop'), before, 'nothing moved on origin');
  const done = finish(p.dir, p.data, { branches: ['feat/12-bills'], as: 'integrator-1', exec: ghFake(), runCheck: checker() });
  assert.equal(done.pushed, true);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
});
