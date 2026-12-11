import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overlap } from '../plugins/devkit/scripts/overlap.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'overlap.mjs');

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

/** Commit `files` (name → content) on a new branch cut from `from`. */
function branchWith(repo, name, from, files) {
  repo.git('checkout', '-q', '-b', name, from);
  for (const [file, content] of Object.entries(files)) write(repo.dir, file, content);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', `Work on ${name}`);
}

/** A repo whose origin/main is its main, with feat/1-a and feat/2-b sharing one file. */
function twoBranches() {
  const repo = tempRepo();
  write(repo.dir, 'shared.txt', 'base\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Base');
  repo.git('update-ref', 'refs/remotes/origin/main', 'main');
  branchWith(repo, 'feat/1-a', 'main', { 'shared.txt': 'from a\n', 'a.txt': 'a\n' });
  branchWith(repo, 'feat/2-b', 'main', { 'shared.txt': 'from b\n', 'b.txt': 'b\n' });
  return repo;
}

const byBranch = (list, name) => list.find((e) => e.branch === name);

test('two branches touching one shared file and one each: shared lists the one file', () => {
  const repo = twoBranches();
  const list = overlap(repo.dir);
  assert.deepEqual(list, [{ branch: 'feat/1-a', worktree: null, files: ['a.txt', 'shared.txt'], shared: ['shared.txt'] }]);
});

test('a branch with no commits beyond main is not listed', () => {
  const repo = twoBranches();
  repo.git('branch', 'feat/3-empty', 'main');
  assert.equal(byBranch(overlap(repo.dir), 'feat/3-empty'), undefined);
});

test('uncommitted changes on this branch count', () => {
  const repo = twoBranches();
  repo.git('checkout', '-q', '-b', 'feat/4-fresh', 'main');
  assert.deepEqual(byBranch(overlap(repo.dir), 'feat/1-a').shared, []);
  write(repo.dir, 'a.txt', 'mine too\n');
  assert.deepEqual(byBranch(overlap(repo.dir), 'feat/1-a').shared, ['a.txt']);
  write(repo.dir, 'a.txt', '');
  rmSync(join(repo.dir, 'a.txt'));
  write(repo.dir, 'shared.txt', 'edited, not committed\n');
  assert.deepEqual(byBranch(overlap(repo.dir), 'feat/1-a').shared, ['shared.txt']);
});

test('paths match a file, or files under a folder', () => {
  const repo = twoBranches();
  branchWith(repo, 'feat/5-src', 'main', { 'src/x.js': 'x\n', 'src/deep/y.js': 'y\n', 'srcfile.txt': 's\n' });
  repo.git('checkout', '-q', 'main');
  const list = overlap(repo.dir, { paths: ['src/'] });
  assert.deepEqual(byBranch(list, 'feat/5-src').shared, ['src/deep/y.js', 'src/x.js']);
  assert.deepEqual(byBranch(list, 'feat/1-a').shared, []);
  assert.deepEqual(byBranch(overlap(repo.dir, { paths: ['src'] }), 'feat/5-src').shared, ['src/deep/y.js', 'src/x.js']);
  assert.deepEqual(byBranch(overlap(repo.dir, { paths: ['a.txt'] }), 'feat/1-a').shared, ['a.txt']);
});

test('main, production and release branches are never listed, nor the current branch', () => {
  const repo = twoBranches();
  branchWith(repo, 'production', 'main', { 'deploy.txt': 'p\n' });
  branchWith(repo, 'release/v0.1.0', 'main', { 'shared.txt': 'release\n' });
  repo.git('checkout', '-q', 'main');
  write(repo.dir, 'later.txt', 'later\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Main moves on past origin/main');
  const names = overlap(repo.dir).map((e) => e.branch).sort();
  assert.deepEqual(names, ['feat/1-a', 'feat/2-b']);
  repo.git('checkout', '-q', 'feat/2-b');
  assert.deepEqual(overlap(repo.dir).map((e) => e.branch), ['feat/1-a']);
});

test('no origin/main falls back to the local main branch', () => {
  const repo = twoBranches();
  repo.git('update-ref', '-d', 'refs/remotes/origin/main');
  repo.git('checkout', '-q', 'main');
  repo.git('merge', '-q', '--no-edit', 'feat/1-a');
  repo.git('checkout', '-q', 'feat/2-b');
  assert.deepEqual(overlap(repo.dir), [], 'feat/1-a is in main now');
});

test('the fallback main ref is the main branch, even when a tag has the same name', () => {
  const repo = twoBranches();
  repo.git('update-ref', '-d', 'refs/remotes/origin/main');
  repo.git('checkout', '-q', 'main');
  repo.git('tag', 'main', 'main');
  repo.git('merge', '-q', '--no-edit', 'feat/1-a');
  repo.git('checkout', '-q', 'feat/2-b');
  assert.deepEqual(overlap(repo.dir), [], 'feat/1-a is in the main branch, though not in the tag');
});

test('a file one branch renames and this branch edits is shared', () => {
  const repo = twoBranches();
  write(repo.dir, 'old.txt', 'a long enough body\nfor rename detection\nto see it as the same file\n');
  repo.git('checkout', '-q', 'main');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Old file');
  repo.git('update-ref', 'refs/remotes/origin/main', 'main');
  repo.git('checkout', '-q', '-b', 'feat/7-rename');
  repo.git('mv', 'old.txt', 'new.txt');
  repo.git('commit', '-q', '-m', 'Rename');
  repo.git('checkout', '-q', '-b', 'feat/8-edit', 'main');
  write(repo.dir, 'old.txt', 'a long enough body\nfor rename detection\nto see it as the same file\nedited\n');
  const entry = byBranch(overlap(repo.dir), 'feat/7-rename');
  assert.deepEqual(entry.files, ['new.txt', 'old.txt']);
  assert.deepEqual(entry.shared, ['old.txt']);
});

