#!/usr/bin/env node
// The next version from a repo's tags.
// Usage: node next-version.mjs release|patch --cwd <dir>

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './lib/run.mjs';

const VERSION_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;

/**
 * The next version after the highest version tag: a release is the next
 * minor, a patch the next patch. Tags that are not `vX.Y.Z` (or `X.Y.Z`) are
 * ignored. With no version tag, a release is `v0.1.0` and a patch an error.
 * @param {string[]} tags
 * @param {'release' | 'patch'} kind
 * @returns {string}
 */
export function nextVersion(tags, kind) {
  if (kind !== 'release' && kind !== 'patch') {
    throw new Error(`the kind must be release or patch, not "${kind}"`);
  }
  const versions = tags
    .map((tag) => VERSION_TAG.exec(tag.trim()))
    .filter(Boolean)
    .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  const latest = versions[0];
  if (!latest) {
    if (kind === 'patch') throw new Error('no version to patch: the repo has no version tag');
    return 'v0.1.0';
  }
  const [major, minor, patch] = latest;
  return kind === 'release' ? `v${major}.${minor + 1}.0` : `v${major}.${minor}.${patch + 1}`;
}

function main(argv) {
  const kind = argv[0];
  const cwdAt = argv.indexOf('--cwd');
  const cwd = cwdAt === -1 ? process.cwd() : argv[cwdAt + 1];
  if (!cwd) throw new Error('--cwd needs a folder');
  const tags = run('git', ['tag', '--list'], { cwd }).split('\n').filter(Boolean);
  console.log(nextVersion(tags, kind));
}

const samePath = (a, b) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

if (process.argv[1] && samePath(resolve(process.argv[1]), fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
