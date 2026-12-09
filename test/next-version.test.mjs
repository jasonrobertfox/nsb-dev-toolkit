import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextVersion } from '../plugins/devkit/scripts/next-version.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'next-version.mjs',
);

test('a release is the next minor, a patch the next patch', () => {
  assert.equal(nextVersion(['v0.46.0', 'v0.45.0', 'feedback-assets'], 'release'), 'v0.47.0');
  assert.equal(nextVersion(['v0.46.0'], 'patch'), 'v0.46.1');
  assert.equal(nextVersion(['v0.46.1', 'v0.46.0'], 'release'), 'v0.47.0');
});

test('versions compare as numbers, not text', () => {
  assert.equal(nextVersion(['v0.9.2', 'v0.10.0'], 'release'), 'v0.11.0');
});

test('a tag without the v still counts', () => {
  assert.equal(nextVersion(['0.52.0'], 'release'), 'v0.53.0');
});

test('tags that are not full versions are ignored', () => {
  assert.equal(nextVersion(['v1.2', 'v1.2.3-rc1', 'feedback-assets', 'v0.3.0'], 'release'), 'v0.4.0');
  assert.equal(nextVersion(['v1.2', 'v1.2.3-rc1'], 'release'), 'v0.1.0');
});

test('the first version is v0.1.0, and there is nothing to patch', () => {
  assert.equal(nextVersion([], 'release'), 'v0.1.0');
  assert.throws(() => nextVersion([], 'patch'), /no version to patch/);
});

test('an unknown kind is refused', () => {
  assert.throws(() => nextVersion(['v0.1.0'], 'major'), /release or patch/);
});

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the command line prints the next version from the repo tags', () => {
  const tagged = tempRepo();
  tagged.git('tag', 'v0.3.0');
  const release = cli('release', '--cwd', tagged.dir);
  assert.equal(release.status, 0, release.stderr);
  assert.equal(release.stdout.trim(), 'v0.4.0');

  const bare = tempRepo();
  const first = cli('release', '--cwd', bare.dir);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout.trim(), 'v0.1.0');

  const patch = cli('patch', '--cwd', bare.dir);
  assert.notEqual(patch.status, 0);
  assert.match(patch.stderr, /no version to patch/);
  assert.equal(patch.stdout, '');
});
