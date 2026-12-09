import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  branchName,
  issueOfBranch,
  managerTitle,
  releaseBranch,
  sessionTitle,
  slug,
} from '../plugins/devkit/scripts/lib/names.mjs';

test('slug lower-cases, drops a trailing (#n), joins words with hyphens and keeps the first few', () => {
  assert.equal(slug('Work in hand: internal landing page (#143)'), 'work-in-hand-internal-landing');
  assert.equal(slug('Fix   the --- Login!!', 2), 'fix-the');
  assert.equal(slug('  Already short  '), 'already-short');
});

test('branchName is kind/issue-few-words', () => {
  assert.equal(branchName('feat', 143, 'Work in hand: internal landing page (#143)'), 'feat/143-work-in-hand-internal-landing');
  assert.equal(branchName('fix', 7, 'Broken push guard'), 'fix/7-broken-push-guard');
  assert.equal(branchName('chore', 9, 'Tidy'), 'chore/9-tidy');
});

test('sessionTitle is #issue title, at most 60 characters', () => {
  assert.equal(sessionTitle(143, 'Work in hand'), '#143 Work in hand');
  const long = sessionTitle(12, 'A very long title that goes on and on well past the sixty character limit');
  assert.ok(long.length <= 60, `"${long}" is ${long.length} characters`);
  assert.ok(long.startsWith('#12 A very long title'));
});

test('release branch and release manager title', () => {
  assert.equal(releaseBranch('v0.47.0'), 'release/v0.47.0');
  assert.equal(managerTitle('v0.47.0'), 'Release manager (v0.47.0)');
});

test('issueOfBranch finds the issue in a branch name, or null', () => {
  assert.equal(issueOfBranch('feat/143-work-in-hand'), 143);
  assert.equal(issueOfBranch('claude/feat-143-work-in-hand-6fdd2c'), 143);
  assert.equal(issueOfBranch('fix/8-guard'), 8);
  assert.equal(issueOfBranch('main'), null);
  assert.equal(issueOfBranch('release/v0.47.0'), null);
});
