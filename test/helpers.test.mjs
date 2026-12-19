import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { project, tempRepo } from './helpers.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';

test('Git runs a real shell hook and uses its native executable when available on Windows', () => {
  const p = tempRepo();
  const hook = join(p.dir, '.git', 'hooks', 'pre-commit');
  p.git('config', 'core.hooksPath', '.git/hooks');
  writeFileSync(hook, '#!/bin/sh\ngit rev-parse HEAD > hook-output\n', { mode: 0o755 });
  const before = p.git('rev-parse', 'HEAD');
  p.git('commit', '--allow-empty', '-m', 'Invoke the hook');
  assert.equal(readFileSync(join(p.dir, 'hook-output'), 'utf8').trim(), before);
  if (process.platform === 'win32' && !process.env.GIT_EXEC_PATH) {
    const binary = join(p.git('--exec-path'), 'git.exe');
    if (existsSync(binary)) {
      const first = run('where.exe', ['git.exe']).split(/\r?\n/)[0];
      assert.equal(resolve(first).toLowerCase(), resolve(binary).toLowerCase());
    }
  }
});

/** Watch actual Git commands during a second setup, including any child Git processes. */
function traceSetup(file, setup) {
  const previous = process.env.GIT_TRACE;
  process.env.GIT_TRACE = file;
  try {
    const repo = setup();
    repo.git('status', '--porcelain');
    const trace = readFileSync(file, 'utf8');
    assert.match(trace, /git status/);
    assert.doesNotMatch(trace, /git (?:init|commit|push|fetch)\b/, 'the worker rebuilt a known repository');
    return repo;
  } finally {
    if (previous === undefined) delete process.env.GIT_TRACE;
    else process.env.GIT_TRACE = previous;
  }
}

test('an empty repository reuses its first commit without inheriting local files, hooks or configuration', () => {
  const a = tempRepo();
  a.git('config', 'user.name', 'Only in A');
  writeFileSync(join(a.dir, '.git', 'hooks', 'pre-commit'), 'exit 1');
  writeFileSync(join(a.dir, 'local'), 'mine');
  a.git('add', 'local');
  const b = traceSetup(join(a.dir, 'git trace.txt'), tempRepo);
  assert.equal(b.git('config', 'user.name'), 'Devkit Test');
  assert.equal(b.git('status', '--porcelain'), '');
  assert.equal(existsSync(join(b.dir, '.git', 'hooks', 'pre-commit')), false);
  assert.equal(b.git('rev-parse', 'HEAD'), a.git('rev-parse', 'HEAD'));
});

test('projects reuse common Git history with private origins, worktrees, indexes and data', () => {
  const a = project();
  const tree = join(a.dir, '.claude', 'worktrees', 'one');
  a.git('worktree', 'add', '-q', '-b', 'feat/1-only', tree);
  run('git', ['push', '-q', 'origin', 'feat/1-only'], { cwd: tree });
  writeFileSync(join(a.dir, 'README.md'), 'changed');
  a.git('add', 'README.md');
  writeFileSync(join(a.data, 'receipt'), 'only for a');
  const b = traceSetup(join(a.data, 'git trace.txt'), project);
  assert.notEqual(a.bare, b.bare);
  assert.equal(b.git('status', '--porcelain'), '');
  assert.equal(b.git('worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
  assert.equal(existsSync(join(b.data, 'receipt')), false);
  assert.equal(b.git('ls-remote', 'origin', 'refs/heads/feat/1-only'), '');
  assert.match(a.git('ls-remote', 'origin', 'refs/heads/feat/1-only'), /feat\/1-only/);
  b.git('push', '-q', 'origin', 'develop:refs/heads/second');
  assert.equal(run('git', ['rev-parse', 'second'], { cwd: b.bare }), b.git('rev-parse', 'develop'));
  assert.equal(a.git('ls-remote', 'origin', 'refs/heads/second'), '');
});
