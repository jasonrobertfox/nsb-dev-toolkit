#!/usr/bin/env node
// Where one project stands: what is live, the next release, each open issue
// at its status, and what is waiting on Jason. Each status is the roadmap's
// (roadmap.mjs's statusesOf, from the board, the labels and the open pull
// requests): there is no second reading of them. It only reads: the
// project's settings, its local version tags, through gh its open issues and
// pull requests, and the board of work in flight in the toolkit's data folder;
// and the board's pieces whose pull request was merged outside its session.
// Usage: node standing.mjs --cwd <dir> --data <dir> [--json]

import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { mergedPieces } from './finish.mjs';
import { readLanes, worktreesOf } from './lib/lanes.mjs';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { readWork, runningJobs } from './lib/work.mjs';
import { nextVersion } from './next-version.mjs';
import { ISSUE_LIMIT, statusesOf } from './roadmap.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{
 *   project: string, folder: string, repo: string,
 *   live: { version: string, date: string } | null,
 *   next: string,
 *   items: Item[],
 *   progress: { total: number, building: number, waiting: number, stale: number, merged: number },
 *   later: number,
 *   needsYou: { number: number | null, title: string, why: string, url: string | null }[],
 *   batches: Batch[],
 *   plans: Plan[],
 *   jobs: RunningJob[],
 *   afterMerge: { branch: string, pullRequest: number }[],
 *   lastWork: string | null,
 *   readAt: string,
 *   problems: string[],
 * }} Standing
 * @typedef {{ number: number, title: string, status: string, url: string, pullRequest: number | null,
 *   draft: boolean | null, checks: string | null, work: Work | null, session: string | null }} Item
 *   an open issue at the roadmap's status: waiting on you, building, stale, merged or not started; its
 *   pull request's draft and checks where one waits on him; `work` on a piece's lead issue while it is built
 * @typedef {{ commits: number, at: string | null, subject: string | null, plan: { done: number, total: number } | null }} Work
 *   how far a piece being built has come: its commits past origin's develop, the last one's time and subject,
 *   and its plan's tasks ticked of all
 * @typedef {{ branch: string, title: string, state: string, issues: number[] }} Batch
 * @typedef {{ branch: string, issues: number[], lanes: import('./lib/lanes.mjs').Lane[] }} Plan
 * @typedef {{ branch: string, issues: number[], agent: string, task: string, since: string, log: string | null,
 *   ref: string | null }} RunningJob  a job another agent, such as Codex, is running for a piece
 */

const VERSION_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** The roadmap's statuses, in the order the items are listed: waiting on you first, not started last. */
export const LISTED = Object.freeze(['waiting on you', 'building', 'stale', 'merged', 'not started']);
const [WAITING, BUILDING, STALE, MERGED, NOT_STARTED] = LISTED;

export const WAITING_ON_LOOK = 'waiting on you';
export const READY_TO_SHIP = 'everything is merged: ready to ship on your yes';

const DETAIL_WIDTH = 120;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Text with the user's home folder shown as ~.
 * @param {string} text
 * @returns {string}
 */
export function homeAsTilde(text) {
  let out = String(text);
  const home = homedir();
  if (home) {
    const flags = process.platform === 'win32' ? 'gi' : 'g';
    for (const form of new Set([home, home.replace(/\\/g, '/')])) {
      out = out.replace(new RegExp(escapeRegExp(form), flags), '~');
    }
  }
  return out;
}

/**
 * One problem line: a plain reason, then the error's first line cut to 120
 * characters, with the user's home folder shown as ~.
 * @param {string} reason
 * @param {unknown} err
 * @returns {string}
 */
export function problemLine(reason, err) {
  let detail = homeAsTilde(String(err?.message ?? err).split('\n')[0].trim());
  if (detail.length > DETAIL_WIDTH) detail = `${detail.slice(0, DETAIL_WIDTH - 1)}…`;
  return `${reason}: ${detail}`;
}

