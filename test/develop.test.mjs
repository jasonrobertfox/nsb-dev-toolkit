import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { develop } from '../plugins/devkit/scripts/develop.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { moveOver, project as managedProject, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'develop.mjs');

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

/** Every command run, so a test can see none of them pushed. */
function recording() {
  const calls = [];
  const exec = (cmd, args, opts) => {
    calls.push(`${cmd} ${args.join(' ')}`);
    return run(cmd, args, opts);
  };
  exec.calls = calls;
  return exec;
}

/** A managed project naming `develop`, with a bare origin holding main; with `split`, a project whose roles are split. */
function project({ developName = 'develop', split = false } = {}) {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: 'nsb/demo', level: 'managed', commands: { check: 'npm test' },
    branches: { main: 'main', develop: developName, production: null },
    ...(split ? { roles: 'split' } : {}),
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  const origin = mkdtempSync(join(tmpdir(), 'devkit origin '));
  madeDirs.push(origin);
  run('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: origin });
  repo.git('remote', 'add', 'origin', origin);
  repo.git('push', '-q', 'origin', 'main');
  repo.git('fetch', '-q', 'origin');
  repo.origin = origin;
  return repo;
}

const same = (a, b) => realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();
const sha = (repo, ref) => repo.git('rev-parse', ref);
const onOrigin = (repo, branch) => run('git', ['branch', '--list', branch], { cwd: repo.origin }) !== '';
const noPush = (exec) => assert.ok(!exec.calls.some((c) => / push\b/.test(c)), exec.calls.join('\n'));

test('makes develop from origin main and its checkout in .claude/worktrees/develop, and pushes nothing', () => {
  const repo = project();
  const exec = recording();
  const done = develop(repo.dir, {}, exec);
  assert.deepEqual(done.problems, []);
  assert.equal(done.branch, 'develop');
  assert.equal(done.made, true);
  assert.equal(done.onOrigin, false);
  assert.ok(same(done.worktree, join(repo.dir, '.claude', 'worktrees', 'develop')));
  assert.equal(sha(repo, 'refs/heads/develop'), sha(repo, 'origin/main'));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: done.worktree }), 'develop');
  assert.equal(onOrigin(repo, 'develop'), false);
  noPush(exec);
  assert.equal(repo.git('status', '--porcelain'), '', 'the checkout shows in the main checkout\'s status');
});

test('the name is the settings\' develop', () => {
  const repo = project({ developName: 'next' });
  const done = develop(repo.dir, {}, recording());
  assert.equal(done.branch, 'next');
  assert.ok(existsSync(join(repo.dir, '.claude', 'worktrees', 'develop')));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: done.worktree }), 'next');
});

test('makes develop from a given candidate, such as a local main ahead of origin', () => {
  const repo = project();
  write(repo.dir, 'shipped-later.txt', 'merged, not shipped\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Merged work not yet shipped');
  const done = develop(repo.dir, { from: 'main' }, recording());
  assert.equal(sha(repo, 'refs/heads/develop'), sha(repo, 'main'));
  assert.notEqual(sha(repo, 'refs/heads/develop'), sha(repo, 'origin/main'));
  assert.equal(done.made, true);
});

test('takes origin\'s develop when there is one, tracking it', () => {
  const repo = project();
  repo.git('push', '-q', 'origin', 'main:develop');
  repo.git('fetch', '-q', 'origin');
  const exec = recording();
  const done = develop(repo.dir, {}, exec);
  assert.equal(done.onOrigin, true);
  assert.equal(sha(repo, 'refs/heads/develop'), sha(repo, 'origin/develop'));
  assert.equal(repo.git('rev-parse', '--abbrev-ref', 'develop@{upstream}'), 'origin/develop');
  noPush(exec);
});

test('run again, it changes nothing and says where the checkout is', () => {
  const repo = project();
  const first = develop(repo.dir, {}, recording());
  const before = sha(repo, 'refs/heads/develop');
  const again = develop(repo.dir, {}, recording());
  assert.equal(again.made, false);
  assert.deepEqual(again.problems, []);
  assert.ok(same(again.worktree, first.worktree));
  assert.equal(sha(repo, 'refs/heads/develop'), before);
});