test('a current branch with no merge base with main still gets a report', () => {
  const repo = twoBranches();
  repo.git('checkout', '-q', '--orphan', 'feat/9-orphan');
  repo.git('rm', '-rq', '--cached', '.');
  write(repo.dir, 'a.txt', 'orphan\n');
  repo.git('add', 'a.txt');
  repo.git('commit', '-q', '-m', 'Unrelated history');
  write(repo.dir, 'shared.txt', 'uncommitted here\n');
  const list = overlap(repo.dir);
  assert.deepEqual(byBranch(list, 'feat/1-a').shared, ['shared.txt']);
});

test('a remote-tracking branch is listed; one that is also local is listed once', () => {
  const repo = twoBranches();
  repo.git('update-ref', 'refs/remotes/origin/feat/1-a', 'feat/1-a');
  repo.git('update-ref', 'refs/remotes/origin/feat/6-remote', 'feat/1-a');
  repo.git('update-ref', 'refs/remotes/origin/feat/2-b', 'feat/2-b');
  const names = overlap(repo.dir).map((e) => e.branch).sort();
  assert.deepEqual(names, ['feat/1-a', 'origin/feat/6-remote']);
});

test('worktree is where the branch is checked out', () => {
  const repo = twoBranches();
  const parent = mkdtempSync(join(tmpdir(), 'devkit worktree '));
  madeDirs.push(parent);
  const where = join(parent, 'tree a');
  repo.git('worktree', 'add', '-q', where, 'feat/1-a');
  const entry = byBranch(overlap(repo.dir), 'feat/1-a');
  assert.equal(realpathSync.native(entry.worktree).toLowerCase(), realpathSync.native(where).toLowerCase());
});

test('no settings file uses main and production', () => {
  const repo = twoBranches();
  assert.ok(byBranch(overlap(repo.dir), 'feat/1-a'));
});

// The command line, as a process.

function cli(...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

test('command line: one block per branch that shares files', () => {
  const repo = twoBranches();
  const result = cli('--cwd', repo.dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /feat\/1-a/);
  assert.match(result.stdout, /shared\.txt/);
  assert.doesNotMatch(result.stdout, /\ba\.txt/, 'only the shared files are shown');
});

test('command line: nothing shared says so', () => {
  const repo = twoBranches();
  repo.git('checkout', '-q', 'main');
  const result = cli('--cwd', repo.dir);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), 'No other unfinished branch touches these files.');
});

test('command line: --paths and --json', () => {
  const repo = twoBranches();
  repo.git('checkout', '-q', 'main');
  const result = cli('--cwd', repo.dir, '--paths', 'a.txt', 'b.txt', '--json');
  assert.equal(result.status, 0, result.stderr);
  const list = JSON.parse(result.stdout);
  assert.deepEqual(byBranch(list, 'feat/1-a').shared, ['a.txt']);
  assert.deepEqual(byBranch(list, 'feat/2-b').shared, ['b.txt']);
});

test('command line: an error still exits 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit not a repo '));
  madeDirs.push(dir);
  const result = cli('--cwd', dir);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Could not read branches: /);
});

test('in a project with develop on origin, branches are compared with it, and develop is never listed', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, branches: { develop: 'develop' },
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  repo.git('update-ref', 'refs/remotes/origin/main', 'main');
  branchWith(repo, 'develop', 'main', { 'landed.txt': 'a finished piece\n' });
  repo.git('update-ref', 'refs/remotes/origin/develop', 'develop');
  branchWith(repo, 'feat/7-next', 'develop', { 'next.txt': 'n\n' });
  repo.git('checkout', '-q', 'main');
  const list = overlap(repo.dir);
  assert.equal(byBranch(list, 'develop'), undefined, 'develop is not another unfinished branch');
  assert.equal(byBranch(list, 'origin/develop'), undefined);
  assert.deepEqual(byBranch(list, 'feat/7-next').files, ['next.txt'], 'only its own files, not what develop already holds');
});

// A project whose refresh onto develop has not reached main yet

test('a project refreshed onto develop: develop is the base and is never listed', () => {
  const repo = tempRepo();
  const old = { toolkit: '0.6.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' } };
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify(old));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings, naming no develop');
  repo.git('update-ref', 'refs/remotes/origin/main', 'main');
  developAhead(repo, {
    '.claude/dev-toolkit.json': { ...old, toolkit: '0.7.0', branches: { main: 'main', develop: 'develop' } },
    'src/a.txt': 'landed\n',
  });
  repo.git('branch', 'develop', 'refs/remotes/origin/develop');
  branchWith(repo, 'feat/3-x', 'refs/remotes/origin/develop', { 'src/b.txt': 'new\n' });
  repo.git('checkout', '-q', 'main');
  assert.deepEqual(overlap(repo.dir, { paths: ['src'] }), [
    { branch: 'feat/3-x', worktree: null, files: ['src/b.txt'], shared: ['src/b.txt'] },
  ]);
});
