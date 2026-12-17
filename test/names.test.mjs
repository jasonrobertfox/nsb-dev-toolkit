import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acronymOf,
  architectTitle,
  branchName,
  builderTitle,
  integratorTitle,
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

test('acronymOf takes the initials, small words left out, upper case', () => {
  for (const [project, acronym] of [
    ['Example Project', 'EP'],
    ['The Lord of the Rings', 'LR'],
    ['nsb-dev-toolkit', 'NDT'],
    ['Tools for an Office', 'TO'],
    ['project 2 build', 'P2B'],
    ['The Of', 'TO'],
    ['élan vital', 'ÉV'],
  ]) {
    assert.equal(acronymOf(project), acronym, project);
  }
});

test('the Architect, a builder and the Integrator are titled by role and acronym', () => {
  assert.equal(architectTitle('Devkit', 'v0.10.0'), 'Devkit Architect · RC v0.10.0');
  assert.equal(integratorTitle('Devkit', 'v0.10.0'), 'Devkit Integrator · v0.10.0');
  assert.equal(builderTitle('ABC', 12, '  topic  '), 'ABC Builder #12 · topic');
});

test('a builder title is at most 60 characters, cut at a word, its role part kept', () => {
  const long = builderTitle('ABC', 12, 'a very long topic that goes on and on well past the sixty character limit');
  assert.ok(long.length <= 60, `"${long}" is ${long.length} characters`);
  assert.ok(long.startsWith('ABC Builder #12 · a very long topic'), long);
  assert.ok(!long.endsWith(' '));
  assert.match('a very long topic that goes on and on well past the sixty character limit', new RegExp(`^${long.slice('ABC Builder #12 · '.length)}( |$)`), 'cut at a word');
  const oneWord = builderTitle('ABC', 12, 'x'.repeat(80));
  assert.equal(oneWord.length, 60);
  assert.ok(oneWord.startsWith('ABC Builder #12 · xxx'));
});