/** The highest version tag, or null. */
function highestVersion(tags) {
  return tags
    .map((tag) => ({ tag, m: VERSION_TAG.exec(tag) }))
    .filter(({ m }) => m)
    .sort((a, b) => b.m[1] - a.m[1] || b.m[2] - a.m[2] || b.m[3] - a.m[3])[0]?.tag ?? null;
}

/**
 * The sessions on the board that work on more than one of the project's
 * items: each one's branch, title, state and the items it works on, in the
 * order it claimed them, its lead issue first. An issue claimed by two
 * sessions goes to the later claim, the board's last entry for it.
 * @param {import('./lib/work.mjs').Entry[]} entries  the board, oldest claim first
 * @param {{ number: number }[]} items
 * @returns {Batch[]}
 */
export function batchesOf(entries, items) {
  const open = new Set(items.map((item) => item.number));
  const taken = new Set();
  const batches = [];
  for (const entry of [...entries].reverse()) {
    const issues = [...new Set(entry.issues)].filter((n) => open.has(n) && !taken.has(n));
    for (const n of issues) taken.add(n);
    if (issues.length > 1) batches.unshift({ branch: entry.branch, title: entry.title, state: entry.state, issues });
  }
  return batches;
}

/**
 * The plans of the pieces being built: for each building entry on the board
 * with issues, the lanes of the plan its worktree is building, when it has
 * one. Progress is a nicety: anything missing or failing gives no plan, and
 * no problem line.
 * @param {import('./lib/work.mjs').Entry[]} entries
 * @param {string} projectDir
 * @param {Exec} exec
 * @returns {Plan[]}
 */
export function plansOf(entries, projectDir, exec) {
  const wanted = entries.filter((entry) => entry.state === 'building' && entry.issues.length > 0);
  if (wanted.length === 0) return [];
  let trees;
  try {
    trees = worktreesOf(exec('git', ['worktree', 'list', '--porcelain'], { cwd: projectDir }));
  } catch {
    return [];
  }
  const plans = [];
  for (const { branch, issues } of wanted) {
    const folder = trees.get(branch);
    const lanes = folder === undefined ? null : readLanes(folder);
    if (lanes !== null) plans.push({ branch, issues: [...issues], lanes });
  }
  return plans;
}

/**
 * How far each piece being built has come, from local git and the board
 * only: for each building entry whose branch is here, on its lead issue still
 * building, its commits past origin's develop, the last one's time and subject,
 * and its plan's tasks (a plan the branch adds under docs/superpowers/plans,
 * read from its worktree where there is one, else from the branch) ticked of
 * all. Progress is a nicety: anything missing or failing gives none, and no problem line.
 * @param {import('./lib/work.mjs').Entry[]} entries
 * @param {{ number: number, status: string }[]} items
 * @param {string} projectDir
 * @param {string} develop
 * @param {Exec} exec
 * @returns {{ lead: number, work: Work }[]}
 */
export function workOf(entries, items, projectDir, develop, exec) {
  const building = new Set(items.filter((item) => item.status === 'building').map((item) => item.number));
  const wanted = entries.filter((entry) => entry.state === 'building' && entry.issues.some((n) => building.has(n)));
  if (!wanted.length) return [];
  const git = (...args) => exec('git', args, { cwd: projectDir });
  let trees = new Map();
  try {
    trees = worktreesOf(git('worktree', 'list', '--porcelain'));
  } catch {
    // no worktrees known: plans are read from the branches
  }
  const base = `refs/remotes/origin/${develop}`;
  const found = [];
  for (const entry of wanted) {
    try {
      const ref = `refs/heads/${entry.branch}`;
      const commits = Number(git('rev-list', '--count', `${base}..${ref}`));
      const [at, subject] = commits > 0 ? git('log', '-1', '--format=%cI%x1f%s', ref).split('\x1f') : [null, null];
      let plan = null;
      const file = git('diff', '--name-only', '--diff-filter=A', `${base}...${ref}`, '--', 'docs/superpowers/plans').split(/\r?\n/).find((f) => f.endsWith('.md'));
      if (file) {
        const tree = trees.get(entry.branch);
        const text = tree !== undefined && existsSync(join(tree, file)) ? readFileSync(join(tree, file), 'utf8') : git('show', `${ref}:${file}`);
        const boxes = [...text.matchAll(/^\s*[-*] \[([ xX])\]/gm)].map((m) => m[1]);
        if (boxes.length) plan = { done: boxes.filter((b) => b !== ' ').length, total: boxes.length };
      }
      found.push({ lead: entry.issues.find((n) => building.has(n)), work: { commits, at, subject, plan } });
    } catch {
      // the branch is not here, or git cannot say: no progress for it
    }
  }
  return found;
}

