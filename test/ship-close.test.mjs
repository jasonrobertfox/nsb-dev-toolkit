import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { inTree, patchReady, releaseReady, shell } from './ship-helpers.mjs';

/** GitHub's issues, kept between ships: number → { state, labels, comments }. */
function github(issues, { fail = [] } = {}) {
  const calls = [];
  const exec = (cmd, args, opts) => {
    if (cmd !== 'gh') return run(cmd, args, opts);
    const key = `gh ${args.join(' ')}`;
    calls.push(key);
    if (fail.some((f) => key.startsWith(f))) throw new Error(`${key.split(' --')[0]} failed`);
    const [kind, action, id] = args;
    const issue = issues[id];
    if (kind !== 'issue') return '';
    if (action === 'view') return JSON.stringify({ title: `Issue ${id}`, state: issue.state, labels: issue.labels.map((name) => ({ name })) });
    if (action === 'close') {
      issue.state = 'CLOSED';
      issue.comments.push(args[args.indexOf('--comment') + 1]);
    }
    if (action === 'edit') issue.labels = issue.labels.filter((l) => l !== args[args.indexOf('--remove-label') + 1]);
    return '';
  };
  exec.calls = calls;
  return exec;
}
const issue = (state, ...labels) => ({ state, labels, comments: [] });
const release = (p, exec, more = {}) => ship(p.dir, p.data, { exec, runShell: shell(), runCheck: shell(), ...more });

test('a release closes the finished issues its commits name, and leaves partial and reopened ones open', () => {
  const p = releaseReady(); // its commits name #1 and #12
  inTree(p.tree, { 'due.txt': 'due\n' }, 'Half of the due date.\n\nPart of: #13');
  const issues = { 1: issue('OPEN', 'finished', 'bug'), 12: issue('OPEN', 'building'), 13: issue('OPEN') };
  const exec = github(issues);

  const first = release(p, exec);
  assert.deepEqual([first.closed, first.open], [[1], [12]]);
  assert.deepEqual(issues[1], { state: 'CLOSED', labels: ['bug'], comments: ['Shipped in v0.2.0.'] }, 'finished goes with the close, so a reopened issue starts unfinished');
  assert.deepEqual(issues[12], issue('OPEN', 'building'), 'partial: left alone, no comment');
  assert.deepEqual(issues[13], issue('OPEN'));
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue view 13')), false, 'Part of: is not Reports:');

  // #1 is reopened and worked on again, not done; #12 is completed.
  issues[1].state = 'OPEN';
  issues[12].labels = ['finished'];
  inTree(p.tree, { 'again.txt': 'again\n' }, 'More of the first.\n\nReports: #1');
  inTree(p.tree, { 'rest.txt': 'rest\n' }, 'The rest of the bills.\n\nReports: #12');
  const second = release(p, exec);
  assert.deepEqual([second.closed, second.open], [[12], [1]]);
  assert.deepEqual(issues[12].comments, ['Shipped in v0.3.0.']);
  assert.deepEqual(issues[1].comments, ['Shipped in v0.2.0.'], 'no second comment');

  // An issue already closed is not commented on again.
  inTree(p.tree, { 'tidy.txt': 'tidy\n' }, 'A tidy.\n\nReports: #12');
  const third = release(p, exec);
  assert.deepEqual([third.closed, third.open], [[], []]);
  assert.deepEqual(issues[12].comments, ['Shipped in v0.3.0.']);
});

test('an issue that cannot be read stays open, and the ship says so', () => {
  const p = releaseReady();
  const issues = { 1: issue('OPEN', 'finished'), 12: issue('OPEN', 'finished') };
  const done = release(p, github(issues, { fail: ['gh issue view 12'] }));
  assert.deepEqual(done.closed, [1]);
  assert.equal(issues[12].state, 'OPEN');
  assert.ok(done.problems.some((x) => /could not read #12, so it is left as it is/.test(x)), done.problems.join('\n'));
});

test('the dry run names what would close and what would stay open, and changes nothing', () => {
  const p = releaseReady();
  const issues = { 1: issue('OPEN', 'finished'), 12: issue('OPEN') };
  const exec = github(issues);
  const dry = release(p, exec, { dryRun: true });
  assert.deepEqual([dry.closed, dry.open], [[1], [12]]);
  assert.ok(exec.calls.every((c) => c.startsWith('gh issue view')), exec.calls.join('\n'));
});

test('a patch closes the issue it reports: it ships whole and never passes through develop to be marked finished', () => {
  const p = patchReady();
  const issues = { 14: issue('OPEN') };
  const done = release(p, github(issues), { branch: p.branch });
  assert.deepEqual([done.closed, done.open], [[14], []]);
  assert.equal(issues[14].state, 'CLOSED');
});
