import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, planCleanup, walkFs } from '../plugins/devkit/scripts/cleanup.mjs';
import {
  IGNORE, branchExists, commitIn, find, mergedWorktree, project, recording, ship, write,
} from './cleanup-helpers.mjs';
import { tempDir } from './helpers.mjs';

test('a tracked change, a file git does not track and an ignored file each keep a merged worktree; a real node_modules does not', () => {
  const repo = project();
  const changed = mergedWorktree(repo, 'feat/4-changed');
  write(changed, 'feat-4-changed.txt', 'edited\n');
  const untracked = mergedWorktree(repo, 'feat/5-untracked');
  write(untracked, 'notes.txt', 'mine\n');
  const secret = mergedWorktree(repo, 'feat/6-secret');
  write(secret, '.env', 'TOKEN=1\n');
  const deps = mergedWorktree(repo, 'feat/7-deps');
  write(deps, 'node_modules/left-pad/index.js', '//\n');
  write(deps, 'dist/app.js', '//\n');

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.match(find(plan.kept, 'feat/4-changed').why, /not committed/);
  assert.match(find(plan.kept, 'feat/5-untracked').why, /not committed/);
  assert.match(find(plan.kept, 'feat/6-secret').why, /ignores.*\.env/);
  assert.ok(find(plan.remove, 'feat/7-deps'), JSON.stringify(plan, null, 2));
});

test('an ignored file under a folder merely named like a rebuilt one keeps the worktree; a wholly ignored rebuilt folder does not', () => {
  const repo = project({ ignore: `${IGNORE}*.secret\n*.sqlite\n` });
  const tools = mergedWorktree(repo, 'feat/23-tools');
  write(tools, 'tools/build/local.secret', 'mine\n');
  const scripts = mergedWorktree(repo, 'feat/24-scripts');
  write(scripts, 'scripts/.cache/db.sqlite', 'mine\n');
  const built = mergedWorktree(repo, 'feat/25-built');
  write(built, 'dist/deep/app.js', '//\n');
  write(built, 'pkg/node_modules/x/index.js', '//\n');

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.match(find(plan.kept, 'feat/23-tools').why, /tools\/build\/local\.secret/);
  assert.match(find(plan.kept, 'feat/24-scripts').why, /scripts\/\.cache\/db\.sqlite/);
  assert.ok(find(plan.remove, 'feat/25-built'), JSON.stringify(plan, null, 2));
});

const LINK = process.platform === 'win32' ? 'junction' : 'dir';

/** A folder outside the repo holding two files, for links to point at. */
function linkTarget() {
  const target = tempDir('devkit shared deps ');
  write(target, 'left-pad/index.js', 'keep me\n');
  write(target, 'readme.txt', 'keep me too\n');
  return target;
}
const targetIntact = (target) =>
  existsSync(join(target, 'left-pad', 'index.js')) && existsSync(join(target, 'readme.txt'));

/** Plan and apply; the worktree must be planned, removed, and every target left whole. */
function sweepKeepsTargets(repo, branch, path, targets) {
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, branch), JSON.stringify(plan, null, 2));
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
  for (const target of targets) assert.ok(targetIntact(target), `the files in ${target} were deleted`);
}

test('node_modules links at the root and one folder down are removed as links, and what they point at is still there', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/15-linked');
  const target = linkTarget();
  symlinkSync(target, join(path, 'node_modules'), LINK);
  symlinkSync(target, join(path, 'pkg', 'node_modules'), LINK);
  sweepKeepsTargets(repo, 'feat/15-linked', path, [target]);
});

test('a link two folders down, under a node_modules pattern with no trailing slash, leaves its target whole', () => {
  const repo = project({ ignore: 'node_modules\n.claude/worktrees/\n' });
  const path = mergedWorktree(repo, 'feat/26-deep');
  commitIn(path, 'packages/app/index.txt', 'An app');
  ship(repo, 'feat/26-deep');
  const target = linkTarget();
  symlinkSync(target, join(path, 'packages', 'app', 'node_modules'), LINK);
  sweepKeepsTargets(repo, 'feat/26-deep', path, [target]);
});

test('a link inside a real ignored node_modules, and one inside an ignored dist, leave their targets whole', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/27-inside');
  write(path, 'node_modules/.pnpm/real.js', '//\n');
  const deps = linkTarget();
  symlinkSync(deps, join(path, 'node_modules', 'left-pad'), LINK);
  write(path, 'dist/app.js', '//\n');
  const assets = linkTarget();
  symlinkSync(assets, join(path, 'dist', 'assets'), LINK);
  sweepKeepsTargets(repo, 'feat/27-inside', path, [deps, assets]);
});

