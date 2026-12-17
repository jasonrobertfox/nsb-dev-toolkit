import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dropRole, isAgentName, readArchitect, readRole, recordArchitect, roleFile, takeRole,
} from '../plugins/devkit/scripts/lib/role.mjs';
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

test('a take records the agent, claude unless named', () => {
  const data = tempData();
  takeRole(data, 'o/n', { sessionId: 'codex-019a', title: 'T', agent: 'codex' });
  assert.equal(readRole(data, 'o/n').agent, 'codex');
  takeRole(data, 'o/n', { sessionId: 's1', title: 'T' });
  assert.equal(readRole(data, 'o/n').agent, 'claude');
});

test('a 0.9.0 file reads with agent claude and no Architect', () => {
  const data = tempData();
  mkdirSync(join(data, 'roles'));
  writeFileSync(join(data, 'roles', 'o__n.json'), JSON.stringify({ sessionId: 's1', title: 'Release manager (v0.9.0)', since: '2026-12-01T00:00:00.000Z' }));
  assert.deepEqual(readRole(data, 'o/n'), {
    sessionId: 's1', title: 'Release manager (v0.9.0)', since: '2026-12-01T00:00:00.000Z', agent: 'claude',
  });
  assert.equal(readArchitect(data, 'o/n'), null);
});

test('the Architect is recorded beside the release role, each kept by the other', () => {
  const data = tempData();
  const architect = recordArchitect(data, 'o/n', { sessionId: 'a1', title: 'Devkit Architect · RC v0.10.0' });
  assert.equal(architect.agent, 'claude');
  assert.ok(!Number.isNaN(Date.parse(architect.since)));
  const holder = takeRole(data, 'o/n', { sessionId: 'i1', title: 'Devkit Integrator · v0.10.0' });
  assert.deepEqual(readArchitect(data, 'o/n'), architect);
  assert.deepEqual(readRole(data, 'o/n'), holder);
  const second = recordArchitect(data, 'o/n', { sessionId: 'codex-a2', title: 'Second', agent: 'codex' });
  assert.deepEqual(readArchitect(data, 'o/n'), second);
  assert.deepEqual(readRole(data, 'o/n'), holder);
});

test('drop empties the release role and keeps the Architect', () => {
  const data = tempData();
  takeRole(data, 'o/n', { sessionId: 'i1', title: 'I' });
  const architect = recordArchitect(data, 'o/n', { sessionId: 'a1', title: 'A' });
  dropRole(data, 'o/n');
  assert.equal(readRole(data, 'o/n'), null);
  assert.deepEqual(readArchitect(data, 'o/n'), architect);
  const raw = JSON.parse(readFileSync(roleFile(data, 'o/n'), 'utf8'));
  assert.equal('sessionId' in raw, false, 'a 0.9.0 reader sees nobody holding the role');
  assert.deepEqual(Object.keys(raw), ['architect']);

  const other = tempData();
  takeRole(other, 'o/n', { sessionId: 'i1', title: 'I' });
  dropRole(other, 'o/n');
  assert.equal(existsSync(roleFile(other, 'o/n')), false, 'with no Architect the file goes');
});

test('an Architect alone is nobody holding the release role', () => {
  const data = tempData();
  recordArchitect(data, 'o/n', { sessionId: 'a1', title: 'A' });
  assert.equal(readRole(data, 'o/n'), null);
});

test('an architect record that cannot be read is none', () => {
  const data = tempData();
  mkdirSync(join(data, 'roles'));
  for (const architect of ['x', { title: 'T' }, null]) {
    writeFileSync(join(data, 'roles', 'o__n.json'), JSON.stringify({ sessionId: 's1', title: 'T', since: 'x', architect }));
    assert.equal(readArchitect(data, 'o/n'), null, JSON.stringify(architect));
    assert.equal(readRole(data, 'o/n').sessionId, 's1');
  }
});

test('an agent name is letters, digits and hyphens, any case', () => {
  for (const name of ['claude', 'codex', 'Codex', 'agent-2']) assert.ok(isAgentName(name), name);
  for (const name of ['', 'codex!', 'two words', '--json', 3, undefined]) assert.ok(!isAgentName(name), String(name));
});

