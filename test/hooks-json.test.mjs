import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tempRepo } from './helpers.mjs';

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const config = JSON.parse(readFileSync(join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
const entries = Object.entries(config.hooks).flatMap(([event, groups]) =>
  groups.flatMap((group) => group.hooks.map((hook) => ({ event, hook }))));

test('hooks.json registers exactly the SessionStart and PreToolUse hooks: nothing runs on each message', () => {
  assert.deepEqual(Object.keys(config.hooks).sort(), ['PreToolUse', 'SessionStart']);
  assert.equal(entries.length, 2);
});

test('the guard judges shell commands and file edits', () => {
  const group = config.hooks.PreToolUse[0];
  assert.deepEqual(group.matcher.split('|').sort(), ['Bash', 'Edit', 'NotebookEdit', 'PowerShell', 'Write']);
});

test('every hook is a plain command string with no args key', () => {
  for (const { hook } of entries) {
    assert.equal('args' in hook, false);
    assert.equal(hook.type, 'command');
    assert.ok(hook.command.startsWith('node "'), hook.command);
    assert.ok(hook.command.includes('${CLAUDE_PLUGIN_ROOT}/hooks/'), hook.command);
  }
});

test('the session-start line reads the data folder; the guard reads only the project', () => {
  const command = (event) => entries.find((e) => e.event === event).hook.command;
  assert.ok(command('SessionStart').includes('--data "${CLAUDE_PLUGIN_DATA}"'));
  assert.ok(!command('PreToolUse').includes('--data'));
});

test('the file each command names exists', () => {
  for (const { hook } of entries) {
    const name = /\/hooks\/([^"]+)"/.exec(hook.command)?.[1];
    assert.ok(name && existsSync(join(pluginRoot, 'hooks', name)), hook.command);
  }
});

test('each command string runs through the platform shell and exits 0', () => {
  const repo = tempRepo();
  const dataDir = mkdtempSync(join(tmpdir(), 'devkit data '));
  try {
    const inputs = {
      SessionStart: { session_id: 's1', cwd: repo.dir, hook_event_name: 'SessionStart', source: 'startup' },
      PreToolUse: { tool_name: 'Bash', tool_input: { command: 'git status' }, session_id: 's1', cwd: repo.dir },
    };
    for (const { event, hook } of entries) {
      const command = hook.command
        .replaceAll('${CLAUDE_PLUGIN_ROOT}', pluginRoot.replaceAll('\\', '/'))
        .replaceAll('${CLAUDE_PLUGIN_DATA}', dataDir.replaceAll('\\', '/'));
      const result = spawnSync(command, { shell: true, input: JSON.stringify(inputs[event]), encoding: 'utf8' });
      assert.equal(result.status, 0, `${event}: ${command}\n${result.stderr}`);
      assert.equal(result.stderr, '', `${event} wrote to stderr`);
    }
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
