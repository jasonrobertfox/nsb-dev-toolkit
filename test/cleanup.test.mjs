import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, planCleanup } from '../plugins/devkit/scripts/cleanup.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { readPorts, takePort } from '../plugins/devkit/scripts/lib/ports.mjs';
import { readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import {
  REPO, SCRIPT, branchExists, commitIn, find, mergedWorktree, onOrigin, project, putOnBoard, recording, worktree,
} from './cleanup-helpers.mjs';

test('a merged branch with a clean worktree is planned, and with apply its worktree, branch and board entry are gone', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/1-menu');
  putOnBoard(repo, [{ branch: 'feat/1-menu', state: 'handed-over' }]);

  const plan = planCleanup(repo.dir, { keep: [], dataDir: repo.data }, recording());
  assert.deepEqual(plan.problems, []);
  const entry = find(plan.remove, 'feat/1-menu');
  assert.ok(entry, JSON.stringify(plan, null, 2));
  assert.equal(realpathSync.native(entry.worktree), realpathSync.native(path));

  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.ok(done.removed.some((r) => r.includes('feat/1-menu')));
  assert.equal(existsSync(path), false);
  assert.equal(branchExists(repo, 'feat/1-menu'), false);
  assert.deepEqual(readWork(repo.data, REPO), []);
  assert.equal(repo.git('worktree', 'list', '--porcelain').includes('feat/1-menu'), false);
});

test('a branch with commits not on main is kept, with how many and when', () => {
  const repo = project();
  const path = worktree(repo, 'feat/2-unmerged');
  commitIn(path, 'a.txt', 'One');
  commitIn(path, 'b.txt', 'Two');
  repo.git('branch', 'feat/3-plain', 'feat/2-unmerged');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.match(find(plan.kept, 'feat/2-unmerged').why, /^2 commits not on main, last one \d{4}-\d{2}-\d{2}$/);
  assert.equal(find(plan.kept, 'feat/3-plain').worktree, null);
  assert.equal(find(plan.remove, 'feat/2-unmerged'), undefined);
});

test('a worktree an open session uses is kept, the folder given with the other slash and case', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/8-open');
  const other = path.replace(/\\/g, '/');
  const given = process.platform === 'win32' ? other.toUpperCase() : other;
  const plan = planCleanup(repo.dir, { keep: [given], dataDir: repo.data }, recording());
  assert.equal(find(plan.kept, 'feat/8-open').why, 'an open session is using it');
});

test('a locked worktree is kept', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/9-locked');
  repo.git('worktree', 'lock', path);
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.match(find(plan.kept, 'feat/9-locked').why, /locked/);
});

test('a branch just made, with no commits, is kept while the board has it as building', () => {
  const repo = project();
  worktree(repo, 'feat/10-new');
  worktree(repo, 'feat/11-forgotten');
  putOnBoard(repo, [{ branch: 'feat/10-new', state: 'building' }]);
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.equal(find(plan.kept, 'feat/10-new').why, 'on the board as building');
  assert.ok(find(plan.remove, 'feat/11-forgotten'));
});

test('the main checkout, main, production and the worktree the command runs in are never listed', () => {
  const repo = project();
  const here = mergedWorktree(repo, 'feat/12-here');
  mergedWorktree(repo, 'feat/13-other');
  for (const from of [repo.dir, here]) {
    const plan = planCleanup(from, { dataDir: repo.data }, recording());
    const listed = [...plan.remove, ...plan.kept];
    for (const name of ['main', 'production']) assert.equal(find(listed, name), undefined, `${name} is listed`);
    const main = realpathSync.native(repo.dir).toLowerCase();
    assert.ok(!listed.some((e) => e.worktree && realpathSync.native(e.worktree).toLowerCase() === main), 'the main checkout is listed');
    assert.ok(listed.every((e) => e.branch !== null), 'an entry with no branch is listed');
    assert.ok(!plan.remote.includes('main') && !plan.remote.includes('production'));
    if (from === here) assert.equal(find(listed, 'feat/12-here'), undefined, 'the worktree it runs in is listed');
    assert.ok(find(plan.remove, 'feat/13-other'));
  }
});

test('the dry run changes nothing, and --remote without --apply changes nothing', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/14-dry');
  repo.git('push', '-q', 'origin', 'feat/14-dry');
  for (const extra of [[], ['--remote']]) {
    const out = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data, ...extra], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /feat\/14-dry/);
    assert.match(out.stdout, /--apply/);
  }
  assert.ok(existsSync(path));
  assert.ok(branchExists(repo, 'feat/14-dry'));
  assert.ok(onOrigin(repo, 'feat/14-dry'));
});

