import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../plugins/devkit/scripts/live.mjs';
import { fakeExec } from './helpers.mjs';

const script = fileURLToPath(new URL('../plugins/devkit/scripts/live.mjs', import.meta.url));
const sha = 'a'.repeat(40);
const env = { DEVKIT_SHIP_SHA: sha, DEVKIT_SHIP_BRANCH: 'production' };
const argv = ['workflow', 'deploy.yml'];
const previous = { databaseId: 11, headSha: 'b'.repeat(40) };
const pushed = { databaseId: 12, headSha: sha };

test('the live command requires a workflow file, a full commit and a branch before asking GitHub', () => {
  for (const [args, vars, message] of [
    [['workflow'], env, /workflow <file>/],
    [argv, { ...env, DEVKIT_SHIP_SHA: '' }, /DEVKIT_SHIP_SHA/],
    [argv, { ...env, DEVKIT_SHIP_SHA: sha.slice(0, 7) }, /DEVKIT_SHIP_SHA/],
    [argv, { ...env, DEVKIT_SHIP_BRANCH: '' }, /DEVKIT_SHIP_BRANCH/],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], { env: vars, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
  }
});

test('a previous deploy and an empty list both wait until this push appears, then watch only its run', async () => {
  const lists = [[previous], [], [previous, pushed]];
  const calls = [];
  const exec = (cmd, args, opts) => {
    calls.push([cmd, ...args]);
    if (args[1] === 'list') return JSON.stringify(lists.shift());
    if (args[1] === 'watch') assert.equal(opts.stdio, 'inherit', 'watch streams the build as it runs');
    if (args[1] === 'view') return JSON.stringify({ headSha: sha, conclusion: 'success' });
  };
  const sleep = async (ms) => {
    assert.ok(ms > 0);
    calls.push('wait');
  };
  await main(argv, { env, exec, sleep });
  const list = ['gh', 'run', 'list', '--workflow', 'deploy.yml', '--branch', 'production', '--event', 'push',
    '--commit', sha, '--json', 'databaseId,headSha'];
  assert.deepEqual(calls, [
    list, 'wait', list, 'wait', list,
    ['gh', 'run', 'watch', '12', '--exit-status'],
    ['gh', 'run', 'view', '12', '--json', 'headSha,conclusion'],
  ]);
});

test('the time limit includes time spent asking GitHub and names the missing push', async () => {
  let time = 0;
  const exec = (_cmd, args, opts) => {
    assert.equal(args[1], 'list');
    assert.ok(opts.timeout > 0 && opts.timeout <= 120_000 - time);
    time += 57_000;
    return JSON.stringify([previous]);
  };
  const sleep = async (ms) => { time += ms; };
  await assert.rejects(main(argv, { env, exec, sleep, now: () => time }), new RegExp(`timed out.*deploy.yml.*production.*${sha}`));
  assert.equal(time, 120_000);
});

test('a stalled gh run list reports which push timed out', async () => {
  const error = Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT' });
  const exec = fakeExec({ 'gh run list': error });
  await assert.rejects(main(argv, { env, exec }), new RegExp(`timed out.*deploy.yml.*production.*${sha}`));
});

test('a nonzero watch exit fails the live check', async () => {
  const exec = fakeExec({
    'gh run list': JSON.stringify([pushed]),
    'gh run watch 12 --exit-status': new Error('deploy failed'),
  });
  await assert.rejects(main(argv, { env, exec }), /deploy failed/);
});

test('a completed watch alone cannot pass a skipped, cancelled or mismatched run', async () => {
  for (const result of [
    { headSha: sha, conclusion: 'skipped' },
    { headSha: sha, conclusion: 'cancelled' },
    { headSha: previous.headSha, conclusion: 'success' },
  ]) {
    const exec = fakeExec({
      'gh run list': JSON.stringify([pushed]),
      'gh run watch 12 --exit-status': '',
      'gh run view 12': JSON.stringify(result),
    });
    await assert.rejects(main(argv, { env, exec }), /run 12/);
  }
});
