import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataFolder, notice, sessionStarted } from '../plugins/devkit/hooks/toolkit-update.mjs';
import { readRecord, startRecord, writeRecord } from '../plugins/devkit/scripts/lib/sessions.mjs';
import { tempDir } from './helpers.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const HOOK = join(PLUGIN, 'hooks', 'toolkit-update.mjs');
const GUARD = join(PLUGIN, 'hooks', 'guard.mjs');
const VERSION = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version;

/** A folder of a project on the toolkit, and a data folder. */
function place() {
  const dir = tempDir('devkit project ');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), '{}\n');
  mkdirSync(join(dir, 'web'));
  return { cwd: join(dir, 'web'), data: tempDir('devkit data ') };
}

/** A transcript whose first entry is at `at`. */
function transcript(at) {
  const file = join(tempDir('devkit transcript '), 's.jsonl');
  writeFileSync(file, `${JSON.stringify({ type: 'summary' })}\n${JSON.stringify({ type: 'user', timestamp: new Date(at).toISOString() })}\n`);
  return file;
}

const LANDED = Date.parse('2026-12-20T15:00:00Z');
const base = (p, over = {}) => ({ dataDir: p.data, sessionId: 's1', cwd: p.cwd, version: '0.12.0', landedAt: LANDED, transcriptPath: null, changes: 'Releases roll out by themselves.', ...over });

test('a session that started on an older toolkit is told once, naming both versions, what to re-read and what changed', () => {
  const p = place();
  writeRecord(p.data, 's1', '0.11.1');
  const said = notice(base(p));
  assert.match(said, /^devkit: the toolkit changed from v0\.11\.1 to v0\.12\.0 since this session started\./);
  assert.match(said, /STANDARD\.md/);
  assert.match(said, /ARCHITECT\.md/);
  assert.match(said, /BUILDER\.md/);
  assert.match(said, /follow them from here on/);
  assert.match(said, /What changed: Releases roll out by themselves\./);
  assert.match(said, /the toolkit's pages win/);
  assert.deepEqual(readRecord(p.data, 's1'), { toolkit: '0.12.0' });
  assert.equal(notice(base(p)), '', 'told once');
});

test('a session on the version on disk is told nothing', () => {
  const p = place();
  writeRecord(p.data, 's1', '0.12.0');
  assert.equal(notice(base(p)), '');
});

test('a session with no record, open since before the version landed, is told; one started after is only recorded', () => {
  const p = place();
  const before = notice(base(p, { transcriptPath: transcript(LANDED - 60_000) }));
  assert.match(before, /^devkit: the toolkit changed to v0\.12\.0 since this session started\./);
  assert.deepEqual(readRecord(p.data, 's1'), { toolkit: '0.12.0' });
  const q = place();
  assert.equal(notice(base(q, { transcriptPath: transcript(LANDED + 60_000) })), '');
  assert.deepEqual(readRecord(q.data, 's1'), { toolkit: '0.12.0' });
  const r = place();
  assert.equal(notice(base(r)), '', 'no transcript to tell by: recorded, nothing said');
  assert.deepEqual(readRecord(r.data, 's1'), { toolkit: '0.12.0' });
});

test('outside a project on the toolkit, or with an id that cannot be a file name, nothing is said or written', () => {
  const p = place();
  const plain = tempDir('devkit plain ');
  assert.equal(notice(base(p, { cwd: plain, transcriptPath: transcript(LANDED - 60_000) })), '');
  assert.equal(readRecord(p.data, 's1'), null);
  assert.equal(notice(base(p, { sessionId: '../x', transcriptPath: transcript(LANDED - 60_000) })), '');
});

test("a session's start is its transcript's first time, else the transcript file's own; none without a transcript", () => {
  assert.equal(sessionStarted(transcript(LANDED)), LANDED);
  const file = join(tempDir('devkit transcript '), 's.jsonl');
  writeFileSync(file, 'not json\n');
  const made = sessionStarted(file);
  assert.ok(Number.isFinite(made) && made <= Date.now(), String(made));
  assert.equal(sessionStarted(null), null);
  assert.equal(sessionStarted(join(tempDir('devkit none '), 'gone.jsonl')), null);
});

test('the data folder is the hook\'s --data, else DEVKIT_DATA, else the toolkit\'s own; never another plugin\'s', () => {
  assert.equal(dataFolder(['--data', 'D:/given'], { DEVKIT_DATA: 'D:/env' }), 'D:/given');
  assert.equal(dataFolder([], { DEVKIT_DATA: 'D:/env', CLAUDE_PLUGIN_DATA: 'D:/codex' }), 'D:/env');
  assert.match(dataFolder([], { CLAUDE_PLUGIN_DATA: 'D:/codex' }), /[\\/]plugins[\\/]data[\\/]devkit-nsb$/);
});

test('a start keeps the record a resumed or compacted session has, and records a new one', () => {
  const p = place();
  startRecord(p.data, 's1', '0.12.0');
  assert.deepEqual(readRecord(p.data, 's1'), { toolkit: '0.12.0' });
  startRecord(p.data, 's1', '0.13.0');
  assert.deepEqual(readRecord(p.data, 's1'), { toolkit: '0.12.0' }, 'a resumed session keeps the rules it read and is told at its next turn');
});

/** Run a hook script with the plugin data folder in its environment. */
const runHook = (script, data, input) => spawnSync(process.execPath, [script], {
  input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, DEVKIT_DATA: data },
});

test('the prompt hook prints the notice for Claude Code to add to the session', () => {
  const p = place();
  writeRecord(p.data, 's1', '0.0.1');
  const result = runHook(HOOK, p.data, { session_id: 's1', cwd: p.cwd, hook_event_name: 'UserPromptSubmit', prompt: 'hi' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^devkit: the toolkit changed from v0\\.0\\.1 to v${VERSION.replace(/\./g, '\\.')} since this session started`));
  assert.equal(runHook(HOOK, p.data, { session_id: 's1', cwd: p.cwd }).stdout, '', 'once');
});

test('the guard, which every open session already runs, adds the notice as context and lets the tool call go on', () => {
  const p = place();
  writeRecord(p.data, 's1', '0.0.1');
  const result = runHook(GUARD, p.data, { session_id: 's1', cwd: p.cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(out.hookSpecificOutput).sort(), ['additionalContext', 'hookEventName']);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(out.hookSpecificOutput.additionalContext, /^devkit: the toolkit changed from v0\.0\.1/);
  assert.equal(runHook(GUARD, p.data, { session_id: 's1', cwd: p.cwd, tool_name: 'Bash', tool_input: { command: 'ls' } }).stdout, '', 'once');
  assert.ok(existsSync(join(p.data, 'sessions', 's1.json')));
});
