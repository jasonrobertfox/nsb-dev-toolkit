#!/usr/bin/env node
// The toolkit-update notice: a UserPromptSubmit hook that tells a session,
// once, on Jason's next message, that the toolkit changed while it ran, so it
// re-reads the rules (/devkit:refresh). It compares the version the session
// started on (written by session-start.mjs) with the toolkit's version now.
// Usage (as a hook, the hook's JSON on stdin): node toolkit-update.mjs --data <dir>
// It runs on every message: it reads two small files, runs no git and calls no
// network, never blocks, and prints nothing on any error.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../scripts/lib/main.mjs';
import { readRecord, recordFile, writeRecord } from '../scripts/lib/sessions.mjs';
import { SETTINGS_FILE } from '../scripts/lib/settings.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = join(PLUGIN, 'skills', 'refresh', 'SKILL.md').replace(/\\/g, '/');

/** Whether `cwd` or a folder above it holds a toolkit project's settings. */
function inToolkitProject(cwd) {
  let dir = resolve(cwd);
  for (;;) {
    if (existsSync(join(dir, SETTINGS_FILE))) return true;
    const up = dirname(dir);
    if (up === dir) return false;
    dir = up;
  }
}

/**
 * The note for a session whose toolkit changed since it last heard, or ''.
 * It records the version now, so each update is told once; with no record,
 * or one that does not read, it records the version now and says nothing.
 * @param {{ dataDir: string, sessionId: string, cwd: string, toolkitVersion: string }} input
 * @returns {string}
 */
export function notice({ dataDir, sessionId, cwd, toolkitVersion }) {
  if (!recordFile(dataDir, sessionId) || !toolkitVersion || !inToolkitProject(cwd)) return '';
  const record = readRecord(dataDir, sessionId);
  if (record?.toolkit === toolkitVersion) return '';
  writeRecord(dataDir, sessionId, toolkitVersion);
  if (!record) return '';
  return `The toolkit was updated from ${record.toolkit} to ${toolkitVersion} while this session ran: `
    + `follow /devkit:refresh (the skill file is ${SKILL}): re-read the standard and the skills you work under, `
    + 'and follow them from here on; redo nothing already done.';
}

async function main(argv) {
  const at = argv.indexOf('--data');
  const dataDir = at === -1 ? undefined : argv[at + 1];
  if (!dataDir) return;
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  const input = JSON.parse(text);
  if (input === null || typeof input !== 'object') return;
  const { version } = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'));
  const note = notice({
    dataDir,
    sessionId: String(input.session_id ?? ''),
    cwd: typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd(),
    toolkitVersion: String(version ?? ''),
  });
  if (note) process.stdout.write(`${note}\n`);
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 0;
  });
}
