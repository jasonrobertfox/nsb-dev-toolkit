import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answeredIssues, checkOwnIssues, closingWords } from '../plugins/devkit/scripts/lib/own-issue.mjs';
import { tempRepo } from './helpers.mjs';

// The own-issue check: every commit a branch brings reports only the issues the branch answers.

/** A repo on main with a branch `feat/12-bills` cut from it, and a commit helper on that branch. */
function branchRepo() {
  const repo = tempRepo();
  repo.git('checkout', '-q', '-b', 'feat/12-bills');
  let n = 0;
  const commit = (message) => {
    n += 1;
    writeFileSync(join(repo.dir, `file-${n}.txt`), `${n}\n`);
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', message);
    return repo.git('rev-parse', '--short', 'HEAD');
  };
  return { ...repo, commit };
}

test('the issues a branch answers: its board entry\'s, else the number in its name', () => {
  assert.deepEqual(answeredIssues('feat/12-bills', { issues: [12, 13] }), [12, 13]);
  assert.deepEqual(answeredIssues('feat/12-bills', null), [12]);
  assert.deepEqual(answeredIssues('feat/12-bills', { issues: [] }), [12]);
  assert.deepEqual(answeredIssues('claude/feat-40-x-1a2b', undefined), [40]);
  assert.deepEqual(answeredIssues('scratch', null), []);
});

test('commits that report only the branch\'s issues pass, and come back oldest first', () => {
  const r = branchRepo();
  r.commit('The bills list.\n\nReports: #12');
  r.commit('The due dates.\n\nReports: #12, #13');
  const commits = checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [12, 13], 'nothing was pushed');
  assert.deepEqual(commits.map((c) => c.subject), ['The bills list.', 'The due dates.']);
});

test('a commit reporting an issue the branch does not answer is refused, naming the commit, the issue and the fix', () => {
  const r = branchRepo();
  r.commit('The bills list.\n\nReports: #12');
  const stray = r.commit('A fix for the menu.\n\nReports: #30');
  assert.throws(() => checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [12], 'nothing was pushed'), (err) => {
    assert.match(err.message, /^nothing was pushed/);
    assert.ok(err.message.includes(`${stray} "A fix for the menu."`), err.message);
    assert.match(err.message, /reports #30, which this branch does not answer \(it answers #12\)/);
    assert.match(err.message, /move that work to its own branch/);
    assert.doesNotMatch(err.message, /The bills list/);
    return true;
  });
});

test('a branch that answers no issue says so for the issue a commit reports', () => {
  const r = branchRepo();
  r.commit('The bills list.\n\nReports: #12');
  assert.throws(() => checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [], 'nothing was merged'),
    /nothing was merged: .*reports #12, which this branch does not answer \(it answers none\)/s);
});

test('a commit with no Reports line, or with closing words, is refused, saying how to fix it', () => {
  const r = branchRepo();
  const bare = r.commit('The bills list.');
  const closes = r.commit('The due dates.\n\nFixes #12\nReports: #12');
  assert.throws(() => checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [12], 'nothing was pushed'), (err) => {
    assert.ok(err.message.includes(`${bare} "The bills list.": it has no line of its own Reports: #n`), err.message);
    assert.ok(err.message.includes(`${closes} "The due dates.": it uses one of GitHub's closing words`), err.message);
    assert.match(err.message, /git commit --amend/);
    return true;
  });
  assert.equal(closingWords('Closes #3'), true);
  assert.equal(closingWords('resolved #3'), true);
  assert.equal(closingWords('The fix for #3.\n\nReports: #3'), false);
});

test('a merge commit is skipped: it needs no Reports line of its own', () => {
  const r = branchRepo();
  r.commit('The bills list.\n\nReports: #12');
  r.git('checkout', '-q', 'main');
  writeFileSync(join(r.dir, 'base.txt'), 'base\n');
  r.git('add', '-A');
  r.git('commit', '-q', '-m', 'Base work.\n\nReports: #2');
  r.git('checkout', '-q', 'feat/12-bills');
  r.git('merge', '-q', '--no-edit', 'main');
  const commits = checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [12], 'nothing was pushed');
  assert.deepEqual(commits.map((c) => c.subject), ['The bills list.']);
});

test('no commits in the range gives none, and no refusal', () => {
  const r = branchRepo();
  assert.deepEqual(checkOwnIssues((...args) => r.git(...args), 'main..HEAD', [12], 'nothing was pushed'), []);
});

test('what is pushed is done: commits reachable from pushed come back unchecked, and only those after it are checked (#89)', () => {
  const r = branchRepo();
  const old = r.commit(`${'An old first line written before the limit came in, '.repeat(3).trim()}.\n\nReports: #30`);
  const pushed = r.git('rev-parse', 'HEAD');
  const due = r.commit('The due dates.\n\nReports: #12');
  const git = (...args) => r.git(...args);
  const commits = checkOwnIssues(git, 'main..HEAD', [12], 'nothing was pushed', { pushed });
  assert.deepEqual(commits.map((c) => c.sha), [old, due]);

  const bare = r.commit('The menu.');
  assert.throws(() => checkOwnIssues(git, 'main..HEAD', [12], 'nothing was pushed', { pushed }), (err) => {
    assert.ok(err.message.includes(`${bare} "The menu."`), err.message);
    assert.ok(!err.message.includes(old), err.message);
    return true;
  });
});
