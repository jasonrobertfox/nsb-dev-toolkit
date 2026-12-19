import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, planCleanup } from '../plugins/devkit/scripts/cleanup.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import {
  REPO, SCRIPT, branchExists, commitIn, find, mergedWorktree, onOrigin, project, putOnBoard, recording, worktree, write, wtPath,
} from './cleanup-helpers.mjs';

test('a merged branch whose worktree is kept for an open session is neither listed nor deleted on origin', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/33-in-use');
  repo.git('push', '-q', 'origin', 'feat/33-in-use');

  const plan = planCleanup(repo.dir, { keep: [path], dataDir: repo.data }, recording());
  assert.ok(!plan.remote.includes('feat/33-in-use'));
  // Even a plan that lists it deletes nothing while the folder is kept.
  const done = cleanup(repo.dir, { ...plan, remote: ['feat/33-in-use'] }, { remote: true, keep: [path], dataDir: repo.data }, recording());
  assert.match(done.failed[0].error, /kept here: an open session is using it/);
  assert.ok(onOrigin(repo, 'feat/33-in-use'));

  const out = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data, '--keep', path, '--apply', '--remote'], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.ok(onOrigin(repo, 'feat/33-in-use'));
  assert.ok(existsSync(path));
});

test('a failed fetch is a problem, and the plan goes on from local refs', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/19-offline');
  repo.git('remote', 'set-url', 'origin', join(repo.data, 'no such origin'));
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.equal(plan.problems.length, 1);
  assert.match(plan.problems[0], /fetch/);
  assert.ok(find(plan.remove, 'feat/19-offline'));
});

test('--remote deletes only the merged remote branches listed, and never without it', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/20-pushed');
  repo.git('push', '-q', 'origin', 'feat/20-pushed');
  const open = worktree(repo, 'feat/21-open');
  commitIn(open, 'open.txt', 'Open work');
  repo.git('push', '-q', 'origin', 'feat/21-open');
  repo.git('fetch', '-q', 'origin');

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.deepEqual(plan.remote, ['feat/20-pushed']);
  const local = wtPath(repo, 'feat/20-pushed');

  // Remote alone: only origin changes, nothing here.
  const remoteOnly = cleanup(repo.dir, plan, { remote: true, dataDir: repo.data }, recording());
  assert.deepEqual(remoteOnly.failed, []);
  assert.deepEqual(remoteOnly.removed, ['origin/feat/20-pushed']);
  assert.equal(onOrigin(repo, 'feat/20-pushed'), false);
  assert.ok(existsSync(local) && branchExists(repo, 'feat/20-pushed'), 'the remote sweep removed something here');
  assert.ok(onOrigin(repo, 'feat/21-open'));
  assert.ok(onOrigin(repo, 'main') && onOrigin(repo, 'production'));
});

test('the remote sweep offers only work branches by their standard names, never deploy branches', () => {
  // `release` and `release/…` cannot both exist in one repo, so two repos.
  for (const [work, others] of [
    [['feat/40-a', 'fix/41-b', 'chore/42-c', 'claude/quiet-otter'], ['release', 'staging', 'develop', 'gh-pages', 'feature-x', 'hotfix/43-d']],
    [['release/v0.2.0'], ['release/next', 'release/v0.2']],
  ]) {
    const repo = project();
    for (const name of [...work, ...others]) repo.git('push', '-q', 'origin', `main:refs/heads/${name}`);
    repo.git('fetch', '-q', 'origin');
    const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
    assert.deepEqual([...plan.remote].sort(), [...work].sort());
  }
});

test('the local sweep never touches origin, and --apply --remote on the command line removes nothing here', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/30-both');
  repo.git('push', '-q', 'origin', 'feat/30-both');

  const out = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data, '--apply', '--remote'], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(onOrigin(repo, 'feat/30-both'), false);
  assert.ok(existsSync(path) && branchExists(repo, 'feat/30-both'), '--apply --remote removed something here');

  repo.git('push', '-q', 'origin', 'feat/30-both');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
  assert.ok(onOrigin(repo, 'feat/30-both'), 'the local sweep deleted on origin');
});

