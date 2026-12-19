import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST_LINE_MAX, messageFaults } from '../plugins/devkit/hooks/commit-msg.mjs';
import { closingWords } from '../plugins/devkit/scripts/lib/own-issue.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { project } from './helpers.mjs';

const HOOK = fileURLToPath(new URL('../plugins/devkit/hooks/commit-msg.mjs', import.meta.url));

test('the hook imports nothing from the toolkit: it is copied into a hooks folder and runs from there', () => {
  assert.doesNotMatch(readFileSync(HOOK, 'utf8'), /from '\.\.?\//);
});

test('one plain sentence on the first line, a blank line, then its own Reports: #n line, passes', () => {
  assert.deepEqual(messageFaults('The bar is drawn in amber.\n\nReports: #48'), []);
  assert.deepEqual(messageFaults('The bar is drawn in amber.\n\nWhy, in a paragraph.\n\nReports: #48, #49\n\nCo-Authored-By: A <a@b.c>\n'), []);
});

test('each way a message leaves the form is named', () => {
  assert.deepEqual(messageFaults('The bar is drawn in amber.'), ['it has no line of its own Reports: #n']);
  assert.deepEqual(messageFaults('Fix the bar\n\nReports: #48'), ['its first line is not one plain sentence ending in a full stop']);
  assert.deepEqual(messageFaults('The bar is drawn in amber.\nAnd more.\n\nReports: #48'), ['its sentence runs onto a second line: keep it to the first line, then a blank line']);
  assert.deepEqual(messageFaults('The bar is drawn in amber, which fixes #48.\n\nReports: #48'), ["it uses one of GitHub's closing words"]);
  const long = `${'A'.repeat(FIRST_LINE_MAX)}.\n\nReports: #48`;
  assert.deepEqual(messageFaults(long), [`its first line is ${FIRST_LINE_MAX + 1} characters, past ${FIRST_LINE_MAX}: say it shorter`]);
  assert.equal(FIRST_LINE_MAX, 100);
  assert.deepEqual(messageFaults('Reports: #48'), ['its first line is not one plain sentence ending in a full stop']);
});

const REVERT = "it is git's revert message with no line of its own Reports: #n: add one; git revert runs no commit-msg hook, so write it by hand "
  + '(git revert --no-commit, then git commit), never git revert --no-edit';

test("git's revert message passes once it has its own Reports: #n line; without one the refusal says how to word it", () => {
  const revert = 'Revert "The bar is drawn in amber."\n\nThis reverts commit 1234567.';
  assert.deepEqual(messageFaults(`${revert}\n\nReports: #48`), []);
  assert.deepEqual(messageFaults(revert), [
    REVERT,
  ]);
  assert.deepEqual(messageFaults('Reapply "The bar is drawn in amber."\n\nReports: #48'), []);
  assert.deepEqual(messageFaults(`Revert "${'A'.repeat(FIRST_LINE_MAX - 1)}."\n\nReports: #48`), [], 'the length is the reverted sentence\'s, held when it was made');
  assert.deepEqual(messageFaults('Revert "wip"\n\nReports: #48'), ['its first line is not one plain sentence ending in a full stop']);
});

test('a fixup! or squash! commit is refused, saying what to do instead', () => {
  const why = 'it is a fixup! or squash! commit, which leaves the form: amend the commit it fixes (git commit --amend for the last, a rebase for older ones), or write a commit of its own in the form';
  assert.deepEqual(messageFaults('fixup! The bar is drawn in amber.\n\nReports: #48'), [why]);
  assert.deepEqual(messageFaults('squash! The bar is drawn in amber.'), [why]);
});

test("the own-issue check's closing words are the hook's: one place for the rule", () => {
  assert.equal(closingWords('closes #4'), true);
  assert.equal(closingWords('Reports: #4'), false);
});

/** `git <args>` in `cwd`; its error output, or '' when it went through. */
function git(cwd, ...args) {
  try {
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe', windowsHide: true });
    return '';
  } catch (err) {
    return String(err.stderr ?? err.message);
  }
}

test('installed, it refuses a commit that leaves the form, saying why, and lets one in the form and a merge commit through', () => {
  const p = project();
  install(p.dir);
  assert.match(git(p.dir, 'commit', '--allow-empty', '-m', 'wip'), /devkit: this commit message[\s\S]*not one plain sentence[\s\S]*no line of its own Reports/);
  assert.equal(git(p.dir, 'commit', '--allow-empty', '-m', 'The bar is drawn in amber.\n\nReports: #48'), '');
  p.git('switch', '-q', '-c', 'side');
  assert.equal(git(p.dir, 'commit', '--allow-empty', '-m', 'Side work.\n\nReports: #49'), '');
  p.git('switch', '-q', 'main');
  assert.equal(git(p.dir, 'merge', '--no-ff', '-m', 'main takes side', 'side'), '', 'a merge commit passes');
  // A revert written by hand: git's message is refused until it has its own Reports line.
  writeFileSync(join(p.dir, 'bar.txt'), 'amber\n');
  p.git('add', 'bar.txt');
  p.git('commit', '-q', '-m', 'The bar is drawn in amber.\n\nReports: #49');
  p.git('revert', '--no-commit', 'HEAD');
  const reverts = `Revert "The bar is drawn in amber."\n\nThis reverts commit ${p.git('rev-parse', '--short', 'HEAD')}.`;
  assert.match(git(p.dir, 'commit', '-m', reverts), /revert message with no line of its own Reports: #n/);
  assert.equal(git(p.dir, 'commit', '-m', `${reverts}\n\nReports: #49`), '');
});
