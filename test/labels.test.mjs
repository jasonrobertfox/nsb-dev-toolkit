import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RETIRED_LABELS, STATUS_LABELS, ensureLabels, setStatus } from '../plugins/devkit/scripts/labels.mjs';
import { fakeExec } from './helpers.mjs';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'labels.mjs',
);

test('the four status labels, in order', () => {
  assert.deepEqual(STATUS_LABELS, ['planned', 'building', 'to-look', 'finished']);
});

test('the old labels and the status each becomes', () => {
  assert.deepEqual(RETIRED_LABELS, { 'handed-over': 'building', 'in-release': 'finished' });
  assert.ok(Object.isFrozen(RETIRED_LABELS));
});

test('ensureLabels creates only what is missing', () => {
  const exec = fakeExec({ 'gh label list': JSON.stringify([{ name: 'planned' }, { name: 'bug' }]), 'gh label create': '' });
  assert.deepEqual(ensureLabels('o/n', exec), { created: ['building', 'to-look', 'finished'], moved: [], removed: [] });
  assert.match(exec.calls[0], /--repo o\/n/);
  const creates = exec.calls.filter((call) => call.startsWith('gh label create'));
  assert.equal(creates.length, 3);
  for (const call of creates) {
    assert.match(call, /--repo o\/n/);
    assert.match(call, /--color [0-9a-f]{6}/);
    assert.match(call, /--description \S/);
  }
  assert.equal(exec.calls.some((call) => /label (delete|edit)|issue/.test(call)), false);
});

test('finished is described as on develop and not shipped yet', () => {
  const exec = fakeExec({ 'gh label list': '[]', 'gh label create': '' });
  ensureLabels('o/n', exec);
  const create = exec.calls.find((call) => call.startsWith('gh label create finished'));
  assert.ok(create.includes('--description On develop, in the next release; not shipped yet'), create);
});

test('ensure renames in-release to finished when finished is missing, so its issues keep it', () => {
  const exec = fakeExec({
    'gh label list': JSON.stringify(['planned', 'building', 'to-look', 'in-release'].map((name) => ({ name }))),
    'gh label edit': '',
  });
  assert.deepEqual(ensureLabels('o/n', exec), { created: [], moved: [], removed: ['in-release'] });
  assert.equal(exec.calls.length, 2);
  assert.match(exec.calls[1], /^gh label edit in-release --repo o\/n --name finished --color [0-9a-f]{6} --description On develop/);
});

test('ensure moves open handed-over issues to building and deletes that label; to-look is left alone', () => {
  const exec = fakeExec({
    'gh label list': JSON.stringify(['planned', 'building', 'to-look', 'finished', 'handed-over'].map((name) => ({ name }))),
    'gh issue list --label handed-over': JSON.stringify([{ number: 4 }, { number: 7 }]),
    'gh issue edit': '',
    'gh label delete': '',
  });
  assert.deepEqual(ensureLabels('o/n', exec), { created: [], moved: [4, 7], removed: ['handed-over'] });
  assert.match(exec.calls[1], /^gh issue list --label handed-over --repo o\/n --state open --json number --limit 1000$/);
  assert.match(exec.calls[2], /^gh issue edit 4 --repo o\/n --add-label building --remove-label planned,to-look,finished,handed-over,in-release$/);
  assert.match(exec.calls[3], /^gh issue edit 7 /);
  assert.equal(exec.calls[4], 'gh label delete handed-over --repo o/n --yes');
  assert.equal(exec.calls.length, 5);
});

test('ensure with both in-release and finished moves in-release issues to finished and deletes in-release', () => {
  const exec = fakeExec({
    'gh label list': JSON.stringify(['planned', 'building', 'to-look', 'finished', 'in-release'].map((name) => ({ name }))),
    'gh issue list --label in-release': JSON.stringify([{ number: 9 }]),
    'gh issue edit': '',
    'gh label delete': '',
  });
  assert.deepEqual(ensureLabels('o/n', exec), { created: [], moved: [9], removed: ['in-release'] });
  assert.match(exec.calls[2], /^gh issue edit 9 --repo o\/n --add-label finished /);
  assert.equal(exec.calls[3], 'gh label delete in-release --repo o/n --yes');
  assert.equal(exec.calls.some((call) => call.startsWith('gh label edit')), false);
});

test('ensure run twice changes nothing the second time', () => {
  const exec = fakeExec({ 'gh label list': JSON.stringify([...STATUS_LABELS, 'bug'].map((name) => ({ name }))) });
  assert.deepEqual(ensureLabels('o/n', exec), { created: [], moved: [], removed: [] });
  assert.equal(exec.calls.length, 1);
});

test('ensureLabels lets a gh failure through', () => {
  const exec = fakeExec({ 'gh label list': new Error('gh label list failed: HTTP 404') });
  assert.throws(() => ensureLabels('o/n', exec), /HTTP 404/);
});

test('setStatus adds one and removes every other status and old label in one call', () => {
  const exec = fakeExec({ 'gh issue edit': '' });
  setStatus('o/n', 143, 'to-look', exec);
  assert.equal(exec.calls.length, 1);
  assert.match(exec.calls[0], /^gh issue edit 143 --repo o\/n /);
  assert.match(exec.calls[0], /--add-label to-look/);
  assert.match(exec.calls[0], /--remove-label planned,building,finished,handed-over,in-release$/);
});

test('setStatus refuses a label that is not a status, an old one too', () => {
  const exec = fakeExec({ 'gh issue edit': '' });
  assert.throws(() => setStatus('o/n', 143, 'bug', exec), /not a status/);
  assert.throws(() => setStatus('o/n', 143, 'handed-over', exec), /not a status/);
  assert.throws(() => setStatus('o/n', 143, 'in-release', exec), /not a status/);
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
