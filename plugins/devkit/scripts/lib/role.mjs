import { join } from 'node:path';

// A repo's file name under the data folder, and what names an agent. The
// board (lib/work.mjs) and each page's address (lib/address.mjs) are kept one
// file per repo, named here.

const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;
const AGENT_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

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
 * A repo's file in a folder of the data folder: `<dataDir>/roles/<owner>__<name>.json`;
 * callers keep its name and put it in their own folder.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {string}
 */
export function roleFile(dataDir, repo) {
  const match = REPO.exec(repo ?? '');
  if (!match) throw new Error(`the repo must be "owner/name", not "${repo}"`);
  return join(dataDir, 'roles', `${match[1]}__${match[2]}.json`);
}