test('run from inside a worktree, it still puts the checkout under the main checkout', () => {
  const repo = project();
  const work = join(repo.dir, '.claude', 'worktrees', 'feat-1-x');
  repo.git('worktree', 'add', '-q', '-b', 'feat/1-x', work, 'main');
  const done = develop(work, {}, recording());
  assert.ok(same(done.worktree, join(repo.dir, '.claude', 'worktrees', 'develop')));
});

test('a develop already checked out somewhere is used where it is', () => {
  const repo = project();
  const elsewhere = join(repo.dir, '.claude', 'worktrees', 'rm');
  repo.git('worktree', 'add', '-q', '-b', 'develop', elsewhere, 'main');
  const done = develop(repo.dir, {}, recording());
  assert.equal(done.made, false);
  assert.ok(same(done.worktree, elsewhere));
});

test('--from is refused when origin already has develop', () => {
  const repo = project();
  repo.git('push', '-q', 'origin', 'main:develop');
  repo.git('fetch', '-q', 'origin');
  assert.throws(() => develop(repo.dir, { from: 'main' }, recording()), /origin already has develop/);
  assert.throws(() => repo.git('rev-parse', '--verify', '--quiet', 'refs/heads/develop'));
});

test('--from is refused when a local develop is somewhere else', () => {
  const repo = project();
  repo.git('branch', 'develop', 'main');
  write(repo.dir, 'later.txt', 'later\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Later');
  assert.throws(() => develop(repo.dir, { from: 'main' }, recording()), /a local develop already exists/);
});

test('a from that is not a commit is refused, making nothing', () => {
  const repo = project();
  assert.throws(() => develop(repo.dir, { from: 'no-such-ref' }, recording()), /no-such-ref/);
  assert.throws(() => repo.git('rev-parse', '--verify', '--quiet', 'refs/heads/develop'));
});

test('a folder in the way is refused, making nothing', () => {
  const repo = project();
  write(repo.dir, '.claude/worktrees/develop/stray.txt', 'not a worktree\n');
  assert.throws(() => develop(repo.dir, {}, recording()), /already a folder/);
  assert.throws(() => repo.git('rev-parse', '--verify', '--quiet', 'refs/heads/develop'));
  assert.equal(readFileSync(join(repo.dir, '.claude/worktrees/develop/stray.txt'), 'utf8'), 'not a worktree\n');
});

test('a project whose settings name no develop yet gets the branch called develop', () => {
  const repo = project();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: 'nsb/demo', level: 'managed', commands: { check: 'npm test' },
    branches: { main: 'main', production: null },
  }));
  const done = develop(repo.dir, {}, recording());
  assert.equal(done.branch, 'develop');
});

test('the command line says where the checkout is and that develop is not pushed', () => {
  const repo = project();
  const out = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /develop/);
  assert.match(out.stdout, /\.claude[\\/]worktrees[\\/]develop/);
  assert.match(out.stdout, /not on origin/);
  const json = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--json'], { encoding: 'utf8' });
  assert.equal(json.status, 0, json.stderr);
  assert.equal(JSON.parse(json.stdout).made, false);
  const bad = spawnSync(process.execPath, [SCRIPT, '--nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Usage/);
});

test('in a moved project only the release role holder, named with --as, makes the checkout', () => {
  const p = managedProject();
  moveOver(p);
  const tree = join(p.dir, '.claude', 'worktrees', 'develop');
  assert.throws(() => develop(p.dir, { dataDir: p.data }), /run this with --as <id>/);
  assert.throws(() => develop(p.dir, { as: 'architect-1', dataDir: p.data }), /architect-1 does not hold the release role/);
  assert.equal(existsSync(tree), false, 'nothing made');
  assert.equal(develop(p.dir, { as: 'integrator-1', dataDir: p.data }).made, true);
});

test('the command line takes --as', () => {
  const p = managedProject();
  moveOver(p);
  const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'develop.mjs');
  const refused = spawnSync(process.execPath, [script, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8', windowsHide: true });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--as/);
  const made = spawnSync(process.execPath, [script, '--cwd', p.dir, '--data', p.data, '--as', 'integrator-1'], { encoding: 'utf8', windowsHide: true });
  assert.equal(made.status, 0, made.stderr);
});

// A project whose roles are split: the Integrator's own checkout

const INTEGRATE = ['.claude', 'worktrees', 'integrate'];
/** The release role's holder, as moveOver records it. */
const AS = (p) => ({ as: 'integrator-1', dataDir: p.data });
/** Whether a folder's checkout is on no branch. */
const detached = (dir) => {
  try {
    run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: dir });
    return false;
  } catch {
    return true;
  }
};

