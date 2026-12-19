import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { branchNames, touches } from '../overlap.mjs';
import { baseRef, finishedRefs } from './base.mjs';
import { isAgentName, roleFile } from './role.mjs';
import { run } from './run.mjs';
import { readSettings } from './settings.mjs';

/**
 * The board of work in flight: one entry per branch being worked on in a
 * project, in one small file per repo under the data folder, shared by every
 * session on this computer. Every change to the file is made under a lock.
 *
 * `clone` is the git folder of the clone the work lives in; `seen` is set the
 * first time `board()` finds the branch there. Only an entry of this clone
 * that was seen can be found gone. `base` is the branch the work was cut
 * from and rebases on, null on an entry made before it was kept. `jobs` is
 * the work its session handed to another agent, such as Codex: each one
 * running until it is ended, and kept, ended, until the entry leaves the board.
 *
 * @typedef {'building' | 'handed-over'} WorkState
 * @typedef {{ ref: string | null, agent: string, task: string, log: string | null, since: string,
 *   ended: string | null, result: 'ok' | 'failed' | null }} Job
 * @typedef {{ branch: string, sessionId: string | null, title: string, issues: number[], paths: string[],
 *   state: WorkState, since: string, clone: string | null, seen: boolean, base: string | null, jobs: Job[] }} Entry
 * @typedef {Entry & { files: string[], overlapsWith: string[] }} Row
 */

export const WORK_STATES = Object.freeze(['building', 'handed-over']);
export const JOB_RESULTS = Object.freeze(['ok', 'failed']);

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
/** An agent's name, by the role record's rule: letters, digits and hyphens, any case. */
const isAgent = (v) => typeof v === 'string' && isAgentName(v);

