import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, planCleanup } from '../plugins/devkit/scripts/cleanup.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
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

/** A repo on the toolkit with a bare origin, a production branch, and a data folder. */
function project() {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: REPO, level: 'managed', commands: { check: 'npm test' },
    branches: { main: 'main', production: 'production' },
  }));
  write(repo.dir, '.gitignore', 'node_modules/\n.claude/worktrees/\n.env\ndist/\n');
  write(repo.dir, 'pkg/index.txt', 'pkg\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  repo.git('branch', 'production');
  const origin = tempDir('devkit origin ');
  run('git', ['init', '-q', '--bare', '-b', 'main'], { cwd: origin });
  repo.git('remote', 'add', 'origin', origin);
  repo.git('push', '-q', 'origin', 'main', 'production');
  repo.git('fetch', '-q', 'origin');
  repo.data = tempDir('devkit data ');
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
  repo.git('push', '-q', 'origin', 'main');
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

test('a node_modules link is removed as a link, and what it points at is still there', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/15-linked');
  const target = tempDir('devkit shared deps ');
  write(target, 'left-pad/index.js', 'keep me\n');
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(target, join(path, 'node_modules'), kind);
  symlinkSync(target, join(path, 'pkg', 'node_modules'), kind);

  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.ok(find(plan.remove, 'feat/15-linked'), JSON.stringify(plan, null, 2));
  const done = cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(existsSync(path), false);
  assert.ok(existsSync(join(target, 'left-pad', 'index.js')));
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

  cleanup(repo.dir, plan, { dataDir: repo.data }, recording());
  assert.ok(onOrigin(repo, 'feat/20-pushed'), 'deleted on origin without remote');

  const done = cleanup(repo.dir, { ...plan, remove: [] }, { remote: true, dataDir: repo.data }, recording());
  assert.deepEqual(done.failed, []);
  assert.equal(onOrigin(repo, 'feat/20-pushed'), false);
  assert.ok(onOrigin(repo, 'feat/21-open'));
  assert.ok(onOrigin(repo, 'main') && onOrigin(repo, 'production'));
});

test('a planned remote branch that gains a commit not on main is not deleted', () => {
  const repo = project();
  const path = mergedWorktree(repo, 'feat/22-moved');
  repo.git('push', '-q', 'origin', 'feat/22-moved');
  const plan = planCleanup(repo.dir, { dataDir: repo.data }, recording());
  assert.deepEqual(plan.remote, ['feat/22-moved']);
  commitIn(path, 'late.txt', 'Pushed after the plan');
  run('git', ['push', '-q', 'origin', 'feat/22-moved'], { cwd: path });
  const done = cleanup(repo.dir, { ...plan, remove: [] }, { remote: true, dataDir: repo.data }, recording());
  assert.equal(done.failed.length, 1);
  assert.ok(onOrigin(repo, 'feat/22-moved'));
});

test('no command the sweep ran forces anything', () => {
  // Runs last: every command recorded by the tests above.
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' worktree remove ')));
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' branch -d ')));
  assert.ok(allCalls.some((c) => c.startsWith('git ') && c.includes(' push origin --delete ')));
  for (const call of allCalls) {
    assert.ok(!/(^|\s)--force\b|(^|\s)-D(\s|$)|(^|\s)-f(\s|$)/.test(call), `forced: ${call}`);
  }
});
