import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { finish } from '../plugins/devkit/scripts/finish.mjs';
import { readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { piece, project } from './helpers.mjs';
import { SCRIPT, github, handed, onDevelop, originHas } from './finish-helpers.mjs';

test('merges the branch\'s open pull request through GitHub, then labels its issues finished, drops it from the board and deletes its branch on GitHub', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const developBefore = originHas(p, 'refs/heads/develop');
  const head = w.git('rev-parse', 'HEAD');
  const exec = github(p, 'feat/12-bills');
  const done = finish(w.tree, p.data, { exec });
  assert.ok(exec.calls.includes(`gh pr view feat/12-bills --repo o/n --json number,state,isDraft,baseRefName,headRefName,headRefOid,title,url`), exec.calls.join('\n'));
  assert.ok(exec.calls.includes(`gh pr merge 7 --repo o/n --merge --match-head-commit ${head} --subject The bills list --body Reports: #12`), exec.calls.join('\n'));
  assert.deepEqual(done.pullRequest, { number: 7, title: 'The bills list', url: 'https://github.com/o/n/pull/7' });
  assert.deepEqual(done.finished, [12]);
  assert.deepEqual(done.problems, []);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
  assert.equal(run('git', ['rev-parse', 'refs/heads/develop^1'], { cwd: p.bare }), developBefore, 'GitHub made the merge: nothing pushed develop here');
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 12 --repo o/n --add-label finished')), exec.calls.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), [], 'off the board');
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch on GitHub is gone');
  assert.equal(existsSync(w.tree), true, 'the worktree is left for the app\'s archive and /devkit:cleanup');
  assert.equal(p.git('rev-parse', '--verify', '--quiet', 'refs/heads/feat/12-bills'), head, 'and the local branch');
});

test('a pull request named by its number is the one merged, and the body reports every issue the branch answers', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12, 13], message: 'Bills and dates.\n\nReports: #12, #13' });
  const exec = github(p, 'feat/12-bills', { pr: { number: 9 } });
  const done = finish(w.tree, p.data, { pr: 9, exec });
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr view 9 --repo o/n --json')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr merge 9 --repo o/n --merge') && c.endsWith('--body Reports: #12, #13')), exec.calls.join('\n'));
  assert.deepEqual(done.finished, [12, 13]);
});

