#!/usr/bin/env node
// The toolkit-update notice: a session told once, as context, that the
// toolkit on disk changed since it started, so it re-reads its rules and
// follows them from here on. Two hooks give it: this file as a
// UserPromptSubmit hook, on Jason's next message, and the guard (guard.mjs),
// a PreToolUse hook every open session already runs, on its next command or
// edit. Every session loads the toolkit from its main checkout, so a ship
// that moves that checkout changes the version on disk under it.
// The version a session started on is its record (lib/sessions.mjs), written
// by session-start.mjs; a session open since before there were records is
// told when its transcript began before the version on disk landed there.
// Usage (as a hook, the hook's JSON on stdin): node toolkit-update.mjs [--data <dir>]
// The data folder is --data, else DEVKIT_DATA, else the toolkit's own. It reads a
// few small files, runs no git, calls no network, never blocks, and prints
// nothing on any error.

import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../scripts/lib/main.mjs';
import { readRecord, recordFile, writeRecord } from '../scripts/lib/sessions.mjs';
import { SETTINGS_FILE } from '../scripts/lib/settings.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(PLUGIN, '.claude-plugin', 'plugin.json');
const CHANGELOG = join(PLUGIN, '..', '..', 'CHANGELOG.md');
const page = (name) => join(PLUGIN, name).replace(/\\/g, '/');
/** How much of a transcript's start is read for its first time. */
const HEAD_BYTES = 64 * 1024;
/** How much of a version's CHANGELOG summary the notice carries. */
const CHANGES_SHOWN = 500;

/**
 * The data folder a hook keeps its records in: its --data, else DEVKIT_DATA,
 * else the toolkit's own. Never CLAUDE_PLUGIN_DATA from the environment,
 * which can name another plugin's folder.
 */
export function dataFolder(argv = process.argv.slice(2), env = process.env) {
  const at = argv.indexOf('--data');
  if (at !== -1 && argv[at + 1]) return argv[at + 1];
  return env.DEVKIT_DATA || join(homedir(), '.claude', 'plugins', 'data', 'devkit-nsb');
}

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
 * When a session started, in milliseconds: the first time its transcript
 * records, else when the transcript file was made; null without one.
 * @param {string | null | undefined} transcriptPath
 * @returns {number | null}
 */
export function sessionStarted(transcriptPath) {
  if (!transcriptPath) return null;
  let fd;
  try {
    fd = openSync(transcriptPath, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    const read = readSync(fd, buffer, 0, HEAD_BYTES, 0);
    for (const line of buffer.subarray(0, read).toString('utf8').split('\n')) {
      try {
        const at = Date.parse(JSON.parse(line).timestamp);
        if (Number.isFinite(at)) return at;
      } catch {
        // a line cut short, or one that is not an entry
      }
    }
    const { birthtimeMs, mtimeMs } = statSync(transcriptPath);
    return birthtimeMs > 0 ? birthtimeMs : mtimeMs;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * The note for a session whose toolkit changed since it last heard, or ''.
 * It records the version now, so each change is told once.
 * @param {{ dataDir: string, sessionId: string, cwd: string, version: string, landedAt: number,
 *   transcriptPath?: string | null, changes?: string }} input
 *   landedAt: when the version on disk landed there; changes: what the version changed, in a line or two
 * @returns {string}
 */
export function notice({ dataDir, sessionId, cwd, version, landedAt, transcriptPath = null, changes = '' }) {
  if (!recordFile(dataDir, sessionId) || !version || !inToolkitProject(cwd)) return '';
  const record = readRecord(dataDir, sessionId);
  if (record?.toolkit === version) return '';
  writeRecord(dataDir, sessionId, version);
  if (!record) {
    const started = sessionStarted(transcriptPath);
    if (started === null || started >= landedAt) return '';
  }
  const from = record ? `from v${record.toolkit} ` : '';
  return [
    `devkit: the toolkit changed ${from}to v${version} since this session started.`,
    `Re-read ${page('STANDARD.md')} and your page (${page('ARCHITECT.md')} as the Architect, ${page('BUILDER.md')} as a work session) now,`,
    'and follow them from here on; redo nothing already done.',
    changes ? `What changed: ${changes}` : '',
    "Where this checkout's CLAUDE.md or AGENTS.md toolkit section says otherwise, the toolkit's pages win:",
    "a project's sections are brought up on develop and reach main with its next release.",
    'A skill is read again when used; a new skill or hook needs /reload-plugins.',
  ].filter(Boolean).join(' ');
}

/** The first paragraph under `## <version>` in the toolkit's CHANGELOG, shortened; '' when there is none. */
export function changesIn(version, text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim() === `## ${version}`);
  if (at === -1) return '';
  const paragraph = [];
  for (const line of lines.slice(at + 1)) {
    if (line.startsWith('## ') || (paragraph.length && !line.trim())) break;
    if (line.trim()) paragraph.push(line.trim());
  }
  const said = paragraph.join(' ');
  return said.length > CHANGES_SHOWN ? `${said.slice(0, CHANGES_SHOWN).replace(/\s+\S*$/, '')}…` : said;
}

/**
 * The notice for a hook's input, read from the toolkit on disk, or ''.
 * @param {object} input the hook's JSON
 * @param {{ dataDir?: string }} [opts]
 */
export function noticeFor(input, { dataDir = dataFolder() } = {}) {
  if (input === null || typeof input !== 'object') return '';
  const { version } = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let changes = '';
  try {
    changes = changesIn(version, readFileSync(CHANGELOG, 'utf8'));
  } catch {
    // no CHANGELOG beside the plugin: the notice names no changes
  }
  return notice({
    dataDir,
    sessionId: String(input.session_id ?? ''),
    cwd: typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd(),
    version: String(version ?? ''),
    landedAt: statSync(MANIFEST).mtimeMs,
    transcriptPath: typeof input.transcript_path === 'string' ? input.transcript_path : null,
    changes,
  });
}

async function main() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  const note = noticeFor(JSON.parse(text));
  if (note) process.stdout.write(`${note}\n`);
}

if (isMain(import.meta.url)) {
  main().catch(() => {
    process.exitCode = 0;
  });
}
