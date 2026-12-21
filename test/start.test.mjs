import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import { start } from '../plugins/devkit/scripts/start.mjs';
import { project } from './helpers.mjs';

test('a defined change names its branch, prints its title and goes on the board for the panel', () => {
  const p = project();
  const tree = join(p.dir, '.claude', 'worktrees', 'brave-fox');
  p.git('worktree', 'add', '-q', '-b', 'claude/brave-fox', tree, 'origin/develop');
  const done = start(tree, { issue: 14, title: 'Totals add up', type: 'fix', session: 's1', data: p.data });
  assert.equal(done.branch, 'fix/14-totals-add-up');
  assert.equal(done.title, 'P #14 · Totals add up');
  assert.equal(run('git', ['branch', '--show-current'], { cwd: tree }), 'fix/14-totals-add-up');
  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.branch, 'fix/14-totals-add-up');
  assert.deepEqual(entry.issues, [14]);
  assert.equal(entry.state, 'building');
});

test('start refuses a missing issue, title or type, with a plain reason', () => {
  const p = project();
  assert.throws(() => start(p.dir, { issue: NaN, title: 'x', data: p.data }), /--issue/);
  assert.throws(() => start(p.dir, { issue: 3, title: ' ', data: p.data }), /--title/);
  assert.throws(() => start(p.dir, { issue: 3, title: 'x', type: 'bug', data: p.data }), /feat, fix or chore/);
});