/**
 * The jobs running on the board's entries, oldest first.
 * @param {import('./lib/work.mjs').Entry[]} entries
 * @returns {RunningJob[]}
 */
export function jobsOf(entries) {
  return entries
    .flatMap((entry) => runningJobs(entry).map(({ agent, task, since, log, ref }) => ({
      branch: entry.branch, issues: [...entry.issues], agent, task, since, log, ref,
    })))
    .sort((a, b) => String(a.since).localeCompare(String(b.since)));
}

/**
 * Where one project stands. It reads; it changes nothing.
 * @param {string} projectDir
 * @param {Exec} exec  every git and gh call goes through it
 * @param {Date} [now]
 * @param {{ dataDir: string, settings?: import('./lib/settings.mjs').Settings }} opts  dataDir: the toolkit's data folder,
 *   which holds the board. settings: the project's, read elsewhere; none, read from projectDir
 * @returns {Standing}
 * @throws {import('./lib/settings.mjs').SettingsError} when the settings are missing or invalid
 */
export function standing(projectDir, exec, now = new Date(), { dataDir, settings: given } = {}) {
  if (!dataDir) throw new Error('standing needs the toolkit\'s data folder, where the board is: each status reads it');
  const settings = given ?? readSettings(projectDir);
  const problems = [];

  let live = null;
  let next = 'unknown';
  try {
    const tags = exec('git', ['tag', '--list'], { cwd: projectDir }).split('\n').map((t) => t.trim()).filter(Boolean);
    next = nextVersion(tags, 'release');
    const version = highestVersion(tags);
    if (version !== null) {
      const date = exec('git', ['log', '-1', '--format=%cs', `refs/tags/${version}`], { cwd: projectDir }).trim();
      live = { version, date };
    }
  } catch (err) {
    problems.push(problemLine('could not read the version tags', err));
  }

  // When the project was last worked on, for putting the active ones first:
  // its newest commit on any local branch. Only the order uses it, so a failure says nothing.
  let lastWork = null;
  try {
    const newest = exec('git', ['for-each-ref', '--sort=-committerdate', '--count=1',
      '--format=%(committerdate:iso-strict)', 'refs/heads/'], { cwd: projectDir }).trim();
    lastWork = newest === '' ? null : newest;
  } catch {
    // no order to give: the project sorts with the ones never worked on
  }

  // The board first: a status reads it. One that cannot be read is a problem, and reads as empty.
  let entries = [];
  try {
    entries = readWork(dataDir, settings.repo);
  } catch (err) {
    problems.push(problemLine('could not read the board of work in flight', err));
  }

  let items = [];
  let allIssues = false;
  try {
    items = statusesOf(settings.repo, entries, exec)
      .map(({ number, title, url, status, pullRequest, draft, checks }) => ({
        number, title, status, url, pullRequest, draft, checks, work: null,
        // The session holding it on the board, the later claim's, where its "Merge it" button is: none once merged or not started.
        session: status === MERGED || status === NOT_STARTED ? null : entries.findLast((e) => e.issues.includes(number))?.sessionId ?? null,
      }))
      .sort((a, b) => LISTED.indexOf(a.status) - LISTED.indexOf(b.status) || a.number - b.number);
    // gh stops at the limit without saying so; at exactly the limit, more may exist.
    if (items.length >= ISSUE_LIMIT) {
      problems.push(`showing the ${ISSUE_LIMIT} newest open issues; older ones are not counted`);
    } else allIssues = true;
  } catch (err) {
    items = [];
    problems.push(problemLine('could not read GitHub', err));
  }
  const count = (status) => items.filter((item) => item.status === status).length;

  const needsYou = items
    .filter((item) => item.status === WAITING)
    .map(({ number, title, url }) => ({ number, title, why: WAITING_ON_LOOK, url }));
  const progress = { building: count(BUILDING), waiting: count(WAITING), stale: count(STALE), merged: count(MERGED) };
  progress.total = progress.building + progress.waiting + progress.stale + progress.merged;
  // Jason's call: once something is merged and nothing is still being built,
  // stale or waiting on his look, the release is his to say yes to.
  // Never a guess: not when some issues went unread, nor when the next version is unknown.
  const known = allIssues && next !== 'unknown';
  if (known && progress.merged > 0 && progress.total === progress.merged) {
    needsYou.push({ number: null, title: next, why: READY_TO_SHIP, url: null });
  }

  // The sessions working on several of its items, so a reader can show each
  // as one, how far along each piece being built is by its plan's lanes, and its jobs.
  // A merged or not started issue is no session's work: only those still out make a batch.
  const batches = batchesOf(entries, items.filter((item) => item.status !== MERGED && item.status !== NOT_STARTED));
  const plans = plansOf(entries, projectDir, exec);
  const jobs = jobsOf(entries);
  for (const { lead, work } of workOf(entries, items, projectDir, settings.branches?.develop ?? 'develop', exec)) {
    items.find((item) => item.number === lead).work = work;
  }

  // The pieces merged outside their session, whose after-steps finish.mjs --after-merge runs.
  let afterMerge = [];
  try {
    const names = { main: settings.branches?.main ?? 'main', develop: settings.branches?.develop ?? null };
    afterMerge = mergedPieces(settings.repo, entries, names, exec).map(({ entry, pr }) => ({ branch: entry.branch, pullRequest: pr.number }));
  } catch (err) {
    problems.push(problemLine('could not read the merged pull requests', err));
  }

  return {
    project: settings.project,
    // The project's folder, so a reader can tell which project a session's folder is in.
    folder: projectDir,
    repo: settings.repo,
    live,
    next,
    items,
    progress,
    later: count(NOT_STARTED),
    needsYou,
    batches,
    plans,
    jobs,
    afterMerge,
    lastWork,
    readAt: now.toISOString(),
    problems,
  };
}

