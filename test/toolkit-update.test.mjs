import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notice } from '../plugins/devkit/hooks/toolkit-update.mjs';
import { readRecord, recordFile, writeRecord } from '../plugins/devkit/scripts/lib/sessions.mjs';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'hooks', 'toolkit-update.mjs');
const PLUGIN_VERSION = JSON.parse(readFileSync(join(dirname(HOOK), '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;

const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
/** A toolkit project (its folder name holds a space), a folder inside it to work from, and a data folder. */
function setup() {
  const project = tempDir('devkit project ');
  mkdirSync(join(project, '.claude'));
  writeFileSync(join(project, '.claude', 'dev-toolkit.json'), '{}');
  const cwd = join(project, 'src', 'bills');
  mkdirSync(cwd, { recursive: true });
  return { project, cwd, data: tempDir('devkit data ') };
}

test('a session started on an older toolkit is told once, then not again', () => {
  const { cwd, data } = setup();
  writeRecord(data, 's1', '0.6.0');
  const note = notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.7.0' });
  assert.match(note, /^The toolkit was updated from 0\.6\.0 to 0\.7\.0 while this session ran: follow \/devkit:refresh/);
  assert.match(note, /skills\/refresh\/SKILL\.md/);
  assert.match(note, /re-read the standard and the skills you work under, and follow them from here on; redo nothing already done\./);
  assert.deepEqual(readRecord(data, 's1'), { toolkit: '0.7.0' });
  assert.equal(notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.7.0' }), '');
});

test('the same version says nothing', () => {
  const { cwd, data } = setup();
  writeRecord(data, 's1', '0.7.0');
  assert.equal(notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.7.0' }), '');
});

test('no record writes one and says nothing', () => {
  const { cwd, data } = setup();
  assert.equal(notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.7.0' }), '');
  assert.deepEqual(readRecord(data, 's1'), { toolkit: '0.7.0' });
});

test('a garbled record is rewritten and says nothing', () => {
  const { cwd, data } = setup();
  mkdirSync(join(data, 'sessions'));
  writeFileSync(recordFile(data, 's1'), 'not json');
  assert.equal(notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.7.0' }), '');
  assert.deepEqual(readRecord(data, 's1'), { toolkit: '0.7.0' });
});

test('outside a toolkit project it says nothing and writes nothing', () => {
  const data = tempDir('devkit data ');
  const elsewhere = tempDir('devkit elsewhere ');
  assert.equal(notice({ dataDir: data, sessionId: 's1', cwd: elsewhere, toolkitVersion: '0.7.0' }), '');
  assert.equal(existsSync(join(data, 'sessions')), false);
});

test('a rollback is told too', () => {
  const { cwd, data } = setup();
  writeRecord(data, 's1', '0.7.0');
  assert.match(notice({ dataDir: data, sessionId: 's1', cwd, toolkitVersion: '0.6.0' }), /updated from 0\.7\.0 to 0\.6\.0/);
});

test('a session id with path characters says nothing', () => {
  const { cwd, data } = setup();
  for (const sessionId of ['../s1', 'a/b', '']) {
    assert.equal(notice({ dataDir: data, sessionId, cwd, toolkitVersion: '0.7.0' }), '', sessionId);
  }
  assert.equal(existsSync(join(data, 'sessions')), false);
});

test('the hook process prints the note and exits 0, and exits 0 on input that is not JSON', () => {
  const { cwd, data } = setup();
  writeRecord(data, 's1', '0.0.1');
  const run = (input) => spawnSync(process.execPath, [HOOK, '--data', data], { input, encoding: 'utf8' });
  const told = run(JSON.stringify({ session_id: 's1', cwd, hook_event_name: 'UserPromptSubmit', prompt: 'hi' }));
  assert.equal(told.status, 0, told.stderr);
  assert.ok(told.stdout.startsWith(`The toolkit was updated from 0.0.1 to ${PLUGIN_VERSION} while this session ran`), told.stdout);
  const junk = run('not json');
  assert.equal(junk.status, 0);
  assert.equal(junk.stdout, '');
  assert.equal(junk.stderr, '');
});
