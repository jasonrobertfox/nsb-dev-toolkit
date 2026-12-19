import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { ghFake } from './helpers.mjs';
import { inTree, originRef, patchReady, releaseReady, shell } from './ship-helpers.mjs';

test('live gets the pushed version commit and deployment branch without push permission', () => {
  const p = releaseReady({ extra: { branches: { develop: 'develop', production: 'production' } } });
  const runShell = (command, cwd, opts) => {
    if (command === 'npm run live') {
      assert.equal(opts?.env?.DEVKIT_SHIP_SHA, originRef(p, 'refs/heads/main'));
      assert.equal(opts.env.DEVKIT_SHIP_BRANCH, 'production');
      assert.equal(opts.env.DEVKIT_PUSH, undefined);
      const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH');
      assert.equal(opts.env[path], process.env[path]);
      assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
    }
    return { ok: true };
  };
  ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
});

test('a failing commands.live stops before the tag, release and closures', () => {
  const p = releaseReady();
  const exec = ghFake();
  assert.throws(() => ship(p.dir, p.data, { exec, runShell: shell({ 'npm run live': false }), runCheck: shell() }),
    /npm run live.*nothing.*tagged.*published.*closed/i);
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
  assert.deepEqual(exec.calls, []);
});

test('a failed patch deploy leaves its pull request, branch, issues and milestone alone', () => {
  const p = patchReady();
  const exec = ghFake({ gh: '', 'gh pr list': '[{"number":9}]' });
  const runShell = shell({ 'npm run live': false });
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec, runShell, runCheck: shell() }), /npm run live/);
  assert.deepEqual(runShell.calls, ['npm run patch', 'npm run live']);
  assert.deepEqual(exec.calls, []);
  assert.ok(originRef(p, 'refs/heads/fix/14-total'));
  assert.equal(originRef(p, 'refs/tags/v0.1.1'), null);
});

test('a fresh patch checkout installs locked dependencies before its check', () => {
  const p = patchReady({ 'package-lock.json': '{}\n' });
  const calls = [];
  const record = (command, cwd, opts) => {
    calls.push({ command, cwd: realpathSync.native(cwd), push: opts?.env?.DEVKIT_PUSH });
    return { ok: true };
  };
  ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell: record, runCheck: record });
  assert.deepEqual(calls.slice(0, 2).map((c) => c.command), ['npm ci', 'npm test']);
  assert.equal(calls[0].cwd, calls[1].cwd);
  assert.equal(calls[0].push, undefined);
});

test('a failed patch install stops before a check or a push', () => {
  const p = patchReady({ 'package-lock.json': '{}\n' });
  const before = originRef(p, 'refs/heads/main');
  const runCheck = shell();
  const runShell = shell({ 'npm ci': false });
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck }), /npm ci.*nothing was pushed/);
  assert.deepEqual(runCheck.calls, []);
  assert.equal(originRef(p, 'refs/heads/main'), before);
});

test('local settings cannot turn off live or substitute a different ship command', () => {
  const p = releaseReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  const local = JSON.parse(readFileSync(file, 'utf8'));
  local.commands = { check: 'npm test', ship: 'local only', live: null };
  writeFileSync(file, JSON.stringify(local));
  const runShell = shell({ 'npm run live': false });
  const exec = ghFake();
  assert.throws(() => ship(p.dir, p.data, { exec, runShell, runCheck: shell() }), /npm run live/);
  assert.deepEqual(runShell.calls, ['npm run ship', 'npm run live']);
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(local));
});

test('the dry run and ship use the live check introduced by the release', () => {
  const p = releaseReady();
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(readFileSync(join(p.tree, file), 'utf8'));
  settings.commands.live = 'node tools/live.mjs workflow deploy.yml';
  inTree(p.tree, { [file]: JSON.stringify(settings) }, 'The deploy checks its commit.\n\nReports: #12');
  const runShell = shell();
  const opts = { exec: ghFake(), runShell, runCheck: shell() };
  const plan = ship(p.dir, p.data, { ...opts, dryRun: true });
  assert.ok(plan.steps.some((step) => step.includes('workflow deploy.yml')));
  ship(p.dir, p.data, opts);
  assert.deepEqual(runShell.calls, ['npm run ship', settings.commands.live]);
});