function managedProject(extra = {}) {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: 'devkit', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, ...extra,
  }));
  return repo;
}

const splitProject = () => managedProject({ roles: 'split', acronym: 'Devkit' });

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the command line shows, takes and drops the role', () => {
  const { dir } = managedProject();
  const data = tempData();

  let result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No session holds the release role for Portal/);

  result = cli('take', 'abc-123', 'Release manager (v0.2.0)', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readRole(data, 'o/n').sessionId, 'abc-123');
  assert.match(result.stdout, /"Release manager \(v0\.2\.0\)" holds the release role for Portal/);

  result = cli('show', '--data', data, '--cwd', join(dir, '.claude'));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"Release manager \(v0\.2\.0\)" \(session abc-123\) holds the release role for Portal since /);

  result = cli('drop', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readRole(data, 'o/n'), null);
  assert.match(result.stdout, /No session holds the release role for Portal/);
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

test('take and architect record any agent, and show prints both', () => {
  const { dir } = splitProject();
  const data = tempData();

  let result = cli('take', 'codex-019a', 'Devkit Integrator · v0.10.0', '--agent', 'codex', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"Devkit Integrator · v0\.10\.0" holds the release role for Portal now, since /);
  assert.equal(readRole(data, 'o/n').agent, 'codex');

  result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^"Devkit Integrator · v0\.10\.0" \(codex codex-019a\) holds the release role for Portal since [^\n]+\.\n$/,
    'no Architect line when none is recorded');

  result = cli('architect', 'abc', 'Devkit Architect · RC v0.10.0', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"Devkit Architect · RC v0\.10\.0" is the Architect for Portal now, since .*grants no shipping/);
  assert.equal(readArchitect(data, 'o/n').agent, 'claude');

  result = cli('show', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\(codex codex-019a\) holds the release role for Portal since /);
  assert.match(result.stdout, /\n"Devkit Architect · RC v0\.10\.0" \(session abc\) is the Architect for Portal since /);
});

test('show --json prints the project, the release role and the Architect', () => {
  const { dir } = splitProject();
  const data = tempData();
  cli('take', 'i1', 'Devkit Integrator · v0.10.0', '--data', data, '--cwd', dir);
  cli('architect', 'a1', 'Devkit Architect · RC v0.10.0', '--agent', 'Codex', '--data', data, '--cwd', dir);

  let result = cli('show', '--json', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  let shown = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(shown), ['project', 'repo', 'roles', 'release', 'architect']);
  assert.equal(shown.project, 'Portal');
  assert.equal(shown.repo, 'o/n');
  assert.equal(shown.roles, 'split');
  assert.deepEqual(shown.release, readRole(data, 'o/n'));
  assert.deepEqual(shown.architect, readArchitect(data, 'o/n'));
  assert.equal(shown.architect.agent, 'Codex');

  result = cli('drop', '--data', data, '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No session holds the release role for Portal\./);
  assert.match(result.stdout, /"Devkit Architect · RC v0\.10\.0" stays the Architect/);

  shown = JSON.parse(cli('show', '--json', '--data', data, '--cwd', dir).stdout);
  assert.equal(shown.release, null);
  assert.equal(shown.architect.sessionId, 'a1');

  const empty = JSON.parse(cli('show', '--json', '--data', tempData(), '--cwd', dir).stdout);
  assert.equal(empty.release, null);
  assert.equal(empty.architect, null);
});

test('the role commands refuse bad agents and options with a plain message', () => {
  const { dir } = splitProject();
  const data = tempData();
  for (const [args, message] of [
    [['architect', 'abc', '--data', data, '--cwd', dir], /architect needs an id and a title/],
    [['take', 'abc', 'T', '--agent', '--data', data, '--cwd', dir], /--agent/],
    [['take', 'abc', 'T', '--agent', 'codex!', '--data', data, '--cwd', dir], /--agent/],
    [['take', 'abc', 'T', '--data', data, '--cwd', dir, '--agent'], /--agent/],
    [['take', 'abc', 'T', '--json', '--data', data, '--cwd', dir], /--json goes with show/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
  assert.equal(readRole(data, 'o/n'), null, 'nothing was taken');
});
