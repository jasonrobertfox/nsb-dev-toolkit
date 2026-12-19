import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { readWork, setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { ghFake, piece } from './helpers.mjs';
import { originFile, originRef, patchReady, releaseReady, shell } from './ship-helpers.mjs';

for (const kind of ['release', 'patch']) {
  test(`a ${kind} ships in a clean worktree when main has staged and unstaged edits to the version file`, () => {
    const p = kind === 'patch' ? patchReady() : releaseReady();
    const file = join(p.dir, 'package.json');
    const head = p.git('rev-parse', 'HEAD');
    writeFileSync(file, '{"name":"staged"}\n');
    p.git('add', '--', 'package.json');
    writeFileSync(file, '{"name":"local"}\n');
    const status = p.git('status', '--porcelain');
    const calls = [];
    const runShell = (command, cwd, opts) => {
      const sha = originRef(p, 'refs/heads/main');
      assert.equal(dirname(realpathSync.native(cwd)), realpathSync.native(join(p.dir, '.claude', 'worktrees')));
      assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd }), sha);
      assert.equal(run('git', ['status', '--porcelain'], { cwd }), '');
      if (command === 'npm run live') {
        assert.equal(opts.env.DEVKIT_SHIP_SHA, sha);
        assert.equal(opts.env.DEVKIT_SHIP_BRANCH, 'main');
        assert.equal(opts.env.DEVKIT_PUSH, undefined);
      } else assert.equal(opts.env.DEVKIT_PUSH, 'ship.mjs');
      calls.push(command);
      return { ok: true };
    };
    const done = ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck: shell() });
    assert.deepEqual(calls, [kind === 'patch' ? 'npm run patch' : 'npm run ship', 'npm run live']);
    assert.deepEqual(done.problems, []);
    assert.equal(originRef(p, `refs/tags/${done.version}`), originRef(p, 'refs/heads/main'));
    assert.equal(JSON.parse(originFile(p, 'refs/heads/main', 'package.json')).version, done.version.slice(1));
    assert.equal(p.git('rev-parse', 'HEAD'), head);
    assert.equal(p.git('status', '--porcelain'), status);
    assert.equal(p.git('show', ':package.json'), '{"name":"staged"}');
    assert.equal(readFileSync(file, 'utf8'), '{"name":"local"}\n');
  });
}

test('untracked files keep a patch out of main and its temporary checkout is removed after failure', () => {
  const p = patchReady();
  writeFileSync(join(p.dir, 'draft.txt'), 'local only');
  let folder;
  const runShell = (command, cwd) => {
    assert.equal(command, 'npm run patch');
    folder = cwd;
    assert.equal(existsSync(join(cwd, 'draft.txt')), false);
    writeFileSync(join(cwd, 'failed-build.log'), 'output from the failed patch');
    return { ok: false };
  };
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck: shell() }),
    /npm run patch failed.*nothing was tagged/);
  assert.equal(existsSync(folder), false);
  assert.equal(readFileSync(join(p.dir, 'draft.txt'), 'utf8'), 'local only');
});

test('an unfinished local edit to the settings file does not prevent a release', () => {
  const p = releaseReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  writeFileSync(file, '{"commands":');
  const runShell = shell();
  ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
  assert.deepEqual(runShell.calls, ['npm run ship', 'npm run live']);
  assert.equal(readFileSync(file, 'utf8'), '{"commands":');
});

test('patch notes and cleanup stay with the committed repository when main names another one locally', () => {
  const p = patchReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  const local = JSON.parse(readFileSync(file, 'utf8'));
  local.repo = 'elsewhere/local';
  writeFileSync(file, JSON.stringify(local));
  const exec = ghFake();
  const done = ship(p.dir, p.data, { branch: p.branch, exec, runShell: shell(), runCheck: shell() });
  assert.deepEqual(done.problems, []);
  assert.ok(exec.calls.some((call) => call.startsWith('gh issue view 14 --repo o/n ')), exec.calls.join('\n'));
  assert.ok(exec.calls.every((call) => !call.includes('elsewhere/local')));
  assert.deepEqual(readWork(p.data, 'o/n'), []);
  assert.equal(originRef(p, 'refs/heads/fix/14-total'), null);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(local));
});

test('a release ships from the release checkout, on no branch, and a patch merges back into develop there', () => {
  const p = releaseReady();
  install(p.dir);
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  const release = join(p.dir, '.claude', 'worktrees', 'release');
  assert.throws(() => run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: release }), 'the release checkout holds no branch');
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.match(originFile(p, 'refs/heads/develop', 'package.json'), /"version": "0.2.0"/);

  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const patch = ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(patch.version, 'v0.2.1');
  assert.deepEqual(patch.problems, []);
  assert.equal(originFile(p, 'refs/heads/develop', 'fix-14-total.txt'), 'fix/14-total', 'merged back into develop');
});
