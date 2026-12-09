import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { branchNames, touches } from '../overlap.mjs';
import { roleFile } from './role.mjs';
import { run } from './run.mjs';
import { readSettings } from './settings.mjs';

/**
 * The board of work in flight: one entry per branch being worked on in a
 * project, in one small file per repo under the data folder, shared by every
 * session on this computer.
 *
 * @typedef {'building' | 'handed-over'} WorkState
 * @typedef {{ branch: string, sessionId: string | null, title: string, issues: number[], paths: string[],
 *   state: WorkState, since: string }} Entry
 * @typedef {Entry & { files: string[], overlapsWith: string[] }} Row
 */

export const WORK_STATES = Object.freeze(['building', 'handed-over']);

/**
 * The file that holds a repo's board: `<dataDir>/work/<owner>__<name>.json`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {string}
 */
export function workFile(dataDir, repo) {
  return join(dataDir, 'work', basename(roleFile(dataDir, repo)));
}

const isText = (v) => typeof v === 'string' && v !== '';

/** An entry as stored, or null when it is not one. */
function cleanEntry(obj) {
  if (!isText(obj?.branch)) return null;
  return {
    branch: obj.branch,
    sessionId: isText(obj.sessionId) ? obj.sessionId : null,
    title: isText(obj.title) ? obj.title : obj.branch,
    issues: Array.isArray(obj.issues) ? obj.issues.filter((n) => Number.isInteger(n) && n > 0) : [],
    paths: Array.isArray(obj.paths) ? obj.paths.filter(isText) : [],
    state: WORK_STATES.includes(obj.state) ? obj.state : 'building',
    since: String(obj.since ?? ''),
  };
}

/**
 * Every entry on a repo's board. A missing, unreadable or corrupt file reads as empty.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {Entry[]}
 */
export function readWork(dataDir, repo) {
  const file = workFile(dataDir, repo);
  let list;
  try {
    list = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  return Array.isArray(list) ? list.map(cleanEntry).filter(Boolean) : [];
}

/** Write the board whole: to a file beside it, then renamed over it. */
function writeWork(dataDir, repo, entries) {
  const file = workFile(dataDir, repo);
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(entries, null, 2)}\n`);
  renameSync(temp, file);
}

/**
 * Put a branch on the board as `building`, replacing any entry for it. The
 * entry keeps its `since`, and its `issues`, `paths` and `title` when they are not passed.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {{ branch: string, sessionId?: string | null, title?: string, issues?: number[], paths?: string[] }} claimed
 * @returns {Entry}
 */
export function claim(dataDir, repo, { branch, sessionId, title, issues, paths }) {
  if (!isText(branch)) throw new Error('a claim needs a branch');
  const entries = readWork(dataDir, repo);
  const old = entries.find((e) => e.branch === branch);
  const entry = cleanEntry({
    branch,
    sessionId: sessionId ?? null,
    title: title ?? old?.title,
    issues: issues ?? old?.issues,
    paths: paths ?? old?.paths,
    state: 'building',
    since: old?.since || new Date().toISOString(),
  });
  writeWork(dataDir, repo, [...entries.filter((e) => e.branch !== branch), entry]);
  return entry;
}

/**
 * Mark a branch's entry `building` or `handed-over`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {string} branch
 * @param {WorkState} state
 * @returns {Entry}
 */
export function setState(dataDir, repo, branch, state) {
  if (!WORK_STATES.includes(state)) throw new Error(`the state must be building or handed-over, not "${state}"`);
  const entries = readWork(dataDir, repo);
  const entry = entries.find((e) => e.branch === branch);
  if (!entry) throw new Error(`there is no work on the board for ${branch}`);
  entry.state = state;
  writeWork(dataDir, repo, entries);
  return entry;
}

/**
 * Take a branch off the board. A branch not on it is no error.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {string} branch
 */
export function drop(dataDir, repo, branch) {
  const entries = readWork(dataDir, repo);
  const kept = entries.filter((e) => e.branch !== branch);
  if (kept.length !== entries.length) writeWork(dataDir, repo, kept);
}

/** Whether two areas (claimed paths and changed files) share a file or a folder. */
function sharesArea(a, b) {
  return a.some((x) => b.some((y) => touches(x, y) || touches(y, x)));
}

/** A path as git shows it, with no trailing slash; '' for none. */
const areaPath = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

/**
 * The board as it stands: each entry whose branch still exists and is not
 * done, with the files its branch has changed since its merge base with the
 * main ref, and the other entries whose area shares a file or folder with its
 * own. An entry is done, and leaves the file, when its branch is gone, or
 * when it is handed over and its branch is already in the main ref. The main
 * ref is `origin/<main>` when it exists, else the local main branch, as for `overlap`.
 * @param {string} projectDir
 * @param {string} dataDir
 * @returns {Row[]}
 */
export function board(projectDir, dataDir) {
  const top = run('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir });
  const { repo } = readSettings(top);
  const git = (...args) => run('git', ['-c', 'core.quotepath=off', ...args], { cwd: top });
  const exists = (ref) => {
    try {
      git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return true;
    } catch {
      return false;
    }
  };
  const names = branchNames(top);
  const mainRef = exists(`refs/remotes/origin/${names.main}`) ? `origin/${names.main}` : names.main;
  if (!exists(mainRef)) throw new Error(`there is no ${names.main} branch to compare with`);

  const entries = readWork(dataDir, repo);
  const rows = [];
  for (const entry of entries) {
    const ref = [`refs/heads/${entry.branch}`, `refs/remotes/origin/${entry.branch}`].find(exists);
    if (!ref) continue;
    let merged = false;
    try {
      git('merge-base', '--is-ancestor', ref, mainRef);
      merged = true;
    } catch {
      // not in the main ref
    }
    if (merged && entry.state === 'handed-over') continue;
    let files = [];
    try {
      files = git('diff', '--name-only', `${mainRef}...${ref}`).split('\n').map((l) => l.trim()).filter(Boolean).sort();
    } catch {
      // no merge base with the main ref: nothing to list
    }
    rows.push({ ...entry, files, overlapsWith: [] });
  }

  if (rows.length !== entries.length) writeWork(dataDir, repo, rows.map(({ files, overlapsWith, ...e }) => e));

  const areas = rows.map((r) => [...r.paths.map(areaPath), ...r.files].filter(Boolean));
  rows.forEach((r, i) => {
    r.overlapsWith = rows.filter((other, j) => j !== i && sharesArea(areas[i], areas[j])).map((o) => o.branch);
  });
  return rows;
}
