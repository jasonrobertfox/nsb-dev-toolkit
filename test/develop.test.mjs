import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_CHECKOUT, develop } from '../plugins/devkit/scripts/develop.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/develop.mjs', import.meta.url));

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

const same = (a, b) => realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();
const detached = (dir) => {
  try {
    run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: dir });
    return false;
  } catch {
    return true;
  }
};

test('makes the release checkout in .claude/worktrees/release, detached at origin/develop, and pushes nothing', () => {
  const p = project();
  const exec = recording();
  assert.deepEqual(RELEASE_CHECKOUT, ['.claude', 'worktrees', 'release']);
  const done = develop(p.dir, exec);
  assert.deepEqual(done.problems, []);
  assert.equal(done.made, true);
  assert.equal(done.branch, 'develop');
  assert.ok(same(done.worktree, join(p.dir, ...RELEASE_CHECKOUT)));
  assert.ok(detached(done.worktree), 'the checkout holds no branch');
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), p.git('rev-parse', 'origin/develop'));
  assert.ok(!exec.calls.some((c) => / push\b/.test(c)), exec.calls.join('\n'));
  assert.equal(p.git('status', '--porcelain'), '', 'kept out of the main checkout\'s status');

  const again = develop(p.dir, recording());
  assert.equal(again.made, false);
  assert.ok(same(again.worktree, done.worktree));
});

test('develop may stay checked out elsewhere, such as the live folder, and is left there', () => {
  const p = project();
  const live = join(p.dir, '.claude', 'worktrees', 'develop');
  p.git('worktree', 'add', '-q', live, 'develop');
  writeFileSync(join(live, 'running.txt'), 'a live app\n');
  const done = develop(p.dir, recording());
  assert.ok(detached(done.worktree));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: live }), 'develop');
  assert.equal(readFileSync(join(live, 'running.txt'), 'utf8'), 'a live app\n');
});

test('run from inside a worktree, it still puts the checkout under the main checkout', () => {
  const p = project();
  const tree = join(p.dir, '.claude', 'worktrees', 'piece');
  p.git('worktree', 'add', '-q', '-b', 'feat/1-x', tree, 'origin/develop');
  assert.ok(same(develop(tree, recording()).worktree, join(p.dir, ...RELEASE_CHECKOUT)));
});

test('a project with no develop, named or on origin, is sent to refresh.mjs --pr, and nothing is made', () => {
  const q = project({ develop: false });
  assert.throws(() => develop(q.dir, recording()), /no develop branch: run refresh\.mjs --pr/);
  const r = project();
  r.git('update-ref', '-d', 'refs/remotes/origin/develop');
  run('git', ['branch', '-D', 'develop'], { cwd: r.bare });
  assert.throws(() => develop(r.dir, recording()), /origin has no develop: run refresh\.mjs --pr/);
  assert.equal(existsSync(join(r.dir, ...RELEASE_CHECKOUT)), false);
});

test('a folder in the way that is not a checkout of the repo is refused, making nothing', () => {
  const p = project();
  const folder = join(p.dir, ...RELEASE_CHECKOUT);
  mkdirSync(folder, { recursive: true });
  assert.throws(() => develop(p.dir, recording()), /already a folder at .*[\\/]release\b.*not the release checkout/);
  assert.equal(existsSync(join(folder, '.git')), false);
});

test('the command line names the checkout, prints JSON, and knows no --as, --data or --from', () => {
  const p = project();
  const out = spawnSync(process.execPath, [SCRIPT, '--cwd', p.dir], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^The release checkout is .*[\\/]release, at origin\/develop \(made now\)\.$/m);
  const json = spawnSync(process.execPath, [SCRIPT, '--cwd', p.dir, '--json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(json.stdout).made, false);
  for (const option of ['--as', '--data', '--from']) {
    const bad = spawnSync(process.execPath, [SCRIPT, '--cwd', p.dir, option, 'x'], { encoding: 'utf8' });
    assert.equal(bad.status, 1, option);
    assert.match(bad.stderr, new RegExp(`"${option}" is not an option`));
  }
});
