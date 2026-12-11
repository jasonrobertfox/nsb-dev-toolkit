import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doneIds, lanesOf, planTasks } from '../plugins/devkit/scripts/lib/lanes.mjs';

const FENCE = '```';

/** A plan's text from its lines. */
const plan = (...lines) => lines.join('\n');

test('planTasks: three named lanes in the order their first task appears, each task in plan order', () => {
  const text = plan(
    '# A plan', '', '## Global Constraints', '- none', '',
    '### Task 1: First', '', '**Lane:** A', '', '- [ ] a step',
    '### Task 2: Second', '**Lane:** B',
    '### Task 3: Third', '**Lane:** A',
    '### Task 4: Fourth', '**Lane:** C',
    '### Task 5: Fifth', '**Lane:** B',
  );
  assert.deepEqual(planTasks(text), [
    { id: '1', lane: 'A' }, { id: '2', lane: 'B' }, { id: '3', lane: 'A' }, { id: '4', lane: 'C' }, { id: '5', lane: 'B' },
  ]);
});

test('planTasks: a plan with no lane lines has every task in the unnamed lane', () => {
  assert.deepEqual(planTasks(plan('### Task 1: One', 'text', '### Task 2: Two')), [
    { id: '1', lane: null }, { id: '2', lane: null },
  ]);
  assert.deepEqual(planTasks(''), []);
  assert.deepEqual(planTasks('# Just a title\n\nNo tasks.'), []);
});

test('planTasks: headings of any depth, ids like 2.1 and 6b; "## Task Overview" is not a task', () => {
  const text = plan('## Task Overview', '## Task 1', '# Task 2.1: dotted', '#### Task 6b: lettered', '### Task notes', '##Task 9');
  assert.deepEqual(planTasks(text).map((t) => t.id), ['1', '2.1', '6b']);
});

test('planTasks: a deeper Task heading extending the one above is part of it', () => {
  assert.deepEqual(planTasks(plan('### Task 7: Seven', '#### Task 7a: part', '**Lane:** Deep', '### Task 8')), [
    { id: '7', lane: 'Deep' }, { id: '8', lane: null },
  ]);
  // At the same depth it is a task of its own; deeper but not extending it, too.
  assert.deepEqual(planTasks(plan('### Task 7', '### Task 7a', '#### Task 8')).map((t) => t.id), ['7', '7a', '8']);
  // Task 1 does not take Task 10 or 1x as part of it unless the id extends it with a letter or a dot.
  assert.deepEqual(planTasks(plan('### Task 1', '#### Task 1.2', '#### Task 10')).map((t) => t.id), ['1', '10']);
});

test('planTasks: a Task heading or a Lane line inside a code fence is not read', () => {
  const text = plan(
    '### Task 1: Real', FENCE, '**Lane:** Quoted', '### Task 9: quoted', FENCE, '**Lane:** Real lane',
    '### Task 2: Also real', `${FENCE}markdown`, '### Task 3: quoted too', FENCE,
  );
  assert.deepEqual(planTasks(text), [{ id: '1', lane: 'Real lane' }, { id: '2', lane: null }]);
});

test('planTasks: a lane name is folded to one line and cut to 80 with …; an empty Lane line is the unnamed lane', () => {
  const long = 'x'.repeat(100);
  const tasks = planTasks(plan('### Task 1', `**Lane:**   Panel \t card  `, '### Task 2', `**Lane:** ${long}`, '### Task 3', '**Lane:**   '));
  assert.equal(tasks[0].lane, 'Panel card');
  assert.equal(tasks[1].lane, `${'x'.repeat(79)}…`);
  assert.equal(tasks[2].lane, null);
  // The first Lane line of a task counts.
  assert.equal(planTasks(plan('### Task 1', '**Lane:** First', '**Lane:** Second'))[0].lane, 'First');
});

test('planTasks: Windows line endings read the same', () => {
  assert.deepEqual(planTasks('### Task 1: One\r\n**Lane:** A\r\n### Task 2\r\n'), [{ id: '1', lane: 'A' }, { id: '2', lane: null }]);
});

test('doneIds: only whole "Task <id>: complete" lines; Task 1 is not task 11; a cut last line counts nothing', () => {
  const ledger = [
    '# SDD ledger — plan: docs/superpowers/plans/p.md',
    'Task 1: complete (commits a..b, tests: node --test → pass)',
    'Task 11: complete (commits c..d)',
    'Task 2.1: complete',
    'Task 3: Ruling: something',
    '  Task 4: complete',
    'Task 5: comp',
  ].join('\r\n');
  assert.deepEqual([...doneIds(ledger)].sort(), ['1', '11', '2.1']);
  assert.deepEqual([...doneIds('')], []);
});

test('lanesOf: done, started and to do in plan order; a done task with a brief is done', () => {
  const tasks = [
    { id: '1', lane: 'A' }, { id: '2', lane: 'B' }, { id: '3', lane: 'A' }, { id: '4', lane: null }, { id: '5', lane: 'A' },
  ];
  assert.deepEqual(lanesOf(tasks, new Set(['1', '2']), new Set(['1', '3'])), [
    { name: 'A', tasks: ['done', 'started', 'todo'] },
    { name: 'B', tasks: ['done'] },
    { name: null, tasks: ['todo'] },
  ]);
  assert.deepEqual(lanesOf([], new Set(), new Set()), []);
});
