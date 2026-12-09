import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { branchNames, touches } from '../overlap.mjs';
import { roleFile } from './role.mjs';
import { run } from './run.mjs';
import { readSettings } from './settings.mjs';

/**
 * The board of work in flight: one entry per branch being worked on in a
 * project, in one small file per repo under the data folder, shared by every
 * session on this computer. Every change to the file is made under a lock.
 *
 * `clone` is the git folder of the clone the work lives in; `seen` is set the
 * first time `board()` finds the branch there. Only an entry of this clone
 * that was seen can be found gone.
 *
 * @typedef {'building' | 'handed-over'} WorkState
 * @typedef {{ branch: string, sessionId: string | null, title: string, issues: number[], paths: string[],
 *   state: WorkState, since: string, clone: string | null, seen: boolean }} Entry
 * @typedef {Entry & { files: string[], overlapsWith: string[] }} Row
 */

export const WORK_STATES = Object.freeze(['building', 'handed-over']);

const LOCK_WAIT_MS = 2000;
const LOCK_STALE_MS = 30_000;
const LOCK_RETRY_MS = 25;

/**
 * The file that holds a repo's board: `<dataDir>/work/<owner>__<name>.json`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {string}
 */
export function workFile(dataDir, repo) {
  return join(dataDir, 'work', basename(roleFile(dataDir, repo)));
}

/**
 * The clone a folder belongs to: its absolute common git folder, the same
 * from the main checkout and from any of its worktrees.
 * @param {string} dir
 * @returns {string}
 */
export function cloneOf(dir) {
  return resolve(run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir }));
}

const sameClone = (a, b) =>
  Boolean(a && b) && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

const isText = (v) => typeof v === 'string' && v !== '';
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const isPlain = (v) => isText(v) && !CONTROL.test(v);

/** An entry as stored, or null when it is not one. */
function cleanEntry(obj) {
  if (!isPlain(obj?.branch)) return null;
  return {
    branch: obj.branch,
    sessionId: isText(obj.sessionId) ? obj.sessionId : null,
    title: isText(obj.title) ? obj.title : obj.branch,
    issues: Array.isArray(obj.issues) ? obj.issues.filter((n) => Number.isInteger(n) && n > 0) : [],
    paths: Array.isArray(obj.paths) ? obj.paths.filter(isPlain) : [],
    state: WORK_STATES.includes(obj.state) ? obj.state : 'building',
    since: String(obj.since ?? ''),
    clone: isPlain(obj.clone) ? obj.clone : null,
    seen: obj.seen === true,
  };
}

/** The entries in a board file. A missing file or one that is not JSON is empty; any other error is thrown. */
function readFile(file) {
  let list;
  try {
    list = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return [];
    throw err;
  }
  return Array.isArray(list) ? list.map(cleanEntry).filter(Boolean) : [];
}

/**
 * Every entry on a repo's board. A missing file, or one that is not valid
 * JSON, reads as empty; a file that cannot be read throws.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @returns {Entry[]}
 */
export function readWork(dataDir, repo) {
  return readFile(workFile(dataDir, repo));
}

