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

test('the label descriptions say what the standard says, and ensure brings an old one up to date', () => {
  const exec = fakeExec({ 'gh label list': '[]', 'gh label create': '' });
  ensureLabels('o/n', exec);
  const described = (name) => exec.calls.find((call) => call.startsWith(`gh label create ${name} `));
  assert.ok(described('planned').includes("--description Taken into a release's planning; not started yet"), described('planned'));
  assert.ok(described('building').includes('--description Being built on its branch'), described('building'));
  assert.ok(described('to-look').includes('--description Waiting on Jason to look: a plan, a prototype or a screen'), described('to-look'));
  assert.ok(described('finished').includes('--description On develop and checked; ships with the next release'), described('finished'));
  const old = fakeExec({
    'gh label list': JSON.stringify([
      { name: 'planned', description: 'Planned: not started yet' },
      { name: 'building', description: 'Being built on its branch' },
    ]),
    'gh label create': '', 'gh label edit': '',
  });
  ensureLabels('o/n', old);
  assert.deepEqual(old.calls.filter((c) => c.startsWith('gh label edit')),
    ["gh label edit planned --repo o/n --description Taken into a release's planning; not started yet"]);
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

test('setStatus leaves out a label the repo does not have and goes again', () => {
  const calls = [];
  const exec = (cmd, args) => {
    const call = `${cmd} ${args.join(' ')}`;
    calls.push(call);
    const removing = args[args.indexOf('--remove-label') + 1]?.split(',') ?? [];
    const absent = ['handed-over', 'in-release'].find((label) => removing.includes(label));
    if (absent) throw new Error(`gh issue edit failed: failed to update https://github.com/o/n/issues/7: '${absent}' not found`);
    return '';
  };
  setStatus('o/n', 7, 'building', exec);
  assert.equal(calls.length, 3);
  assert.equal(calls[2], 'gh issue edit 7 --repo o/n --add-label building --remove-label planned,to-look,finished');
});

test('setStatus still fails when the status itself is not a label of the repo', () => {
  const exec = () => {
    throw new Error("gh issue edit failed: 'finished' not found");
  };
  assert.throws(() => setStatus('o/n', 7, 'finished', exec), /'finished' not found/);
});

const { classifyIssue, classificationOf } = await import('../plugins/devkit/scripts/labels.mjs');
const labels = (...names) => names.map((name) => ({ name }));

test('one valid type and area are independent of workflow labels, including an unprefixed bug', () => {
  assert.deepEqual(classificationOf(labels('bug', 'building', 'area:Editing', 'type:UX improvement')), {
    type: 'UX improvement', area: 'Editing', classificationProblems: [],
  });
  assert.deepEqual(classificationOf(labels('type:feat', 'area:  ')).classificationProblems, ['invalid type', 'invalid area']);
  assert.deepEqual(classificationOf(labels('type:bug', 'type:feature', 'area:One', 'area:Two')), {
    type: null, area: null, classificationProblems: ['multiple type labels', 'multiple area labels'],
  });
  assert.deepEqual(classificationOf(labels('bug', 'feature', 'feedback')).classificationProblems, ['missing type', 'missing area']);
});

test('the editor workflow and model use one area, and another agent picking them up writes nothing', () => {
  const issues = new Map([[12, ['planned', 'feedback']], [15, ['building']]]);
  const repoLabels = new Set(['area:Editor', 'planned', 'feedback', 'building']);
  const writes = [];
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh');
    const [kind, action, id] = args;
    const current = issues.get(Number(id));
    if (kind === 'issue' && action === 'view') return JSON.stringify({ labels: labels(...current) });
    if (kind === 'label' && action === 'list') return JSON.stringify(labels(...repoLabels));
    writes.push(args);
    if (kind === 'label' && action === 'create') repoLabels.add(id);
    else if (kind === 'issue' && action === 'edit') {
      assert.ok(!args.includes('--remove-label'));
      current.push(...args[args.indexOf('--add-label') + 1].split(','));
    } else assert.fail(args);
    return '';
  };
  const pickUp = () => {
    classifyIssue('o/n', 12, 'UX improvement', 'editor', exec);
    classifyIssue('o/n', 15, 'architecture', 'Editor', exec);
  };
  pickUp();
  assert.deepEqual(issues.get(12), ['planned', 'feedback', 'type:UX improvement', 'area:Editor']);
  assert.deepEqual(issues.get(15), ['building', 'type:architecture', 'area:Editor']);
  assert.deepEqual(writes.filter(([kind]) => kind === 'label').map((a) => a[2]), ['type:UX improvement', 'type:architecture']);
  writes.length = 0;
  pickUp();
  assert.deepEqual(writes, []);
});

test('changed scope replaces only obsolete classifications and preserves existing label spelling', () => {
  const exec = fakeExec({
    'gh issue view 3': JSON.stringify({ labels: labels('building', 'external', 'type:bug', 'type:feature', 'area:Old') }),
    'gh label list': JSON.stringify(labels('Type: Validation', 'area:Old')),
    'gh label create': '', 'gh issue edit': '',
  });
  classifyIssue('o/n', 3, 'validation', 'File browser', exec);
  assert.equal(exec.calls.filter((c) => c.startsWith('gh label create')).length, 1);
  assert.match(exec.calls.find((c) => c.startsWith('gh label create')), /^gh label create area:File browser --repo o\/n /);
  assert.deepEqual(exec.calls.filter((c) => c.startsWith('gh issue edit')),
    ['gh issue edit 3 --repo o/n --add-label Type: Validation,area:File browser --remove-label type:bug,type:feature,area:Old']);
});

test('classification rejects branch kinds, empty areas and label-list injection before writing', () => {
  for (const [type, area] of [['feat', 'Editor'], ['fix', 'Editor'], ['chore', 'Editor'], ['feature', '  '], ['bug', 'Editor,finished']]) {
    const exec = fakeExec({});
    assert.throws(() => classifyIssue('o/n', 1, type, area, exec), /work type|area name/);
    assert.deepEqual(exec.calls, []);
  }
  assert.match(cli('classify', '7', 'feat', 'Editor', '--repo', 'o/n').stderr, /work type/);
});