/**
 * @param {string[]} argv
 * @param {{ exec?: Exec, out?: (text: string) => void }} [opts]
 */
export async function main(argv, opts = {}) {
  const cwdAt = argv.indexOf('--cwd');
  const projectDir = cwdAt === -1 ? process.cwd() : argv[cwdAt + 1];
  if (!projectDir || projectDir.startsWith('--')) throw new Error('--cwd needs a folder');
  const dataAt = argv.indexOf('--data');
  const dataDir = dataAt === -1 ? undefined : argv[dataAt + 1];
  if (!dataDir || dataDir.startsWith('--')) throw new Error('--data needs a folder: the toolkit\'s data folder, where the board is');
  const out = opts.out ?? ((text) => console.log(text));
  const s = standing(projectDir, opts.exec ?? run, new Date(), { dataDir });
  if (argv.includes('--json')) {
    out(JSON.stringify(s, null, 2));
    return;
  }
  // The text form is the dashboard's, for this one project.
  const { renderText, gatherNeedsYou, buildersOf } = await import('./dashboard.mjs');
  // Its board's sessions, so a look waiting on him names the one holding its "Merge it" button.
  const projects = [{ ...s, builders: buildersOf(dataDir, s) }];
  out(renderText({ root: projectDir, at: s.readAt, projects, needsYou: gatherNeedsYou(projects) }));
}

if (isMain(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
