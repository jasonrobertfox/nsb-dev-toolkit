import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPTIONS } from '../plugins/devkit/scripts/cleanup.mjs';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'skills', 'cleanup', 'SKILL.md');
const text = readFileSync(FILE, 'utf8');

/** The `key: value` pairs of the leading `---` block, or null when there is none. */
function frontmatter(source) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(source);
  if (!block) return null;
  const fields = {};
  for (const line of block[1].split(/\r?\n/)) {
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (pair) fields[pair[1]] = pair[2];
  }
  return fields;
}

test('the cleanup skill has frontmatter naming it, with the words a person would say', () => {
  const fields = frontmatter(text);
  assert.ok(fields, 'no frontmatter');
  assert.equal(fields.name, 'cleanup');
  for (const words of ['clean up', 'sweep', 'stale worktrees', 'old branches', 'leftovers']) {
    assert.ok(fields.description?.includes(words), `the description lacks "${words}"`);
  }
});

test('the cleanup skill is under 30 lines', () => {
  assert.ok(text.trimEnd().split('\n').length < 30, `it is ${text.trimEnd().split('\n').length} lines`);
});

test('every flag on a cleanup.mjs line is one the script accepts, and the dry run, apply and remote steps are there', () => {
  const lines = text.split('\n').filter((l) => l.includes('cleanup.mjs'));
  assert.ok(lines.length >= 3);
  for (const line of lines) {
    for (const [, flag] of line.matchAll(/--([a-z][\w-]*)/g)) {
      assert.ok(OPTIONS.includes(flag), `cleanup.mjs does not accept --${flag}: ${line.trim()}`);
    }
  }
  assert.ok(lines.some((l) => !l.includes('--apply')), 'no dry run');
  assert.ok(lines.some((l) => l.includes('--apply') && !l.includes('--remote')), 'no apply without remote');
  assert.ok(lines.some((l) => l.includes('--apply') && l.includes('--remote')), 'no remote step');
});

test('the cleanup skill applies with the same keep folders, stops when the open sessions are unknown, and keeps the remote step apart', () => {
  assert.match(text, /same `--keep` folders/);
  assert.match(text, /cannot tell which sessions are open, do not apply: show the dry run and stop/);
  assert.match(text, /second, separate yes/);
  assert.match(text, /removes nothing here/);
});

test('every cleanup.mjs line passes --keep, and the remote step shows its dry run before applying', () => {
  const lines = text.split('\n').filter((l) => l.includes('cleanup.mjs'));
  for (const line of lines) assert.ok(line.includes('--keep'), `no --keep: ${line.trim()}`);
  const remoteDry = lines.findIndex((l) => l.includes('--remote') && !l.includes('--apply'));
  const remoteApply = lines.findIndex((l) => l.includes('--remote') && l.includes('--apply'));
  assert.ok(remoteDry !== -1 && remoteDry < remoteApply, 'no remote dry run before the remote apply');
});

test('after a release the closing question\'s one yes covers the sweep and GitHub, and a sweep asked for by itself keeps its yeses', () => {
  assert.match(text, /release manager's closing question \(`\/devkit:release-manager`, Afterwards\) shows this dry run/);
  assert.match(text, /one yes to it covers steps 3 and 4 together, with no second yes/);
  assert.match(text, /A sweep he asks for by itself goes step by step/);
});

test('the cleanup skill never forces anything', () => {
  assert.ok(!text.includes('--force'));
  assert.ok(!text.includes('-D'));
});

test('the cleanup skill says a finished piece is swept by itself, its .superpowers scratch with it', () => {
  assert.match(text, /`--branch <branch>`/);
  assert.match(text, /`\.superpowers\/`/);
});