test('the command line refuses wrong arguments', () => {
  const out = spawnSync(process.execPath, [SCRIPT, '--nonsense'], { encoding: 'utf8' });
  assert.notEqual(out.status, 0);
  const noData = spawnSync(process.execPath, [SCRIPT, '--cwd', '.'], { encoding: 'utf8' });
  assert.notEqual(noData.status, 0);
});

test('a detached worktree is planned with no branch, and removed only when its HEAD is on main', () => {
  const repo = project();
  const onMain = join(repo.dir, '.claude', 'worktrees', 'detached-on-main');
  repo.git('worktree', 'add', '-q', '--detach', onMain, 'main');
  const ahead = join(repo.dir, '.claude', 'worktrees', 'detached-ahead');
  repo.git('worktree', 'add', '-q', '--detach', ahead, 'main');
  commitIn(ahead, 'ahead.txt', 'Not on main');

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  const byTree = (list, path) => list.find((e) => e.worktree && realpathSync.native(e.worktree) === realpathSync.native(path));
  assert.equal(byTree(plan.remove, onMain)?.branch, null);
  assert.match(byTree(plan.kept, ahead).why, /^1 commit not on main/);
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(onMain), false);
  assert.ok(existsSync(join(ahead, 'ahead.txt')));
});

test('a repository with no origin is swept against its local main, with the fetch named as a problem', () => {
  const repo = project({ origin: false });
  const path = mergedWorktree(repo, 'feat/28-local');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.match(plan.problems[0], /fetch/);
  assert.deepEqual(plan.remote, []);
  assert.ok(find(plan.remove, 'feat/28-local'));
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
});

test('a worktree folder gone from disk is no error: the branch goes and git forgets the worktree', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/18-gone');
  rmSync(path, { recursive: true, force: true });
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/18-gone'), JSON.stringify(plan, null, 2));
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(branchExists(repo, 'feat/18-gone'), false);
  assert.equal(repo.git('worktree', 'list', '--porcelain').includes('feat-18-gone'), false);
});

test('nothing to remove says no work here is finished', () => {
  const repo = project();
  const r = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Nothing to remove: no worktree or branch here has all its work finished\./);
  assert.doesNotMatch(r.stdout, /landed/);
});

test('no command the sweep ran forces anything', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/42-safe');
  repo.git('push', '-q', 'origin', 'feat/42-safe');
  const exec = recording();
  const opts = { dataDir: repo.data };
  const plan = planCleanup(repo.dir, opts, exec);
  assert.deepEqual(cleanup(repo.dir, plan, opts, exec).failed, []);
  assert.deepEqual(cleanup(repo.dir, plan, { ...opts, remote: true }, exec).failed, []);

  assert.ok(exec.calls.some((c) => c.startsWith('git ') && c.includes(' worktree remove ')));
  assert.ok(exec.calls.some((c) => c.startsWith('git ') && c.includes(' branch -d ')));
  assert.ok(exec.calls.some((c) => c.startsWith('git ') && c.includes(' push origin --delete ')));
});

test('--branch sweeps that piece only', () => {
  const repo = project();
  const a = mergedWorktree(repo, 'feat/33-a');
  const b = mergedWorktree(repo, 'feat/34-b');
  const plan = planCleanup(repo.dir, { dataDir: repo.data, branch: 'feat/33-a' }, recording());
  assert.deepEqual(plan.remove.map((e) => e.branch), ['feat/33-a']);
  assert.deepEqual(plan.kept, []);
  const done = cleanup(repo.dir, plan, { dataDir: repo.data, branch: 'feat/33-a' }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(a), false);
  assert.ok(existsSync(b) && branchExists(repo, 'feat/34-b'));
});

test('--branch on a piece still building keeps it and touches nothing else', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/35-a');
  mergedWorktree(repo, 'feat/36-b');
  putOnBoard(repo, [{ branch: 'feat/35-a', state: 'building' }]);
  const plan = planCleanup(repo.dir, { dataDir: repo.data, branch: 'feat/35-a' }, recording());
  assert.deepEqual(plan.remove, []);
  assert.match(find(plan.kept, 'feat/35-a').why, /building/);
  assert.equal(plan.kept.length, 1);
});

test('the command line takes --branch', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/39-a');
  mergedWorktree(repo, 'feat/40-b');
  const r = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data, '--branch', 'feat/39-a'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /feat\/39-a/);
  assert.doesNotMatch(r.stdout, /feat\/40-b/);
});

test("a swept worktree's port comes back", async () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/41-served');
  await takePort(repo.data, path, { isFree: async () => true });
  assert.equal(readPorts(repo.data).length, 1);
  const done = cleanup(repo.dir, planCleanup(repo.dir, { dataDir: repo.data }, recording()), { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
  assert.deepEqual(readPorts(repo.data), []);
});
