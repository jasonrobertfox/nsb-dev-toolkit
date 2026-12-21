import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answeredIssues } from '../plugins/devkit/scripts/lib/own-issue.mjs';

test('the issues a branch answers: its board entry\'s, else the number in its name', () => {
  assert.deepEqual(answeredIssues('feat/12-bills', { issues: [12, 13] }), [12, 13]);
  assert.deepEqual(answeredIssues('feat/12-bills', null), [12]);
  assert.deepEqual(answeredIssues('feat/12-bills', { issues: [] }), [12]);
  assert.deepEqual(answeredIssues('claude/feat-40-x-1a2b', undefined), [40]);
  assert.deepEqual(answeredIssues('scratch', null), []);
});