test('a directory link git tracks is left to git, and its target is untouched', (t) => {
  const repo = project();
  repo.git('config', 'core.symlinks', 'true');
  const target = linkTarget();
  try {
    symlinkSync(target, join(repo.dir, 'shared'), 'dir');
  } catch (err) {
    t.skip(`a directory symlink cannot be created here (${err.code}); on Windows that needs Developer Mode or admin rights`);
    return;
  }
  repo.git('add', 'shared');
  repo.git('commit', '-q', '-m', 'A tracked link');
  repo.git('push', '-q', 'origin', 'main');
  assert.match(repo.git('ls-files', '-s', 'shared'), /^120000 /, 'git did not record a symlink');
  const path = mergedWorktree(repo, 'feat/31-tracked-link');
  assert.ok(lstatSync(join(path, 'shared')).isSymbolicLink(), 'git did not check the link out as a link');
  sweepKeepsTargets(repo, 'feat/31-tracked-link', path, [target]);
});

test('a folder the link walk cannot read leaves the worktree, and says how many links went already', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/32-unreadable');
  const target = linkTarget();
  symlinkSync(target, join(path, 'node_modules'), LINK);
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/32-unreadable'), JSON.stringify(plan, null, 2));

  const original = walkFs.readdirSync;
  let reads = 0;
  walkFs.readdirSync = (dir, ...rest) => {
    reads += 1;
    if (reads > 1) throw Object.assign(new Error('EACCES: permission denied, scandir'), { code: 'EACCES' });
    return original(dir, ...rest);
  };
  let done;
  try {
    done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  } finally {
    walkFs.readdirSync = original;
  }
  assert.equal(done.failed.length, 1);
  assert.match(done.failed[0].error, /could not read the folder .*1 folder link was removed already: reinstall its packages/);
  assert.ok(existsSync(join(path, 'pkg', 'index.txt')));
  assert.ok(branchExists(repo, 'feat/32-unreadable'));
  assert.ok(targetIntact(target));
});

test('a worktree given to keep at apply time is not removed', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/29-opened');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  const done = cleanup(repo.dir, plan, { keep: [path], dataDir: repo.data }, recording());
  assert.match(done.failed[0].error, /open session/);
  assert.ok(existsSync(path));
});

test('a worktree that turns dirty between the plan and the apply is not removed', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/16-late');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/16-late'));
  write(path, 'late.txt', 'written after the plan\n');
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.equal(done.failed.length, 1);
  assert.match(done.failed[0].error, /not committed/);
  assert.ok(existsSync(join(path, 'late.txt')));
  assert.ok(branchExists(repo, 'feat/16-late'));
});

test('a branch that gains a commit not on main after the plan is not removed', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/17-more');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  commitIn(path, 'more.txt', 'More work');
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.match(done.failed[0].error, /not on main/);
  assert.ok(existsSync(path));
});

const WITH_SCRATCH = `${IGNORE}.superpowers/\n`;

test('a finished worktree holding only .superpowers/ is swept, the scratch with it', () => {
  const repo = project({ ignore: WITH_SCRATCH });
  const path = mergedWorktree(repo, 'feat/30-scratch');
  write(path, '.superpowers/sdd/plan/progress.md', '# ledger\n');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/30-scratch'), JSON.stringify(plan, null, 2));
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
});

test('.superpowers/ beside another ignored file keeps the worktree, naming that file', () => {
  const repo = project({ ignore: WITH_SCRATCH });
  const path = mergedWorktree(repo, 'feat/31-secret');
  write(path, '.superpowers/sdd/plan/progress.md', '# ledger\n');
  write(path, '.env', 'TOKEN=1\n');
  const why = find(planCleanup(repo.dir, { dataDir: repo.data }, recording()).kept, 'feat/31-secret').why;
  assert.match(why, /\.env/);
  assert.doesNotMatch(why, /\.superpowers/);
});

test('a .superpowers folder deeper down is not scratch', () => {
  const repo = project({ ignore: WITH_SCRATCH });
  const path = mergedWorktree(repo, 'feat/32-deep');
  write(path, 'sub/.superpowers/notes.md', 'mine\n');
  assert.match(find(planCleanup(repo.dir, { dataDir: repo.data }, recording()).kept, 'feat/32-deep').why, /sub\/\.superpowers/);
});
