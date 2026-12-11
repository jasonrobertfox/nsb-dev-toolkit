import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { doneIds, lanesOf, planTasks, readLanes, worktreesOf } from '../plugins/devkit/scripts/lib/lanes.mjs';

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

const made = [];
process.on('exit', () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A new folder whose name holds a space, removed at exit. */
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'devkit lanes '));
  made.push(dir);
  return dir;
}

function put(dir, file, text) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}

const PLAN = plan('# P', '### Task 1', '**Lane:** Script', '### Task 2', '**Lane:** Panel', '### Task 3', '**Lane:** Script');
const LEDGER = '# SDD ledger — plan: docs/superpowers/plans/p.md\nTask 1: complete (commits a..b)\n';

/** A worktree with a plan inside it, as superpowers lays out its folder for it. */
function worktree({ planText = PLAN, ledger = LEDGER, briefs = ['1', '2'], name = 'p' } = {}) {
  const dir = folder();
  put(dir, `docs/superpowers/plans/${name}.md`, planText);
  put(dir, `.superpowers/sdd/${name}/plan-path`, `docs/superpowers/plans/${name}.md\n`);
  if (ledger !== null) put(dir, `.superpowers/sdd/${name}/progress.md`, ledger);
  for (const id of briefs) put(dir, `.superpowers/sdd/${name}/task-${id}-brief.md`, `### Task ${id}\n`);
  return dir;
}

test('readLanes: a plan inside the worktree, named relative, with done, started and to do', () => {
  assert.deepEqual(readLanes(worktree()), [
    { name: 'Script', tasks: ['done', 'todo'] },
    { name: 'Panel', tasks: ['started'] },
  ]);
});

test('readLanes: no progress.md yet: every task started or to do', () => {
  assert.deepEqual(readLanes(worktree({ ledger: null, briefs: ['1'] })), [
    { name: 'Script', tasks: ['started', 'todo'] },
    { name: 'Panel', tasks: ['todo'] },
  ]);
});

test('readLanes: no .superpowers folder, an empty one, a missing plan, a plan with no tasks: null', () => {
  assert.equal(readLanes(folder()), null);
  const empty = folder();
  mkdirSync(join(empty, '.superpowers', 'sdd'), { recursive: true });
  assert.equal(readLanes(empty), null);
  const gone = worktree();
  rmSync(join(gone, 'docs'), { recursive: true });
  assert.equal(readLanes(gone), null);
  assert.equal(readLanes(worktree({ planText: '# Nothing to do' })), null);
  assert.equal(readLanes(join(folder(), 'not there')), null);
});

test('readLanes: of two plan folders, the one whose progress.md changed last; with none, the plan changed last', () => {
  const dir = worktree({ name: 'old' });
  put(dir, 'docs/superpowers/plans/new.md', plan('### Task 1', '### Task 2'));
  put(dir, '.superpowers/sdd/new/plan-path', 'docs/superpowers/plans/new.md\n');
  put(dir, '.superpowers/sdd/new/progress.md', LEDGER);
  const at = (file, seconds) => utimesSync(join(dir, file), seconds, seconds);
  at('.superpowers/sdd/old/progress.md', 2_000_000_000);
  at('.superpowers/sdd/new/progress.md', 1_000_000_000);
  assert.equal(readLanes(dir).length, 2, 'the old plan, whose ledger changed last');
  at('.superpowers/sdd/new/progress.md', 2_100_000_000);
  assert.deepEqual(readLanes(dir), [{ name: null, tasks: ['done', 'todo'] }]);

  const fresh = worktree({ name: 'old', ledger: null });
  put(fresh, 'docs/superpowers/plans/new.md', plan('### Task 1'));
  put(fresh, '.superpowers/sdd/new/plan-path', 'docs/superpowers/plans/new.md\n');
  utimesSync(join(fresh, 'docs/superpowers/plans/old.md'), 1_000_000_000, 1_000_000_000);
  utimesSync(join(fresh, 'docs/superpowers/plans/new.md'), 2_000_000_000, 2_000_000_000);
  assert.deepEqual(readLanes(fresh), [{ name: null, tasks: ['todo'] }]);
});

test('readLanes: a plan outside the worktree named in Git Bash spelling, /c/…, is read', { skip: process.platform !== 'win32' }, () => {
  const outside = folder();
  put(outside, 'plan.md', PLAN);
  const dir = folder();
  const bash = join(outside, 'plan.md').replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
  put(dir, '.superpowers/sdd/plan/plan-path', `${bash}\n`);
  put(dir, '.superpowers/sdd/plan/progress.md', LEDGER);
  assert.deepEqual(readLanes(dir), [{ name: 'Script', tasks: ['done', 'todo'] }, { name: 'Panel', tasks: ['todo'] }]);
});

test('readLanes: a plan-path that names a folder, or that is a folder itself: null, never a throw', () => {
  const dir = worktree();
  put(dir, '.superpowers/sdd/p/plan-path', 'docs/superpowers/plans\n');
  assert.equal(readLanes(dir), null);
  const odd = worktree();
  rmSync(join(odd, '.superpowers/sdd/p/plan-path'));
  mkdirSync(join(odd, '.superpowers/sdd/p/plan-path'));
  assert.equal(readLanes(odd), null);
});

test('readLanes: a progress.md of unreadable bytes counts nothing done', () => {
  const dir = worktree({ ledger: null, briefs: [] });
  writeFileSync(join(dir, '.superpowers/sdd/p/progress.md'), Buffer.from([0xff, 0xfe, 0x00, 0x54, 0x61]));
  assert.deepEqual(readLanes(dir), [{ name: 'Script', tasks: ['todo', 'todo'] }, { name: 'Panel', tasks: ['todo'] }]);
});

test('worktreesOf: each branch to its folder; a detached or bare worktree is left out', () => {
  const porcelain = [
    'worktree C:/Software Development/repo', 'HEAD 1111111', 'branch refs/heads/main', '',
    'worktree C:/Software Development/repo/.claude/worktrees/feat-12-lanes', 'HEAD 2222222', 'branch refs/heads/feat/12-lanes', '',
    'worktree C:/elsewhere/detached', 'HEAD 3333333', 'detached', '',
    'worktree C:/elsewhere/bare', 'bare', '',
  ].join('\r\n');
  assert.deepEqual([...worktreesOf(porcelain)], [
    ['main', 'C:/Software Development/repo'],
    ['feat/12-lanes', 'C:/Software Development/repo/.claude/worktrees/feat-12-lanes'],
  ]);
  assert.deepEqual([...worktreesOf('')], []);
});
