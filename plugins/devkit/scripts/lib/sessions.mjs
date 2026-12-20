// The toolkit version each session started on, one small file per session in
// the plugin's data folder, so a session can be told once when the toolkit
// changes under it (hooks/toolkit-update.mjs).

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** A session id that can safely be a file name. */
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const KEPT_FOR_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The file that holds a session's record, or null for an id that is not only
 * letters, digits, `-` and `_`.
 * @param {string} dataDir
 * @param {string} sessionId
 * @returns {string | null}
 */
export function recordFile(dataDir, sessionId) {
  return SAFE_ID.test(String(sessionId ?? '')) ? join(dataDir, 'sessions', `${sessionId}.json`) : null;
}

/**
 * A session's record, or null when there is none or it does not read.
 * @returns {{ toolkit: string } | null}
 */
export function readRecord(dataDir, sessionId) {
  const file = recordFile(dataDir, sessionId);
  if (!file) return null;
  try {
    const obj = JSON.parse(readFileSync(file, 'utf8'));
    return obj && typeof obj.toolkit === 'string' ? { toolkit: obj.toolkit } : null;
  } catch {
    return null;
  }
}

/** Write a session's record; nothing for an unsafe id. */
export function writeRecord(dataDir, sessionId, toolkit) {
  const file = recordFile(dataDir, sessionId);
  if (!file) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ toolkit }));
}

/**
 * At a session's start: write its record when it has none (a compact or clear
 * keeps the one it has), and remove records untouched for 30 days.
 */
export function startRecord(dataDir, sessionId, toolkit, now = Date.now()) {
  const file = recordFile(dataDir, sessionId);
  if (file && !existsSync(file)) writeRecord(dataDir, sessionId, toolkit);
  const folder = join(dataDir, 'sessions');
  let names = [];
  try {
    names = readdirSync(folder);
  } catch {
    return;
  }
  for (const name of names) {
    try {
      const path = join(folder, name);
      if (now - statSync(path).mtimeMs > KEPT_FOR_MS) unlinkSync(path);
    } catch {
      // another session's start may have removed it first
    }
  }
}