test('a planned remote branch that gains a commit not on main is not deleted', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/22-moved');
  repo.git('push', '-q', 'origin', 'feat/22-moved');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.deepEqual(plan.remote, ['feat/22-moved']);
  commitIn(path, 'late.txt', 'Pushed after the plan');
  run('git', ['push', '-q', 'origin', 'feat/22-moved'], { cwd: path });
  const done = cleanup(repo.dir, plan, { remote: true, dataDir: repo.data }, recording());
  assert.equal(done.failed.length, 1);
  assert.ok(onOrigin(repo, 'feat/22-moved'));
});

/** A project naming develop, with develop pushed and checked out in .claude/worktrees/develop, as a live folder may be. */
function projectWithDevelop() {
  const repo = project();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    project: 'demo', repo: REPO, commands: { check: 'npm test' },
    branches: { main: 'main', develop: 'develop', production: 'production' },
  }));
  repo.git('commit', '-q', '-am', 'Develop named');
  repo.git('push', '-q', 'origin', 'main');
  repo.developTree = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', '-b', 'develop', repo.developTree, 'main');
  repo.git('push', '-q', 'origin', 'develop');
  repo.git('fetch', '-q', 'origin');
  return repo;
}

/** A piece merged into develop in its checkout, and develop pushed: on develop, not on main. */
function landOnDevelop(repo, branch) {
  const path = worktree(repo, branch);
  commitIn(path, `${branch.replace(/\//g, '-')}.txt`, `Work on ${branch}`);
  repo.git('push', '-q', 'origin', branch);
  run('git', ['merge', '-q', '--ff-only', branch], { cwd: repo.developTree });
  run('git', ['push', '-q', 'origin', 'develop'], { cwd: repo.developTree });
  repo.git('fetch', '-q', 'origin');
  return path;
}

test('a piece on develop counts as finished: swept here and on origin before main has it, and develop and its checkout stay', () => {
  const repo = projectWithDevelop();
  const path = landOnDevelop(repo, 'feat/30-landed');
  const open = worktree(repo, 'feat/31-open');
  commitIn(open, 'open.txt', 'Open work');
  putOnBoard(repo, [{ branch: 'feat/30-landed', state: 'handed-over' }]);

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/30-landed'), JSON.stringify(plan, null, 2));
  assert.match(find(plan.remove, 'feat/30-landed').why, /all its commits are on develop/);
  assert.match(find(plan.kept, 'feat/31-open').why, /^1 commit not on develop/);
  for (const list of [plan.remove, plan.kept]) assert.equal(find(list, 'develop'), undefined, 'develop is listed');
  assert.ok(![...plan.remove, ...plan.kept].some((e) => e.worktree && realpathSync.native(e.worktree).toLowerCase() === realpathSync.native(repo.developTree).toLowerCase()),
    'the develop checkout is listed');
  assert.deepEqual(plan.remote, ['feat/30-landed']);

  const here = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(here.failed, []);
  assert.equal(existsSync(path), false);
  const there = cleanup(repo.dir, plan, { remote: true, dataDir: repo.data }, recording());
  assert.deepEqual(there.failed, []);
  assert.equal(onOrigin(repo, 'feat/30-landed'), false);
  assert.ok(existsSync(repo.developTree) && branchExists(repo, 'develop') && onOrigin(repo, 'develop'), 'develop or its checkout went');
});

test('the develop checkout is never removed, even detached', () => {
  const repo = projectWithDevelop();
  run('git', ['checkout', '-q', '--detach'], { cwd: repo.developTree });
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(![...plan.remove, ...plan.kept].some((e) => e.worktree && realpathSync.native(e.worktree).toLowerCase() === realpathSync.native(repo.developTree).toLowerCase()),
    JSON.stringify(plan, null, 2));
});

