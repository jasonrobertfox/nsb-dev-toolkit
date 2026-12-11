import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The toolkit-update notice is gone (0.8.0): a session finishes on the rules it
// started with. Its file stays, empty, for sessions started before, whose hooks
// still run it on every message.

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const HOOK = join(PLUGIN, 'hooks', 'toolkit-update.mjs');

test('toolkit-update.mjs, run as an older session\'s hook, prints nothing and exits 0', () => {
  const project = mkdtempSync(join(tmpdir(), 'devkit project '));
  const data = mkdtempSync(join(tmpdir(), 'devkit data '));
  try {
    mkdirSync(join(project, '.claude'));
    writeFileSync(join(project, '.claude', 'dev-toolkit.json'), '{}');
    mkdirSync(join(data, 'sessions'));
    writeFileSync(join(data, 'sessions', 's1.json'), JSON.stringify({ toolkit: '0.0.1' }));
    for (const input of [JSON.stringify({ session_id: 's1', cwd: project, hook_event_name: 'UserPromptSubmit', prompt: 'hi' }), 'not json', '']) {
      const result = spawnSync(process.execPath, [HOOK, '--data', data], { input, encoding: 'utf8' });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', ''], input);
    }
  } finally {
    rmSync(project, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('no session record is kept: lib/sessions.mjs is gone', () => {
  assert.equal(existsSync(join(PLUGIN, 'scripts', 'lib', 'sessions.mjs')), false);
});
