import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUS_LABELS, ensureLabels, setStatus } from '../plugins/devkit/scripts/labels.mjs';
import { fakeExec } from './helpers.mjs';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'labels.mjs',
);

test('the five status labels, in order', () => {
  assert.deepEqual(STATUS_LABELS, ['planned', 'building', 'to-look', 'handed-over', 'in-release']);
});

test('ensureLabels creates only what is missing', () => {
  const exec = fakeExec({ 'gh label list': JSON.stringify([{ name: 'planned' }, { name: 'bug' }]), 'gh label create': '' });
  assert.deepEqual(ensureLabels('o/n', exec).created, ['building', 'to-look', 'handed-over', 'in-release']);
  assert.match(exec.calls[0], /--repo o\/n/);
  const creates = exec.calls.filter((call) => call.startsWith('gh label create'));
  assert.equal(creates.length, 4);
  for (const call of creates) {
    assert.match(call, /--repo o\/n/);
    assert.match(call, /--color [0-9a-f]{6}/);
    assert.match(call, /--description \S/);
  }
  assert.equal(exec.calls.some((call) => /label (delete|edit)/.test(call)), false);
});

test('in-release is described as merged and not shipped yet, since ensure never rewrites a label', () => {
  const exec = fakeExec({ 'gh label list': '[]', 'gh label create': '' });
  ensureLabels('o/n', exec);
  const create = exec.calls.find((call) => call.startsWith('gh label create in-release'));
  assert.ok(create.includes('--description Merged into the next release, not shipped yet'), create);
  assert.doesNotMatch(create, /[Ss]hipped in/);
});

test('ensureLabels creates nothing when all five exist', () => {
  const exec = fakeExec({ 'gh label list': JSON.stringify(STATUS_LABELS.map((name) => ({ name }))) });
  assert.deepEqual(ensureLabels('o/n', exec).created, []);
  assert.equal(exec.calls.length, 1);
});

test('ensureLabels lets a gh failure through', () => {
  const exec = fakeExec({ 'gh label list': new Error('gh label list failed: HTTP 404') });
  assert.throws(() => ensureLabels('o/n', exec), /HTTP 404/);
});

test('setStatus adds one and removes the other four in one call', () => {
  const exec = fakeExec({ 'gh issue edit': '' });
  setStatus('o/n', 143, 'to-look', exec);
  assert.equal(exec.calls.length, 1);
  assert.match(exec.calls[0], /^gh issue edit 143 --repo o\/n /);
  assert.match(exec.calls[0], /--add-label to-look/);
  assert.match(exec.calls[0], /--remove-label planned,building,handed-over,in-release/);
});

test('setStatus refuses a label that is not a status', () => {
  const exec = fakeExec({ 'gh issue edit': '' });
  assert.throws(() => setStatus('o/n', 143, 'bug', exec), /not a status/);
  assert.equal(exec.calls.length, 0);
});

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the command line refuses bad arguments before calling gh', () => {
  for (const [args, message] of [
    [['ensure'], /--repo/],
    [['set', '143', 'to-look'], /--repo/],
    [['rename', '--repo', 'o/n'], /ensure or set/],
    [[], /ensure or set/],
    [['set', '143', 'bug', '--repo', 'o/n'], /not a status/],
    [['set', 'abc', 'to-look', '--repo', 'o/n'], /issue number/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
    assert.equal(result.stdout, '');
  }
});
