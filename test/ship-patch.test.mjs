import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { ghFake, piece } from './helpers.mjs';
import { originFile, originRef, releaseReady, shell } from './ship-helpers.mjs';

test('a patch ships from main and is merged back into develop and checked', () => {
  const p = releaseReady();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const runCheck = shell();
  const done = ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell: shell(), runCheck });
  assert.equal(done.version, 'v0.1.1');
  assert.equal(originFile(p, 'refs/heads/main', 'fix-14-total.txt'), 'fix/14-total');
  assert.throws(() => originFile(p, 'refs/heads/main', 'bills.txt'), 'no unreleased work in the patch');
  assert.equal(originFile(p, 'refs/heads/develop', 'fix-14-total.txt'), 'fix/14-total', 'merged back into develop');
  assert.equal(runCheck.calls.length, 2, 'once on the patch, once on develop after the merge back');
  assert.equal(originRef(p, 'refs/heads/fix/14-total'), null, 'the patch is swept');
});

test("a patch's draft pull request is closed after deployment unless GitHub marked it merged", () => {
  const p = releaseReady();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const exec = ghFake({ gh: '', 'gh pr list': JSON.stringify([{ number: 9 }]) });
  ship(p.dir, p.data, { branch: 'fix/14-total', exec, runShell: shell(), runCheck: shell() });
  assert.ok(exec.calls.includes('gh pr list --repo o/n --head fix/14-total --base main --state open --json number'), exec.calls.join('\n'));
  assert.ok(exec.calls.includes('gh pr close 9 --repo o/n --comment Shipped in v0.1.1.'), exec.calls.join('\n'));

  const q = releaseReady();
  const v = piece(q, 'fix/15-tax', { base: 'main', issues: [15] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/15-tax'], { cwd: v.tree, ...asToolkitPush('hand-over.mjs') });
  const merged = ghFake({ gh: '', 'gh pr list': '[]' });
  ship(q.dir, q.data, { branch: 'fix/15-tax', exec: merged, runShell: shell(), runCheck: shell() });
  assert.equal(merged.calls.some((c) => c.startsWith('gh pr close')), false, 'GitHub marked it merged: nothing to close');
});

test('a patch runs commands.patch where the project names one, else commands.ship', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell, runCheck: shell() });
  assert.deepEqual(runShell.calls, ['npm run patch']);
});

test('a patch runs commands.patch, and its merge back into develop, carrying DEVKIT_PUSH', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  install(p.dir);
  const fix = piece(p, 'fix/20-typo', { base: 'main', issues: [20] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/20-typo'], { cwd: fix.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/20-typo', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/20-typo', exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(runShell.pushes['npm run patch'], 'ship.mjs');
  assert.equal(originRef(p, 'refs/heads/main'), p.git('rev-parse', 'main'));
  assert.ok(run('git', ['merge-base', '--is-ancestor', 'refs/heads/main', 'refs/heads/develop'], { cwd: p.bare }) === '', 'main is merged back into develop');
});