/** A moved project with develop on origin, ahead of main, and the release role taken. */
function splitWithDevelop() {
  const p = managedProject();
  moveOver(p);
  p.origin = p.bare;
  return p;
}

test('split: makes the Integrator\'s checkout in .claude/worktrees/integrate, detached at origin/develop, and pushes nothing', () => {
  const repo = splitWithDevelop();
  const exec = recording();
  const done = develop(repo.dir, AS(repo), exec);
  assert.deepEqual(done.problems, []);
  assert.equal(done.integrate, true);
  assert.equal(done.made, true);
  assert.ok(same(done.worktree, join(repo.dir, ...INTEGRATE)));
  assert.ok(detached(done.worktree), 'the checkout holds no branch');
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), sha(repo, 'origin/develop'));
  assert.equal(done.oldDevelop, null);
  noPush(exec);
  assert.equal(repo.git('status', '--porcelain'), '');

  const again = develop(repo.dir, AS(repo), recording());
  assert.equal(again.made, false);
  assert.ok(same(again.worktree, done.worktree));
});

test('split: an old develop checkout keeps develop and its files, and the Integrator\'s is made beside it', () => {
  const repo = splitWithDevelop();
  const old = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', old, 'develop');
  write(old, 'running.txt', 'a live app\n');
  const done = develop(repo.dir, AS(repo), recording());
  assert.ok(same(done.worktree, join(repo.dir, ...INTEGRATE)));
  assert.ok(same(done.oldDevelop, old));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: old }), 'develop');
  assert.equal(readFileSync(join(old, 'running.txt'), 'utf8'), 'a live app\n');
  assert.ok(detached(done.worktree));
});

test('split: with no develop on origin, the checkout is detached at a develop made from origin main', () => {
  const repo = project({ split: true });
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  madeDirs.push(data);
  takeRole(data, 'nsb/demo', { sessionId: 'integrator-1', title: 'DEMO Integrator · v0.2.0' });
  const done = develop(repo.dir, { as: 'integrator-1', dataDir: data }, recording());
  assert.equal(done.onOrigin, false);
  assert.ok(detached(done.worktree));
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), sha(repo, 'origin/main'));
  assert.equal(sha(repo, 'refs/heads/develop'), sha(repo, 'origin/main'));
});

test('split: a folder at integrate that is not a checkout of the repo is refused, making nothing', () => {
  const repo = splitWithDevelop();
  const folder = join(repo.dir, ...INTEGRATE);
  mkdirSync(folder, { recursive: true });
  assert.throws(() => develop(repo.dir, AS(repo), recording()), /already a folder at .*integrate/);
  assert.equal(existsSync(join(folder, '.git')), false);
});

test('split: the command line names the Integrator\'s checkout and the old develop checkout left as it is', () => {
  const repo = splitWithDevelop();
  const old = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', old, 'develop');
  const out = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data, '--as', 'integrator-1'], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^The Integrator's checkout is .*integrate, at develop \(made now\)\.$/m);
  assert.match(out.stdout, /^The old develop checkout .*develop is left as it is\.$/m);
  assert.match(out.stdout, /^origin has develop\.$/m);
});
