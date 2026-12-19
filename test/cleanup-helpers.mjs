import { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { gitFixture, tempDir, tempRepo } from './helpers.mjs';

export const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'cleanup.mjs');
export const REPO = 'nsb/demo';

export function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

// Check commands outside the sweep, where a caught error cannot hide a forced removal.
const callsThisTest = [];
afterEach(() => {
  for (const call of callsThisTest.splice(0)) {
    assert.ok(!/(^|\s)--force\b|(^|\s)-D(\s|$)|(^|\s)-f(\s|$)/.test(call), `forced: ${call}`);
    assert.ok(!/^git (-c \S+ )*(reset|clean|stash|checkout|restore)\b/.test(call), `ran ${call}`);
  }
});

/** Every command run, as one line each, for checking what was run. */
export function recording() {
  const calls = [];
  const exec = (cmd, args, opts) => {
    const line = `${cmd} ${args.join(' ')}`;
    calls.push(line);
    callsThisTest.push(line);
    return run(cmd, args, opts);
  };
  exec.calls = calls;
  return exec;
}

export const IGNORE = 'node_modules/\n.claude/worktrees/\n.env\ndist/\n';

/** A repo on the toolkit with a bare origin (unless `origin: false`), a production branch, and a data folder. */
export const project = gitFixture(({ ignore = IGNORE, origin: withOrigin = true } = {}) => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    project: 'demo', repo: REPO, commands: { check: 'npm test' },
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
  run('git', ['init', '-q', '--bare', '--template=', '-b', 'main'], { cwd: origin });
  repo.git('remote', 'add', 'origin', origin);
  repo.git('push', '-q', 'origin', 'main', 'production');
  repo.git('fetch', '-q', 'origin');
  repo.bare = origin;
  return repo;
});

export const wtPath = (repo, branch) => join(repo.dir, '.claude', 'worktrees', branch.replace(/\//g, '-'));

/** A new branch off main in its own worktree under .claude/worktrees. */
export function worktree(repo, branch) {
  const path = wtPath(repo, branch);
  repo.git('worktree', 'add', '-q', '-b', branch, path, 'main');
  return path;
}

export function commitIn(path, file, message) {
  write(path, file, `${message}\n`);
  run('git', ['add', '-A'], { cwd: path });
  run('git', ['commit', '-q', '-m', message], { cwd: path });
}

/** Merge a branch into main and push main. */
export function ship(repo, branch) {
  repo.git('merge', '-q', '--ff-only', branch);
  if (repo.bare) repo.git('push', '-q', 'origin', 'main');
}

/** A branch with one commit, in a worktree, merged and pushed. */
export function mergedWorktree(repo, branch) {
  const path = worktree(repo, branch);
  commitIn(path, `${branch.replace(/\//g, '-')}.txt`, `Work on ${branch}`);
  ship(repo, branch);
  return path;
}

export function putOnBoard(repo, entries) {
  const file = workFile(repo.data, REPO);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(entries.map((e) => ({
    sessionId: null, title: e.branch, issues: [], paths: [], since: '2026-12-09T00:00:00.000Z', clone: null, seen: false, ...e,
  }))));
}

export const branchExists = (repo, branch) => {
  try {
    repo.git('rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
    return true;
  } catch {
    return false;
  }
};
export const onOrigin = (repo, branch) => run('git', ['branch', '--list', branch], { cwd: repo.bare }) !== '';
export const find = (list, branch) => list.find((e) => e.branch === branch);
