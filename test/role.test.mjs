import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAgentName, readArchitect, recordArchitect, roleFile } from '../plugins/devkit/scripts/lib/role.mjs';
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

test('nothing recorded reads as null', () => {
  assert.equal(readArchitect(tempData(), 'o/n'), null);
});

test('o/n maps to roles/o__n.json, one file per repo', () => {
  const data = tempData();
  assert.equal(roleFile(data, 'o/n'), join(data, 'roles', 'o__n.json'));
  recordArchitect(data, 'o/n', { sessionId: 's1', title: 'T' });
  assert.ok(existsSync(join(data, 'roles', 'o__n.json')));
  assert.equal(readArchitect(data, 'o/other'), null);
});

test('a repo that is not owner/name is refused', () => {
  assert.throws(() => roleFile(tempData(), '../x'), /owner\/name/);
  assert.throws(() => roleFile(tempData(), 'o/n/x'), /owner\/name/);
});

test('the Architect is recorded with its agent, claude unless named, and a second replaces the first', () => {
  const data = tempData();
  const architect = recordArchitect(data, 'o/n', { sessionId: 'a1', title: 'Devkit Architect · RC v0.10.0' });
  assert.equal(architect.agent, 'claude');
  assert.ok(!Number.isNaN(Date.parse(architect.since)));
  assert.deepEqual(readArchitect(data, 'o/n'), architect);
  const second = recordArchitect(data, 'o/n', { sessionId: 'codex-a2', title: 'Second', agent: 'codex' });
  assert.deepEqual(readArchitect(data, 'o/n'), second);
});

test('recording an Architect writes only the Architect, dropping what an old file held beside it', () => {
  const data = tempData();
  mkdirSync(join(data, 'roles'));
  writeFileSync(join(data, 'roles', 'o__n.json'), JSON.stringify({ sessionId: 'i1', title: 'Integrator', since: 'x' }));
  recordArchitect(data, 'o/n', { sessionId: 'a1', title: 'A' });
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(roleFile(data, 'o/n'), 'utf8'))), ['architect']);
});

test('an architect record that cannot be read is none', () => {
  const data = tempData();
  mkdirSync(join(data, 'roles'));
  for (const architect of ['x', { title: 'T' }, null]) {
    writeFileSync(join(data, 'roles', 'o__n.json'), JSON.stringify({ sessionId: 's1', title: 'T', since: 'x', architect }));
    assert.equal(readArchitect(data, 'o/n'), null, JSON.stringify(architect));
  }
});

test('an agent name is letters, digits and hyphens, any case', () => {
  for (const name of ['claude', 'codex', 'Codex', 'agent-2']) assert.ok(isAgentName(name), name);
  for (const name of ['', 'codex!', 'two words', '--json', 3, undefined]) assert.ok(!isAgentName(name), String(name));
});

function portal() {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    project: 'Portal', repo: 'o/n', acronym: 'Devkit', commands: { check: 'npm test' },
  }));
  return repo;
}

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the command line refuses bad arguments with a plain message', () => {
  const { dir } = portal();
  const data = tempData();
  for (const [args, message] of [
    [[], /show or architect/],
    [['hold', '--data', data, '--cwd', dir], /show or architect/],
    [['take', 'abc-123', 'Release manager', '--data', data, '--cwd', dir], /show or architect/],
    [['drop', '--data', data, '--cwd', dir], /show or architect/],
    [['show', '--cwd', dir], /--data/],
    [['show', '--data', data, '--cwd', tmpdir()], /dev-toolkit\.json|git/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
});

test('architect records any agent, and show names the Architect', () => {
  const { dir } = portal();
  const data = tempData();

  let result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'No Architect is recorded for Portal.\n');

  result = cli('architect', 'codex-a1', 'Devkit Architect · RC v0.10.0', '--agent', 'codex', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"Devkit Architect · RC v0\.10\.0" is the Architect for Portal now, since .*grants no shipping/);
  assert.equal(readArchitect(data, 'o/n').agent, 'codex');

  result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^"Devkit Architect · RC v0\.10\.0" \(codex codex-a1\) is the Architect for Portal since [^\n]+\.\n$/);
});

test('show --json prints the project and the Architect', () => {
  const { dir } = portal();
  const data = tempData();
  cli('architect', 'a1', 'Devkit Architect · RC v0.10.0', '--agent', 'Codex', '--data', data, '--cwd', dir);
  const shown = JSON.parse(cli('show', '--json', '--data', data, '--cwd', dir).stdout);
  assert.deepEqual(Object.keys(shown), ['project', 'repo', 'architect']);
  assert.equal(shown.project, 'Portal');
  assert.equal(shown.repo, 'o/n');
  assert.deepEqual(shown.architect, readArchitect(data, 'o/n'));
  assert.equal(shown.architect.agent, 'Codex');
  const empty = JSON.parse(cli('show', '--json', '--data', tempData(), '--cwd', dir).stdout);
  assert.equal(empty.architect, null);
});

test('the role commands refuse bad agents and options with a plain message', () => {
  const { dir } = portal();
  const data = tempData();
  for (const [args, message] of [
    [['architect', 'abc', '--data', data, '--cwd', dir], /architect needs an id and a title/],
    [['architect', 'abc', 'T', '--agent', '--data', data, '--cwd', dir], /--agent/],
    [['architect', 'abc', 'T', '--agent', 'codex!', '--data', data, '--cwd', dir], /--agent/],
    [['architect', 'abc', 'T', '--data', data, '--cwd', dir, '--agent'], /--agent/],
    [['architect', 'abc', 'T', '--json', '--data', data, '--cwd', dir], /--json goes with show/],
    [['show', '--agent', 'codex', '--data', data, '--cwd', dir], /--agent goes with architect/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
  assert.equal(readArchitect(data, 'o/n'), null, 'nothing was recorded');
});