/** Write the board whole: to a file beside it, then renamed over it. */
function writeFile(file, entries) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(entries, null, 2)}\n`);
  try {
    renameSync(temp, file);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Run `change` on the board's entries under the board's lock, and write what
 * it returns, unless it returns null. The lock is a file beside the board,
 * waited for up to two seconds; one older than thirty seconds is stale and
 * taken over.
 * @template T
 * @param {string} dataDir
 * @param {string} repo
 * @param {(entries: Entry[]) => { entries: Entry[] | null, result: T }} change
 * @returns {T}
 */
function changeWork(dataDir, repo, change) {
  const file = workFile(dataDir, repo);
  const lock = `${file}.lock`;
  mkdirSync(dirname(file), { recursive: true });
  const until = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lock, 'wx'));
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    try {
      if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) {
        // Move the stale lock aside first, so only one taker removes it.
        const aside = `${lock}.${process.pid}.${Date.now()}.stale`;
        renameSync(lock, aside);
        rmSync(aside, { force: true });
        continue;
      }
    } catch {
      continue; // the lock went away, or another taker moved it: try again
    }
    if (Date.now() > until) throw new Error(`the board is busy: another session holds ${lock}; try again`);
    pause(LOCK_RETRY_MS);
  }
  try {
    const { entries, result } = change(readFile(file));
    if (entries) writeFile(file, entries);
    return result;
  } finally {
    rmSync(lock, { force: true });
  }
}

/**
 * Put a branch on the board as `building`, replacing any entry for it. The
 * entry keeps its `since` and `seen`, and its `title`, `issues`, `paths` and
 * `clone` when they are not passed.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {{ branch: string, sessionId?: string | null, title?: string, issues?: number[], paths?: string[],
 *   clone?: string }} claimed
 * @returns {Entry}
 */
export function claim(dataDir, repo, { branch, sessionId, title, issues, paths, clone }) {
  if (!isPlain(branch)) throw new Error('a claim needs a branch name with no line breaks or control characters');
  return changeWork(dataDir, repo, (entries) => {
    const old = entries.find((e) => e.branch === branch);
    const entry = cleanEntry({
      branch,
      sessionId: sessionId ?? null,
      title: title ?? old?.title,
      issues: issues ?? old?.issues,
      paths: paths ?? old?.paths,
      state: 'building',
      since: old?.since || new Date().toISOString(),
      clone: clone ?? old?.clone,
      seen: old?.seen ?? false,
    });
    return { entries: [...entries.filter((e) => e.branch !== branch), entry], result: entry };
  });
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
  return changeWork(dataDir, repo, (entries) => {
    const entry = entries.find((e) => e.branch === branch);
    if (!entry) throw new Error(`there is no work on the board for ${branch}`);
    entry.state = state;
    return { entries, result: entry };
  });
}

/**
 * Take a branch off the board. A branch not on it is no error.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {string} branch
 */
export function drop(dataDir, repo, branch) {
  changeWork(dataDir, repo, (entries) => {
    const kept = entries.filter((e) => e.branch !== branch);
    return { entries: kept.length === entries.length ? null : kept, result: undefined };
  });
}

/** Whether two areas (claimed paths and changed files) share a file or a folder. */
function sharesArea(a, b) {
  return a.some((x) => b.some((y) => touches(x, y) || touches(y, x)));
}

/** A path as git shows it, with no trailing slash; '' for none. */
const areaPath = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

/**
 * The board as it stands, with the files each branch has changed since its
 * merge base with the main ref and the other entries whose area shares a
 * file or folder with its own. The main ref is `origin/<main>` when it
 * exists, else the local main branch, as for `overlap`.
 *
 * Clean-up touches only entries of this clone: one leaves the file when it
 * is handed over and its branch is in the main ref, or when its branch was
 * seen here before and is gone now. An entry of another clone, or whose
 * branch was never seen, is listed as it is, with no files.
 *
 * `afterReading` runs once the board is read and the clean-up decided, before
 * it is written; it is there for tests.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {{ afterReading?: () => void }} [opts]
 * @returns {Row[]}
 */
export function board(projectDir, dataDir, { afterReading } = {}) {
  const top = run('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir });
  const { repo } = readSettings(top);
  const clone = cloneOf(top);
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
  const mainRef = exists(`refs/remotes/origin/${names.main}`) ? `refs/remotes/origin/${names.main}` : `refs/heads/${names.main}`;
  if (!exists(mainRef)) throw new Error(`there is no ${names.main} branch to compare with`);

  const done = new Map(); // branch → the `since` of the entry decided done
  const nowSeen = new Set();
  const rows = [];
  for (const entry of readWork(dataDir, repo)) {
    const mine = sameClone(entry.clone, clone);
    const ref = mine ? [`refs/heads/${entry.branch}`, `refs/remotes/origin/${entry.branch}`].find(exists) : undefined;
    if (!ref) {
      if (mine && entry.seen) done.set(entry.branch, entry.since);
      else rows.push({ ...entry, files: [], overlapsWith: [] });
      continue;
    }
    let merged = false;
    try {
      git('merge-base', '--is-ancestor', ref, mainRef);
      merged = true;
    } catch {
      // not in the main ref
    }
    if (merged && entry.state === 'handed-over') {
      done.set(entry.branch, entry.since);
      continue;
    }
    if (!entry.seen) nowSeen.add(entry.branch);
    let files = [];
    try {
      files = git('diff', '--name-only', '--no-renames', `${mainRef}...${ref}`).split('\n').map((l) => l.trim()).filter(Boolean).sort();
    } catch {
      // no merge base with the main ref: nothing to list
    }
    rows.push({ ...entry, seen: true, files, overlapsWith: [] });
  }

  afterReading?.();

  if (done.size || nowSeen.size) {
    // Re-read under the lock and change only the branches decided above.
    changeWork(dataDir, repo, (entries) => ({
      entries: entries
        .filter((e) => done.get(e.branch) !== e.since)
        .map((e) => (nowSeen.has(e.branch) && sameClone(e.clone, clone) ? { ...e, seen: true } : e)),
      result: undefined,
    }));
  }

  const areas = rows.map((r) => [...r.paths.map(areaPath), ...r.files].filter(Boolean));
  rows.forEach((r, i) => {
    r.overlapsWith = rows.filter((other, j) => j !== i && sharesArea(areas[i], areas[j])).map((o) => o.branch);
  });
  return rows;
}
