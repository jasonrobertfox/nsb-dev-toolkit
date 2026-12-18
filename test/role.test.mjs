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

const NO_ROLE = 'There is no release role any more: a work session merges its own pull request with finish.mjs, and only ship.mjs pushes main.\n';

test('take and drop print that there is no release role, change nothing, and exit 0, whatever else an old step gives', () => {
  const { dir } = splitProject();
  const data = tempData();
  for (const args of [['take', 'abc-123', 'Release manager (v0.2.0)', '--data', data, '--cwd', dir], ['drop', '--data', data, '--cwd', dir],
    ['take', 'codex-019a', 'Devkit Integrator · v0.10.0', '--agent', 'codex', '--data', data, '--cwd', dir], ['take'], ['drop']]) {
    const result = cli(...args);
    assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`);
    assert.equal(result.stdout, NO_ROLE, args.join(' '));
  }
  assert.equal(existsSync(roleFile(data, 'o/n')), false, 'nothing written');
});

test('the command line refuses bad arguments with a plain message', () => {
  const { dir } = managedProject();
  const data = tempData();
  for (const [args, message] of [
    [[], /show or architect/],
    [['hold', '--data', data, '--cwd', dir], /show or architect/],
    [['show', '--cwd', dir], /--data/],
    [['show', '--data', data, '--cwd', tmpdir()], /dev-toolkit\.json|git/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
  }
});

test('architect records any agent, and show names the Architect only, never a holder an old record names', () => {
  const { dir } = splitProject();
  const data = tempData();
  takeRole(data, 'o/n', { sessionId: 'i1', title: 'Devkit Integrator · v0.10.0' });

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
  assert.doesNotMatch(result.stdout, /release role|Integrator/);
});

test('show --json prints the project and the Architect, and no release role', () => {
  const { dir } = splitProject();
  const data = tempData();
  cli('architect', 'a1', 'Devkit Architect · RC v0.10.0', '--agent', 'Codex', '--data', data, '--cwd', dir);
  const shown = JSON.parse(cli('show', '--json', '--data', data, '--cwd', dir).stdout);
  assert.deepEqual(Object.keys(shown), ['project', 'repo', 'roles', 'architect']);
  assert.equal(shown.project, 'Portal');
  assert.equal(shown.repo, 'o/n');
  assert.equal(shown.roles, 'split');
  assert.deepEqual(shown.architect, readArchitect(data, 'o/n'));
  assert.equal(shown.architect.agent, 'Codex');
  const empty = JSON.parse(cli('show', '--json', '--data', tempData(), '--cwd', dir).stdout);
  assert.equal(empty.architect, null);
});

test('the role commands refuse bad agents and options with a plain message', () => {
  const { dir } = splitProject();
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