/** A job as stored, or null when it is not one. */
function cleanJob(obj) {
  if (!isAgent(obj?.agent) || !isPlain(obj?.task)) return null;
  return {
    ref: isPlain(obj.ref) ? obj.ref : null,
    agent: obj.agent,
    task: obj.task,
    log: isPlain(obj.log) ? obj.log : null,
    since: String(obj.since ?? ''),
    ended: isText(obj.ended) ? obj.ended : null,
    result: JOB_RESULTS.includes(obj.result) ? obj.result : null,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');

/**
 * An ISO time in local time as "17 Dec 14:02", or as it is when it is not a time.
 * @param {string} iso
 * @returns {string}
 */
export function shortTime(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return String(iso);
  return `${t.getDate()} ${MONTHS[t.getMonth()]} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
}

/**
 * The jobs of an entry still running, oldest first.
 * @param {{ jobs?: Job[] }} entry
 * @returns {Job[]}
 */
export function runningJobs(entry) {
  return (entry?.jobs ?? []).filter((job) => job.ended === null);
}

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
    base: isPlain(obj.base) ? obj.base : null,
    jobs: Array.isArray(obj.jobs) ? obj.jobs.map(cleanJob).filter(Boolean) : [],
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
 * The file calls the lock makes, gathered so a test can make one fail.
 * Not for other use.
 */
export const lockFs = { openSync, writeSync, closeSync, statSync, renameSync, readFileSync, rmSync, mkdirSync };

/** Thrown when another session holds the board's lock for longer than the wait. */
export class BoardBusyError extends Error {
  constructor(lock) {
    super(`the board is busy: another session holds ${lock}; try again`);
    this.name = 'BoardBusyError';
  }
}

/** Make the lock file holding `token`; false when it exists. Other failures throw. */
function makeLock(lock, token) {
  let fd;
  try {
    fd = lockFs.openSync(lock, 'wx');
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
  try {
    lockFs.writeSync(fd, token);
  } finally {
    lockFs.closeSync(fd);
  }
  return true;
}

/** The token a lock file holds, or null when it cannot be read. */
function tokenOf(path) {
  try {
    return lockFs.readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Take the board's lock, a file beside it holding this taker's random token.
 * Waits up to two seconds, then throws BoardBusyError. A lock older than
 * thirty seconds is stale: it is moved aside and, only if what was moved is
 * the stale lock looked at, removed. The deadline is checked on every pass.
 * Only a lock just released, or the board's folder just made again (once),
 * skips the pause; any other failure waits like a held lock, so this never spins.
 * @returns {string} the token, for releaseLock
 */
function takeLock(lock) {
  const token = randomUUID();
  const until = Date.now() + LOCK_WAIT_MS;
  let remade = false;
  for (;;) {
    let quick = false; // skip the pause: only when the lock was just released, or its folder just remade
    let made = null;
    try {
      made = makeLock(lock, token);
    } catch (err) {
      if (err.code === 'ENOENT' && !remade) {
        // The board's folder went away: make it again, once, and retry under the same deadline.
        remade = true;
        try {
          lockFs.mkdirSync(dirname(lock), { recursive: true });
          quick = true;
        } catch {
          // wait below
        }
      }
    }
    if (made) return token;
    if (made === false) {
      let step = 'stat';
      try {
        const { mtimeMs } = lockFs.statSync(lock);
        if (Date.now() - mtimeMs > LOCK_STALE_MS) {
          // Knowingly left: a stale lock replaced by a live one between the stat and the rename, with a third
          // taker arriving before the put-back, can leave two holders. It needs a crashed holder and three
          // sessions within microseconds; the board is advisory, and the cost is one lost board entry.
          const stale = tokenOf(lock);
          const aside = `${lock}.${randomUUID()}.stale`;
          step = 'rename';
          lockFs.renameSync(lock, aside);
          step = 'check';
          const moved = tokenOf(aside);
          if (moved !== null && moved === stale && lockFs.statSync(aside).mtimeMs === mtimeMs) {
            lockFs.rmSync(aside, { force: true });
            quick = true;
          } else if (moved === null) {
            lockFs.renameSync(aside, lock); // unreadable: put it back as it was and wait
          } else {
            // A new holder's lock was moved, not the stale one: give it back if the place is free.
            try {
              makeLock(lock, moved);
            } catch {
              // nothing more to do: the wait below backs off
            }
            lockFs.rmSync(aside, { force: true });
          }
        }
      } catch (err) {
        // The lock was released between two steps: try again at once.
        quick = err.code === 'ENOENT' && (step === 'stat' || step === 'rename');
      }
    }
    if (Date.now() > until) throw new BoardBusyError(lock);
    if (!quick) pause(LOCK_RETRY_MS);
  }
}

/** Remove the lock only while it still holds this taker's token. */
function releaseLock(lock, token) {
  if (tokenOf(lock) === token) lockFs.rmSync(lock, { force: true });
}

/**
 * Run `fn` holding the board's kind of lock on any file (`lock`, made beside
 * what it guards), and release it once `fn` returns or, when it returns a
 * promise, once that settles. Throws BoardBusyError after two seconds' wait.
 * @template T
 * @param {string} lock
 * @param {() => T} fn
 * @returns {T}
 */
export function withFileLock(lock, fn) {
  const token = takeLock(lock);
  let result;
  try {
    result = fn();
  } catch (err) {
    releaseLock(lock, token);
    throw err;
  }
  if (result && typeof result.then === 'function') {
    return result.finally(() => releaseLock(lock, token));
  }
  releaseLock(lock, token);
  return result;
}

/**
 * Run `change` on the board's entries under the board's lock, and write what
 * it returns, unless it returns null.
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
  const token = takeLock(lock);
  try {
    const { entries, result } = change(readFile(file));
    if (entries) writeFile(file, entries);
    return result;
  } finally {
    releaseLock(lock, token);
  }
}

/** Whether a ref names a commit in the clone whose git folder is `clone`. */
function refIn(clone, ref) {
  try {
    run('git', ['--git-dir', clone, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/** The local branch if present, otherwise origin's copy. */
function branchRef(clone, branch) {
  return [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`].find((ref) => refIn(clone, ref));
}

/** Look for one commit absent from origin/develop, even if it changed no files. */
function hasOwnCommits(clone, ref) {
  const develop = 'refs/remotes/origin/develop';
  if (!refIn(clone, develop)) return false;
  return Boolean(run('git', ['--git-dir', clone, 'rev-list', '-1', `${develop}..${ref}`, '--']));
}

/**
 * Put a branch on the board as `building`, replacing any entry for it. The
 * entry keeps its `since`, and its `title`, `issues`, `paths`, `clone` and
 * `base` (the branch it was cut from and rebases on) when they are not passed. It is `seen` when its branch already exists in
 * the claiming clone, or was seen before in the same clone. A branch or path
 * with a line break or control character is refused. Once the branch has
 * commits beyond origin/develop, a new claim cannot add issues.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {{ branch: string, sessionId?: string | null, title?: string, issues?: number[], paths?: string[],
 *   clone?: string, base?: string }} claimed
 * @returns {Entry}
 */
export function claim(dataDir, repo, { branch, sessionId, title, issues, paths, clone, base }) {
  if (!isPlain(branch)) throw new Error('a claim needs a branch name with no line breaks or control characters');
  const bad = (paths ?? []).find((p) => !isPlain(p));
  if (bad !== undefined) throw new Error(`a claimed path must be text, not empty, with no line breaks or control characters, not ${JSON.stringify(bad)}`);
  const currentRef = clone ? branchRef(clone, branch) : null;
  return changeWork(dataDir, repo, (entries) => {
    const old = entries.find((e) => e.branch === branch);
    // A claim in a clone where the branch already exists counts as seen; one from another clone starts again.
    const keepSeen = old?.seen && (!clone || sameClone(old.clone, clone));
    const entry = cleanEntry({
      branch,
      sessionId: sessionId ?? null,
      title: title ?? old?.title,
      issues: issues ?? old?.issues,
      paths: paths ?? old?.paths,
      state: 'building',
      since: old?.since || new Date().toISOString(),
      clone: clone ?? old?.clone,
      seen: Boolean(currentRef || keepSeen),
      base: base ?? old?.base,
      jobs: old?.jobs,
    });
    const added = old && entry.issues.find((n) => !old.issues.includes(n));
    if (added && entry.clone) {
      const ref = clone ? currentRef : branchRef(entry.clone, branch);
      if (ref && hasOwnCommits(entry.clone, ref)) {
        throw new Error(`${branch} already has commits beyond origin/develop. For #${added}, file it as its own issue.`);
      }
    }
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

/** Refuse a job's text that is given but is not plain, one line. */
function plainOrNone(value, what) {
  if (value === undefined || value === null) return null;
  if (!isPlain(value)) throw new Error(`a job's ${what} must be text, not empty, with no line breaks or control characters`);
  return value;
}

/**
 * Start a job on a branch's entry: work its session handed to another agent.
 * Refused when the branch is not on the board, when a running job already has
 * the same `ref`, and for an agent that is not letters, digits and hyphens.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {string} branch
 * @param {{ agent: string, task: string, log?: string | null, ref?: string | null }} job
 * @returns {Job}
 */
export function startJob(dataDir, repo, branch, { agent, task, log, ref }) {
  if (!isAgent(agent)) throw new Error(`a job's agent must be a name of letters, digits and hyphens, not ${JSON.stringify(agent ?? '')}`);
  if (!isText(task)) throw new Error('a job needs its task: what the agent is doing');
  const job = {
    ref: plainOrNone(ref, 'ref'),
    agent,
    task: plainOrNone(task, 'task'),
    log: plainOrNone(log, 'log'),
    since: new Date().toISOString(),
    ended: null,
    result: null,
  };
  return changeWork(dataDir, repo, (entries) => {
    const entry = entries.find((e) => e.branch === branch);
    if (!entry) throw new Error(`there is no work on the board for ${branch}`);
    if (job.ref !== null && runningJobs(entry).some((j) => j.ref === job.ref)) {
      throw new Error(`the job ${job.ref} is already running on ${branch}`);
    }
    entry.jobs = [...entry.jobs, job];
    return { entries, result: job };
  });
}

/**
 * End a running job on a branch's entry: the one `ref` names or, with no
 * `ref`, the only one running. Its result is `ok` unless given as `failed`.
 * @param {string} dataDir
 * @param {string} repo  owner/name
 * @param {string} branch
 * @param {{ ref?: string | null, result?: 'ok' | 'failed' }} which
 * @returns {Job}
 */
export function endJob(dataDir, repo, branch, { ref, result = 'ok' } = {}) {
  if (!JOB_RESULTS.includes(result)) throw new Error(`a job's result must be ok or failed, not "${result}"`);
  return changeWork(dataDir, repo, (entries) => {
    const entry = entries.find((e) => e.branch === branch);
    if (!entry) throw new Error(`there is no work on the board for ${branch}`);
    const running = runningJobs(entry);
    let job;
    if (ref !== undefined && ref !== null) {
      job = running.find((j) => j.ref === ref);
      if (!job) throw new Error(`there is no job ${ref} running on ${branch}`);
    } else if (running.length === 1) {
      [job] = running;
    } else if (running.length === 0) {
      throw new Error(`there is no job running on ${branch}`);
    } else {
      const named = running.map((j) => j.ref ?? j.task).join(', ');
      throw new Error(`${running.length} jobs are running (${named}) on ${branch}: name the one that ended with --ref`);
    }
    job.ended = new Date().toISOString();
    job.result = result;
    return { entries, result: job };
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
 * merge base with the project's base and the other entries whose area shares
 * a file or folder with its own. The base is `origin/<develop>` where the
 * project has one, else `origin/<main>`, else the local main branch, as for
 * `overlap`.
 *
 * Clean-up touches only entries of this clone: one leaves the file when it
 * is handed over and its branch is in origin's develop or main (lib/base.mjs's
 * `finishedRefs`), so a piece on develop counts as finished, or when its branch was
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
  const exists = (ref) => refIn(clone, ref);
  const names = branchNames(top);
  const mainRef = baseRef(exists, names);
  if (!mainRef) throw new Error(`there is no ${names.main} branch to compare with`);
  const finished = finishedRefs(exists, names);

  const done = new Map(); // branch → the `since` of the entry decided done
  const nowSeen = new Set();
  const rows = [];
  for (const entry of readWork(dataDir, repo)) {
    const mine = sameClone(entry.clone, clone);
    const ref = mine ? branchRef(clone, entry.branch) : undefined;
    if (!ref) {
      if (mine && entry.seen) done.set(entry.branch, entry.since);
      else rows.push({ ...entry, files: [], overlapsWith: [] });
      continue;
    }
    const merged = finished.some((into) => {
      try {
        git('merge-base', '--is-ancestor', ref, into);
        return true;
      } catch {
        return false; // not finished there
      }
    });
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
    // Re-read under the lock and change only the branches decided above. When
    // another session holds the lock, the clean-up waits for the next reading.
    try {
      changeWork(dataDir, repo, (entries) => ({
        entries: entries
          .filter((e) => done.get(e.branch) !== e.since)
          .map((e) => (nowSeen.has(e.branch) && sameClone(e.clone, clone) ? { ...e, seen: true } : e)),
        result: undefined,
      }));
    } catch (err) {
      if (!(err instanceof BoardBusyError)) throw err;
    }
  }

  const areas = rows.map((r) => [...r.paths.map(areaPath), ...r.files].filter(Boolean));
  rows.forEach((r, i) => {
    r.overlapsWith = rows.filter((other, j) => j !== i && sharesArea(areas[i], areas[j])).map((o) => o.branch);
  });
  return rows;
}