test('the release checkout, detached at develop, is never removed', () => {
  const repo = projectWithDevelop();
  const release = join(repo.dir, '.claude', 'worktrees', 'release');
  repo.git('worktree', 'add', '-q', '--detach', release, 'origin/develop');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(![...plan.remove, ...plan.kept].some((e) => e.worktree && realpathSync.native(e.worktree).toLowerCase() === realpathSync.native(release).toLowerCase()),
    JSON.stringify(plan, null, 2));
});

test('a project refreshed onto develop, its main naming none: develop is kept, and a piece on origin/develop is swept', () => {
  const repo = project();
  repo.developTree = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', '-b', 'develop', repo.developTree, 'main');
  write(repo.developTree, '.claude/dev-toolkit.json', JSON.stringify({
    project: 'demo', repo: REPO, commands: { check: 'npm test' },
    branches: { main: 'main', develop: 'develop', production: 'production' },
  }));
  run('git', ['commit', '-q', '-am', 'The refresh, on develop'], { cwd: repo.developTree });
  const path = wtPath(repo, 'feat/40-landed');
  repo.git('worktree', 'add', '-q', '-b', 'feat/40-landed', path, 'develop');
  commitIn(path, 'landed.txt', 'Work on feat/40-landed');
  run('git', ['merge', '-q', '--ff-only', 'feat/40-landed'], { cwd: repo.developTree });
  run('git', ['push', '-q', 'origin', 'develop'], { cwd: repo.developTree });
  repo.git('fetch', '-q', 'origin');
  putOnBoard(repo, [{ branch: 'feat/40-landed', state: 'handed-over' }]);
  assert.equal(JSON.parse(readFileSync(join(repo.dir, '.claude/dev-toolkit.json'), 'utf8')).branches.develop, undefined, 'the main checkout names no develop');

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/40-landed'), JSON.stringify(plan, null, 2));
  assert.match(find(plan.remove, 'feat/40-landed').why, /all its commits are on develop/);
  for (const list of [plan.remove, plan.kept]) assert.equal(find(list, 'develop'), undefined, 'develop is listed');
});

test('the sweep reads the settings after its own fetch', () => {
  const repo = project();
  const developTree = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', '-b', 'develop', developTree, 'main');
  write(developTree, '.claude/dev-toolkit.json', JSON.stringify({
    project: 'demo', repo: REPO, commands: { check: 'npm test' },
    branches: { main: 'main', develop: 'develop', production: 'production' },
  }));
  run('git', ['commit', '-q', '-am', 'The refresh, on develop'], { cwd: developTree });
  const path = wtPath(repo, 'feat/41-fetched');
  repo.git('worktree', 'add', '-q', '-b', 'feat/41-fetched', path, 'develop');
  commitIn(path, 'fetched.txt', 'Work on feat/41-fetched');
  run('git', ['merge', '-q', '--ff-only', 'feat/41-fetched'], { cwd: developTree });
  run('git', ['push', '-q', 'origin', 'develop'], { cwd: developTree });
  repo.git('update-ref', '-d', 'refs/remotes/origin/develop');
  putOnBoard(repo, [{ branch: 'feat/41-fetched', state: 'handed-over' }]);

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/41-fetched'), JSON.stringify(plan, null, 2));
  assert.match(find(plan.remove, 'feat/41-fetched').why, /all its commits are on develop/);
});

test('--branch with --remote deletes only that branch on origin', () => {
  const repo = project();
  mergedWorktree(repo, 'feat/37-a');
  mergedWorktree(repo, 'feat/38-b');
  repo.git('push', '-q', 'origin', 'feat/37-a', 'feat/38-b');
  repo.git('fetch', '-q', 'origin');
  const plan = planCleanup(repo.dir, { dataDir: repo.data, branch: 'feat/37-a' }, recording());
  assert.deepEqual(plan.remote, ['feat/37-a']);
  const done = cleanup(repo.dir, plan, { remote: true, dataDir: repo.data, branch: 'feat/37-a' }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(onOrigin(repo, 'feat/37-a'), false);
  assert.ok(onOrigin(repo, 'feat/38-b'));
});
