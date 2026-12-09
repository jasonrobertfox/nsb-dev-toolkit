import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Who holds the release manager role for a repo: the one session that may
 * push the live branches. One small file per repo under the data folder.
 *
 * @typedef {{ sessionId: string, title: string, since: string }} Role
 */

const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;

/**
 * The file that holds a repo's role: `<dataDir>/roles/<owner>__<name>.json`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {string}
 */
export function roleFile(dataDir, repo) {
  const match = REPO.exec(repo ?? '');
  if (!match) throw new Error(`the repo must be "owner/name", not "${repo}"`);
  return join(dataDir, 'roles', `${match[1]}__${match[2]}.json`);
}

/**
 * The session holding the role, or null when none does. A file that does not
 * name a session reads as null.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {Role | null}
 */
export function readRole(dataDir, repo) {
  let obj;
  try {
    obj = JSON.parse(readFileSync(roleFile(dataDir, repo), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return null;
    throw err;
  }
  const isText = (v) => typeof v === 'string' && v !== '';
  if (!isText(obj?.sessionId)) return null;
  return { sessionId: obj.sessionId, title: isText(obj.title) ? obj.title : obj.sessionId, since: String(obj.since ?? '') };
}

/**
 * Give the role to a session, replacing whoever held it.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {{ sessionId: string, title: string }} who
 * @returns {Role}
 */
export function takeRole(dataDir, repo, who) {
  const file = roleFile(dataDir, repo);
  /** @type {Role} */
  const role = { sessionId: who.sessionId, title: who.title, since: new Date().toISOString() };
  mkdirSync(join(dataDir, 'roles'), { recursive: true });
  writeFileSync(file, `${JSON.stringify(role, null, 2)}\n`);
  return role;
}

/**
 * Leave the role empty.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 */
export function dropRole(dataDir, repo) {
  rmSync(roleFile(dataDir, repo), { force: true });
}
