import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseName, baseRef, finishedRefs } from '../plugins/devkit/scripts/lib/base.mjs';

const has = (...refs) => (ref) => refs.includes(ref);
const plain = { main: 'main', develop: null, production: null };
const managed = { main: 'main', develop: 'develop', production: null };

test('baseName: develop where the project names one, else main', () => {
  assert.equal(baseName(plain), 'main');
  assert.equal(baseName(managed), 'develop');
  assert.equal(baseName({ main: 'trunk', develop: null }), 'trunk');
  assert.equal(baseName({ main: 'trunk' }), 'trunk', 'branches as read before develop existed');
});

test('baseRef: origin\'s develop, else origin\'s main, else the local main', () => {
  const all = has('refs/remotes/origin/develop', 'refs/remotes/origin/main', 'refs/heads/main', 'refs/heads/develop');
  assert.equal(baseRef(all, managed), 'refs/remotes/origin/develop');
  assert.equal(baseRef(all, plain), 'refs/remotes/origin/main', 'a project with no develop ignores a develop branch');
  assert.equal(baseRef(has('refs/remotes/origin/main', 'refs/heads/develop'), managed), 'refs/remotes/origin/main',
    'develop named but not on origin yet: origin\'s main, never the local develop');
  assert.equal(baseRef(has('refs/heads/main'), managed), 'refs/heads/main');
  assert.equal(baseRef(has(), managed), null);
});

test('finishedRefs: every ref finished work can be in', () => {
  assert.deepEqual(finishedRefs(has('refs/remotes/origin/develop', 'refs/remotes/origin/main', 'refs/heads/main'), managed),
    ['refs/remotes/origin/develop', 'refs/remotes/origin/main']);
  assert.deepEqual(finishedRefs(has('refs/remotes/origin/develop', 'refs/remotes/origin/main'), plain), ['refs/remotes/origin/main']);
  assert.deepEqual(finishedRefs(has('refs/heads/main', 'refs/heads/develop'), managed), ['refs/heads/main'], 'no origin: the local main only');
  assert.deepEqual(finishedRefs(has(), managed), []);
});
