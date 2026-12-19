import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
});
