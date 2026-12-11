import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { withFileLock } from './work.mjs';

/**
 * The dev server ports the toolkit hands out: one per folder (a project's
 * develop checkout or a piece's worktree), unique across every project on this
 * computer, so several dev servers run at once and none wants another's port.
 * The book is one small file in the data folder, changed only under its lock.
 *
 * @typedef {{ folder: string, port: number, since: string }} PortRecord
 */

/** The ports handed out, first and last included. Clear of 3000, 5173 and 8080, the usual defaults. */
export const PORT_RANGE = Object.freeze({ first: 4100, last: 4899 });

/** The book of ports handed out: `<dataDir>/ports.json`. */
export function portsFile(dataDir) {
  return join(dataDir, 'ports.json');
}

/** A folder as one key: its real path where it resolves, lower-cased on Windows. */
function folderKey(folder) {
  let full;
  try {
    full = realpathSync.native(folder);
  } catch {
    full = resolve(folder);
  }
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

/** The book as stored: key → record. A missing or unreadable book is empty. */
function readBook(dataDir) {
  try {
    const obj = JSON.parse(readFileSync(portsFile(dataDir), 'utf8'));
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return {};
    return Object.fromEntries(Object.entries(obj).filter(([, r]) =>
      r && typeof r.folder === 'string' && Number.isInteger(r.port) && r.port >= PORT_RANGE.first && r.port <= PORT_RANGE.last));
  } catch {
    return {};
  }
}

function writeBook(dataDir, book) {
  const file = portsFile(dataDir);
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(book, null, 2)}\n`);
  renameSync(temp, file);
}

/** Run `change` on the book under its lock; it may be async. */
function withBook(dataDir, change) {
  mkdirSync(dataDir, { recursive: true });
  return withFileLock(`${portsFile(dataDir)}.lock`, () => change(readBook(dataDir)));
}

/**
 * Every port handed out.
 * @param {string} dataDir
 * @returns {PortRecord[]}
 */
export function readPorts(dataDir) {
  return Object.values(readBook(dataDir));
}

/** Whether a server can listen on `port` at `host` right now. */
function canListen(port, host) {
  return new Promise((done) => {
    const server = createServer();
    server.once('error', () => done(false));
    server.listen({ port, host, exclusive: true }, () => server.close(() => done(true)));
  });
}

/**
 * Whether nothing listens on `port`: a server can listen on it on 127.0.0.1
 * and on every address.
 * @param {number} port
 * @returns {Promise<boolean>}
 */
export async function portFree(port) {
  return (await canListen(port, '127.0.0.1')) && (await canListen(port, '0.0.0.0'));
}

/**
 * The folder's port: the one it was given before, else the lowest port in
 * the range no folder holds and nothing listens on, recorded for it. A record
 * whose folder no longer exists is dropped first, so its port comes back.
 * @param {string} dataDir
 * @param {string} folder
 * @param {{ isFree?: (port: number) => Promise<boolean> }} [opts]
 * @returns {Promise<number>}
 */
export function takePort(dataDir, folder, { isFree = portFree } = {}) {
  const key = folderKey(folder);
  return withBook(dataDir, async (book) => {
    if (book[key]) return book[key].port;
    for (const [k, r] of Object.entries(book)) if (!existsSync(r.folder)) delete book[k];
    const held = new Set(Object.values(book).map((r) => r.port));
    for (let port = PORT_RANGE.first; port <= PORT_RANGE.last; port += 1) {
      if (held.has(port) || !(await isFree(port))) continue;
      book[key] = { folder: resolve(folder), port, since: new Date().toISOString() };
      writeBook(dataDir, book);
      return port;
    }
    throw new Error(`no dev server port is free between ${PORT_RANGE.first} and ${PORT_RANGE.last}`);
  });
}

/**
 * Give a folder's port back, as the sweep does when it removes a worktree.
 * @param {string} dataDir
 * @param {string} folder
 * @returns {number | null} the port given back, or null when it had none
 */
export function givePortBack(dataDir, folder) {
  if (!existsSync(portsFile(dataDir))) return null;
  const key = folderKey(folder);
  return withBook(dataDir, (book) => {
    // The folder may be gone already: match its key as recorded, or its path as given.
    const at = book[key] ? key : Object.keys(book).find((k) => folderKey(book[k].folder) === key);
    if (!at) return null;
    const { port } = book[at];
    delete book[at];
    writeBook(dataDir, book);
    return port;
  });
}
