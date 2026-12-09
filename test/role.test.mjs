import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dropRole, readRole, roleFile, takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'role.mjs',
);

const dataDirs = [];
process.on('exit', () => {
  for (const dir of dataDirs) rmSync(dir, { recursive: true, force: true });
});
function tempData() {
  const dir = mkdtempSync(join(tmpdir(), 'devkit data '));
  dataDirs.push(dir);
  return dir;
}

test('take then read returns the same holder', () => {
  const data = tempData();
  const taken = takeRole(data, 'o/n', { sessionId: 's1', title: 'Release manager (v0.2.0)' });
  assert.equal(taken.sessionId, 's1');
  assert.equal(taken.title, 'Release manager (v0.2.0)');
  assert.ok(!Number.isNaN(Date.parse(taken.since)), 'since is a date');
  assert.deepEqual(readRole(data, 'o/n'), taken);
});

test('a second take replaces the first', () => {
  const data = tempData();
  takeRole(data, 'o/n', { sessionId: 's1', title: 'First' });
  const second = takeRole(data, 'o/n', { sessionId: 's2', title: 'Second' });
  assert.deepEqual(readRole(data, 'o/n'), second);
});

test('drop then read is null; dropping twice is fine', () => {
  const data = tempData();
  takeRole(data, 'o/n', { sessionId: 's1', title: 'First' });
  dropRole(data, 'o/n');
  assert.equal(readRole(data, 'o/n'), null);
  dropRole(data, 'o/n');
});

test('nothing taken reads as null', () => {
  assert.equal(readRole(tempData(), 'o/n'), null);
});

test('o/n maps to roles/o__n.json, one file per repo', () => {
  const data = tempData();
  assert.equal(roleFile(data, 'o/n'), join(data, 'roles', 'o__n.json'));
  takeRole(data, 'o/n', { sessionId: 's1', title: 'T' });
  assert.ok(existsSync(join(data, 'roles', 'o__n.json')));
  assert.equal(readRole(data, 'o/other'), null);
});

test('a role file that cannot be read as a holder reads as null', () => {
  const data = tempData();
  mkdirSync(join(data, 'roles'));
  writeFileSync(join(data, 'roles', 'o__n.json'), '{ not json');
  assert.equal(readRole(data, 'o/n'), null);
  writeFileSync(join(data, 'roles', 'o__n.json'), '{"title":"no session"}');
  assert.equal(readRole(data, 'o/n'), null);
});

test('a repo that is not owner/name is refused', () => {
  assert.throws(() => roleFile(tempData(), '../x'), /owner\/name/);
  assert.throws(() => roleFile(tempData(), 'o/n/x'), /owner\/name/);
});

function managedProject() {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: 'devkit', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
  }));
  return repo;
}

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the command line shows, takes and drops the role', () => {
  const { dir } = managedProject();
  const data = tempData();

  let result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No session holds the release manager role for Portal/);

  result = cli('take', 'abc-123', 'Release manager (v0.2.0)', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readRole(data, 'o/n').sessionId, 'abc-123');
  assert.match(result.stdout, /"Release manager \(v0\.2\.0\)" holds the release manager role for Portal/);

  result = cli('show', '--data', data, '--cwd', join(dir, '.claude'));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"Release manager \(v0\.2\.0\)" \(session abc-123\) holds the release manager role for Portal since /);

  result = cli('drop', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readRole(data, 'o/n'), null);
  assert.match(result.stdout, /No session holds the release manager role for Portal/);
});

test('the command line refuses bad arguments with a plain message', () => {
  const { dir } = managedProject();
  const data = tempData();
  for (const [args, message] of [
    [[], /show, take or drop/],
    [['hold', '--data', data, '--cwd', dir], /show, take or drop/],
    [['show', '--cwd', dir], /--data/],
    [['take', 'abc', '--data', data, '--cwd', dir], /take needs a session id and a title/],
    [['show', '--data', data, '--cwd', tmpdir()], /dev-toolkit\.json|git/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
});
