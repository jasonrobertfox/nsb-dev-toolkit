import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { piece, project, tempRepo } from './helpers.mjs';

// Codex's start line: what a Codex session is told about its project when it starts (#119).

const HOOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'hooks', 'codex-start.mjs');
const start = (cwd, data, sessionId = 'thread-1') => spawnSync(process.execPath, [HOOK], {
  input: JSON.stringify({ cwd, session_id: sessionId }), encoding: 'utf8', env: { ...process.env, DEVKIT_DATA: data },
});

test('it names the project, its acronym, the Codex session id, the open release and how to title a session', () => {
  const p = project();
  const out = start(p.dir, p.data);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^Portal \(P\) uses the NSB toolkit/m);
  assert.match(out.stdout, /Your session id: codex-thread-1\./);
  assert.match(out.stdout, /Open release: develop, 1 commit not on main yet\./);
  assert.match(out.stdout, /Title a session `P #<issue> · <few words>`\./);
});

test('it lists the work on the board, and says when there is none', () => {
  const p = project();
  assert.match(start(p.dir, p.data).stdout, /Work in flight: none\./);
  piece(p, 'feat/12-bills', { issues: [12] });
  assert.match(start(p.dir, p.data).stdout, /Work in flight: feat\/12-bills \(#12\)\./);
});

test('a folder that is not on the toolkit, or not a git checkout, gets nothing', () => {
  const plain = tempRepo();
  assert.equal(start(plain.dir, plain.dir).stdout, '');
  assert.equal(start(dirname(plain.dir), plain.dir).stdout, '');
});
