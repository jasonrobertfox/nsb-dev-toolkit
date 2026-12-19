import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as names from '../plugins/devkit/scripts/lib/names.mjs';

const { acronymOf, architectTitle, branchName, builderTitle, issueOfBranch, slug } = names;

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

test('no name nothing uses: no bare session title and no release branch', () => {
  assert.equal('sessionTitle' in names, false);
  assert.equal('releaseBranch' in names, false);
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

test('the Architect and a builder are titled by role and acronym', () => {
  assert.equal(architectTitle('Devkit', 'v0.10.0'), 'Devkit Architect · RC v0.10.0');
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
