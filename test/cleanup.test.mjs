import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, planCleanup, walkFs } from '../plugins/devkit/scripts/cleanup.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { readPorts, takePort } from '../plugins/devkit/scripts/lib/ports.mjs';
import { readWork, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'cleanup.mjs');
const REPO = 'nsb/demo';

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

/** Every command run, as one line each, for checking what was run. */
const allCalls = [];
function recording() {
  const calls = [];
  const exec = (cmd, args, opts) => {
    const line = `${cmd} ${args.join(' ')}`;
    calls.push(line);
    allCalls.push(line);
    return run(cmd, args, opts);
  };
  exec.calls = calls;
  return exec;
}

const IGNORE = 'node_modules/\n.claude/worktrees/\n.env\ndist/\n';

/** A repo on the toolkit with a bare origin (unless `origin: false`), a production branch, and a data folder. */
function project({ ignore = IGNORE, origin: withOrigin = true } = {}) {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: REPO, level: 'managed', commands: { check: 'npm test' },
    branches: { main: 'main', production: 'production' },
  }));
  write(repo.dir, '.gitignore', ignore);
  write(repo.dir, 'pkg/index.txt', 'pkg\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  repo.git('branch', 'production');
  repo.data = tempDir('devkit data ');
  if (!withOrigin) return repo;
  const origin = tempDir('devkit origin ');
  run('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: origin });
  repo.git('remote', 'add', 'origin', origin);
  repo.git('push', '-q', 'origin', 'main', 'production');
  repo.git('fetch', '-q', 'origin');
  repo.origin = origin;
  return repo;
}

const wtPath = (repo, branch) => join(repo.dir, '.claude', 'worktrees', branch.replace(/\//g, '-'));

/** A new branch off main in its own worktree under .claude/worktrees. */
function worktree(repo, branch) {
  const path = wtPath(repo, branch);
  repo.git('worktree', 'add', '-q', '-b', branch, path, 'main');
  return path;
}

function commitIn(path, file, message) {
  write(path, file, `${message}\n`);
  run('git', ['add', '-A'], { cwd: path });
  run('git', ['commit', '-q', '-m', message], { cwd: path });
}

/** Merge a branch into main and push main. */
function ship(repo, branch) {
  repo.git('merge', '-q', '--ff-only', branch);
  if (repo.origin) repo.git('push', '-q', 'origin', 'main');
}

/** A branch with one commit, in a worktree, merged and pushed. */
function mergedWorktree(repo, branch) {
  const path = worktree(repo, branch);
  commitIn(path, `${branch.replace(/\//g, '-')}.txt`, `Work on ${branch}`);
  ship(repo, branch);
  return path;
}

function putOnBoard(repo, entries) {
  const file = workFile(repo.data, REPO);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(entries.map((e) => ({
    sessionId: null, title: e.branch, issues: [], paths: [], since: '2026-12-09T00:00:00.000Z', clone: null, seen: false, ...e,
  }))));
}

const branchExists = (repo, branch) => {
  try {
    repo.git('rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
    return true;
  } catch {
    return false;
  }
};
const onOrigin = (repo, branch) => run('git', ['branch', '--list', branch], { cwd: repo.origin }) !== '';
const find = (list, branch) => list.find((e) => e.branch === branch);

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

/** A project naming develop, with develop pushed and checked out in .claude/worktrees/develop, as the release manager keeps it. */
function projectWithDevelop() {
  const repo = project();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: REPO, level: 'managed', commands: { check: 'npm test' },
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

test('the Integrator\'s checkout, detached at develop, is never removed', () => {
  const repo = projectWithDevelop();
  const integrate = join(repo.dir, '.claude', 'worktrees', 'integrate');
  repo.git('worktree', 'add', '-q', '--detach', integrate, 'origin/develop');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(![...plan.remove, ...plan.kept].some((e) => e.worktree && realpathSync.native(e.worktree).toLowerCase() === realpathSync.native(integrate).toLowerCase()),
    JSON.stringify(plan, null, 2));
});

test('a project refreshed onto develop, its main naming none: develop is kept, and a piece on origin/develop is swept', () => {
  const repo = project();
  repo.developTree = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', '-b', 'develop', repo.developTree, 'main');
  write(repo.developTree, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.2.0', project: 'demo', repo: REPO, level: 'managed', commands: { check: 'npm test' },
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

test('nothing to remove says no work here is finished', () => {
  const repo = project();
  const r = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--data', repo.data], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Nothing to remove: no worktree or branch here has all its work finished\./);
  assert.doesNotMatch(r.stdout, /landed/);
});

test('the sweep reads the settings after its own fetch', () => {
  const repo = project();
  const developTree = join(repo.dir, '.claude', 'worktrees', 'develop');
  repo.git('worktree', 'add', '-q', '-b', 'develop', developTree, 'main');
  write(developTree, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.2.0', project: 'demo', repo: REPO, level: 'managed', commands: { check: 'npm test' },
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

test('no command the sweep ran forces anything', () => {
  // Runs last: every command recorded by the tests above.
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' worktree remove ')));
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' branch -d ')));
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' push origin --delete ')));
  for (const call of allCalls) {
    assert.ok(!/(^|\s)--force\b|(^|\s)-D(\s|$)|(^|\s)-f(\s|$)/.test(call), `forced: ${call}`);
    assert.ok(!/^git (-c \S+ )*(reset|clean|stash|checkout|restore)\b/.test(call), `ran ${call}`);
  }
});

// A piece's own scratch (#18), and one piece swept by itself.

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