for (const [name, pr, why] of [
  ['there is none', null, /no open pull request for feat\/12-bills.*hand-over\.mjs/s],
  ['it is merged already', { state: 'MERGED' }, /pull request #7 is merged already: its after-steps run with finish\.mjs --after-merge/],
  ['it is closed', { state: 'CLOSED' }, /pull request #7 is closed, not open/],
  ['it is a draft', { isDraft: true }, /pull request #7 is a draft.*gh pr ready 7/s],
  ['its base is not develop', { baseRefName: 'main' }, /pull request #7 goes into main, not develop/],
]) {
  test(`refuses before anything moves when ${name}`, () => {
    const p = project();
    const w = handed(p, 'feat/12-bills', { issues: [12] });
    const before = originHas(p, 'refs/heads/develop');
    const exec = github(p, 'feat/12-bills', { pr });
    assert.throws(() => finish(w.tree, p.data, { exec }), why);
    assert.equal(exec.calls.some((c) => c.startsWith('gh pr merge')), false);
    assert.equal(originHas(p, 'refs/heads/develop'), before);
    assert.equal(readWork(p.data, 'o/n')[0].state, 'handed-over');
  });
}

test('refuses a branch that is not what the pull request holds: a commit not pushed, a head GitHub has not seen, or uncommitted work', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const exec = github(p, 'feat/12-bills');

  writeFileSync(join(w.tree, 'loose.txt'), 'not committed\n');
  assert.throws(() => finish(w.tree, p.data, { exec }), /uncommitted changes/);
  w.git('add', '-A');
  w.git('commit', '-q', '-m', 'More.\n\nReports: #12');
  assert.throws(() => finish(w.tree, p.data, { exec }), /this checkout's HEAD is not the pull request's head.*push it, or hand it over again/s);

  const stale = github(p, 'feat/12-bills', { pr: { headRefOid: 'a'.repeat(40) } });
  w.git('push', '-q', 'origin', 'feat/12-bills');
  assert.throws(() => finish(w.tree, p.data, { exec: stale }), /origin\/feat\/12-bills is not the pull request's head/);
  assert.equal([...exec.calls, ...stale.calls].some((c) => c.startsWith('gh pr merge')), false);
});

test('the own-issue check runs on what the pull request brings: a commit reporting another issue is refused, naming it', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  writeFileSync(join(w.tree, 'menu.txt'), 'menu\n');
  w.git('add', '-A');
  w.git('commit', '-q', '-m', 'The menu fix.\n\nReports: #30');
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  const exec = github(p, 'feat/12-bills');
  assert.throws(() => finish(w.tree, p.data, { exec }),
    (err) => /^nothing was merged/.test(err.message) && err.message.includes('"The menu fix."')
      && /reports #30, which this branch does not answer \(it answers #12\): move that work to its own branch/.test(err.message));
  assert.equal(exec.calls.some((c) => c.startsWith('gh pr merge')), false);
});

test('a merge commit bringing develop into the branch is skipped by the check, and the branch merges', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const other = piece(p, 'feat/13-due', { issues: [13] });
  other.git('push', '-q', 'origin', 'HEAD:develop');
  w.git('fetch', '-q', 'origin');
  w.git('merge', '-q', '--no-edit', 'origin/develop');
  w.git('push', '-q', 'origin', 'feat/12-bills');
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.finished, [12]);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
});

test('refuses a patch, pointing to ship.mjs, and a project with no develop', () => {
  const p = project();
  const w = handed(p, 'fix/14-total', { base: 'main', issues: [14] });
  assert.throws(() => finish(w.tree, p.data, { exec: github(p, 'fix/14-total') }), /patch: its pull request goes into main, and it ships with ship\.mjs --branch fix\/14-total on Jason's yes/);

  const q = project({ develop: false });
  const v = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  assert.throws(() => finish(v.tree, q.data, { exec: github(q, 'feat/12-bills') }), /no develop branch: run refresh\.mjs --pr, which makes it/);
});

test('after the merge each failure is a problem line, never an error: the label and the branch on GitHub', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const exec = github(p, 'feat/12-bills', { fail: ['gh issue edit'] });
  const realPush = exec;
  const done = finish(w.tree, p.data, {
    exec: (cmd, args, opts) => {
      if (cmd === 'git' && args[0] === 'push' && args.includes('--delete')) throw new Error('remote refused');
      return realPush(cmd, args, opts);
    },
  });
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
  assert.ok(done.problems.some((x) => /could not label #12 finished/.test(x)), done.problems.join('\n'));
  assert.ok(done.problems.some((x) => /could not delete feat\/12-bills on GitHub: remote refused/.test(x)), done.problems.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('with the push guard\'s git hook in the clone, a work session merges its own pull request and deletes its branch', () => {
  const p = project();
  install(p.dir);
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.finished, [12]);
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch deleted through the push guard\'s hook');
});

test('the command line takes the number, knows no --as, and refuses a branch name', () => {
  const q = project({ develop: false });
  const w = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', w.tree, '--data', q.data], { encoding: 'utf8' });
  const number = cli('7');
  assert.equal(number.status, 1);
  assert.match(number.stderr, /no develop branch/);
  const asGiven = cli('7', '--as', 'someone');
  assert.equal(asGiven.status, 1);
  assert.match(asGiven.stderr, /"--as" is not an option/);
  const named = cli('feat/12-bills');
  assert.equal(named.status, 1);
  assert.match(named.stderr, /the pull request's number/);
});
