import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Who a repo's Architect is, so work sessions and other projects know whom
 * to tell (that grants no shipping). One small file per repo under the data
 * folder:
 *
 *   { architect: { sessionId, title, since, agent } }
 *
 * `sessionId` is any agent's own id: a Claude session id, or for Codex
 * `codex-` and its thread id or title. Anything else in the file is dropped
 * the next time an Architect is recorded.
 *
 * @typedef {{ sessionId: string, title: string, since: string, agent: string }} Role
 */

const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;
/** The agent a record names when it names none: every record from 0.9.0 is Claude's. */
const DEFAULT_AGENT = 'claude';
const AGENT_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

const isText = (v) => typeof v === 'string' && v !== '';

/**
 * Whether `name` names an agent: letters, digits and hyphens, any case, not
 * starting with a hyphen (`claude`, `codex`).
 * @param {unknown} name
 * @returns {boolean}
 */
export function isAgentName(name) {
  return typeof name === 'string' && AGENT_NAME.test(name);
}

/**
 * The file that holds a repo's Architect: `<dataDir>/roles/<owner>__<name>.json`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {string}
 */
export function roleFile(dataDir, repo) {
  const match = REPO.exec(repo ?? '');
  if (!match) throw new Error(`the repo must be "owner/name", not "${repo}"`);
  return join(dataDir, 'roles', `${match[1]}__${match[2]}.json`);
}

/** The file's object, or `{}` when there is none or it is not JSON. */
function readRecord(file) {
  let obj;
  try {
    obj = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return {};
    throw err;
  }
  return typeof obj === 'object' && obj !== null && !Array.isArray(obj) ? obj : {};
}

/** The holder an object names, or null when it names no id. */
function holderIn(obj) {
  if (!isText(obj?.sessionId)) return null;
  return {
    sessionId: obj.sessionId,
    title: isText(obj.title) ? obj.title : obj.sessionId,
    since: String(obj.since ?? ''),
    agent: isText(obj.agent) ? obj.agent : DEFAULT_AGENT,
  };
}

/** Write the record whole, through a file renamed into place. */
function writeRecord(dataDir, file, record) {
  mkdirSync(join(dataDir, 'roles'), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(temp, file);
}

/** A new holder from who is asking, now. */
function holderFrom(who) {
  return { sessionId: who.sessionId, title: who.title, since: new Date().toISOString(), agent: who.agent ?? DEFAULT_AGENT };
}

/**
 * The project's Architect, or null when none is recorded.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {Role | null}
 */
export function readArchitect(dataDir, repo) {
  return holderIn(readRecord(roleFile(dataDir, repo)).architect);
}

/**
 * Record the project's Architect, replacing any other.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {{ sessionId: string, title: string, agent?: string }} who
 * @returns {Role}
 */
export function recordArchitect(dataDir, repo, who) {
  const file = roleFile(dataDir, repo);
  const architect = holderFrom(who);
  writeRecord(dataDir, file, { architect });
  return architect;
}
