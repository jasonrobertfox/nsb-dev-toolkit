#!/usr/bin/env node
// Where one project stands: what is live, the next release, each open piece
// of work by its status label, and what is waiting on Jason. It only reads:
// the project's settings, its local version tags, through gh its open issues
// and, given the toolkit's data folder, its board of work in flight.
// Usage: node standing.mjs --cwd <dir> [--data <dir>] [--json]

import { homedir } from 'node:os';
import { RETIRED_LABELS, STATUS_LABELS } from './labels.mjs';
import { readLanes, worktreesOf } from './lib/lanes.mjs';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { readWork, runningJobs } from './lib/work.mjs';
import { nextVersion } from './next-version.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{
 *   project: string, folder: string, repo: string, level: string, shipping: string,
 *   live: { version: string, date: string } | null,
 *   next: string,
 *   items: { number: number, title: string, status: string, url: string }[],
 *   progress: { total: number, building: number, waiting: number, finished: number },
 *   later: number,
 *   needsYou: { number: number | null, title: string, why: string, url: string | null }[],
 *   batches: Batch[],
 *   plans: Plan[],
 *   jobs: RunningJob[],
 *   lastWork: string | null,
 *   readAt: string,
 *   problems: string[],
 * }} Standing
 * @typedef {{ branch: string, title: string, state: string, issues: number[] }} Batch
 * @typedef {{ branch: string, issues: number[], lanes: import('./lib/lanes.mjs').Lane[] }} Plan
 * @typedef {{ branch: string, issues: number[], agent: string, task: string, since: string, log: string | null,
 *   ref: string | null }} RunningJob  a job another agent, such as Codex, is running for a piece
 */

const VERSION_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;
const [PLANNED, BUILDING, TO_LOOK, FINISHED] = STATUS_LABELS;

export const WAITING_ON_LOOK = 'waiting on you';
export const READY_TO_SHIP = 'everything is finished: ready to ship on your yes';

const ISSUE_LIMIT = 200;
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

/** A label as a status: an old one as the status it became, any other label as itself. */
const statusOf = (label) => (Object.hasOwn(RETIRED_LABELS, label) ? RETIRED_LABELS[label] : label);
/** How far along a status is: its place in STATUS_LABELS. */
const rank = (status) => STATUS_LABELS.indexOf(status);
/** The order items are listed in: waiting on his look, then building, then finished. */
const LISTED = [TO_LOOK, BUILDING, FINISHED];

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
 * @param {{ dataDir?: string, settings?: import('./lib/settings.mjs').Settings }} [opts]  dataDir: the toolkit's data folder,
 *   which holds the board; none, no batches. settings: the project's, read elsewhere; none, read from projectDir
 * @returns {Standing}
 * @throws {import('./lib/settings.mjs').SettingsError} when the settings are missing or invalid
 */
export function standing(projectDir, exec, now = new Date(), { dataDir, settings: given } = {}) {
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

  let items = [];
  let later = 0;
  let allIssues = false;
  try {
    const issues = JSON.parse(exec('gh', [
      'issue', 'list', '--repo', settings.repo, '--state', 'open', '--limit', String(ISSUE_LIMIT),
      '--json', 'number,title,labels,url',
    ], { cwd: projectDir }));
    for (const { number, title, labels, url } of issues) {
      // An old label counts as the status it became; an issue carrying two
      // status labels counts at the one furthest along.
      const status = (labels ?? []).map((l) => statusOf(l.name)).filter((name) => rank(name) !== -1)
        .sort((a, b) => rank(b) - rank(a))[0];
      // Planned work is not started: it counts as later, with the unlabelled.
      if (status === undefined || status === PLANNED) later += 1;
      else items.push({ number, title, status, url });
    }
    // gh stops at the limit without saying so; at exactly the limit, more may exist.
    if (issues.length >= ISSUE_LIMIT) {
      problems.push(`showing the ${ISSUE_LIMIT} newest open issues; older ones are not counted`);
    } else allIssues = true;
    items.sort((a, b) => LISTED.indexOf(a.status) - LISTED.indexOf(b.status) || a.number - b.number);
  } catch (err) {
    items = [];
    later = 0;
    problems.push(problemLine('could not read GitHub issues', err));
  }

  const needsYou = items
    .filter((item) => item.status === TO_LOOK)
    .map(({ number, title, url }) => ({ number, title, why: WAITING_ON_LOOK, url }));
  const progress = {
    total: items.length,
    building: items.filter((item) => item.status === BUILDING).length,
    waiting: items.filter((item) => item.status === TO_LOOK).length,
    finished: items.filter((item) => item.status === FINISHED).length,
  };
  // Jason's call: once something is finished and nothing is still being built
  // or waiting on his look, the release is his to say yes to.
  // Never a guess: not when some issues went unread, nor when the next version is unknown.
  const known = allIssues && next !== 'unknown';
  if (known && progress.finished > 0 && progress.building === 0 && progress.waiting === 0) {
    needsYou.push({ number: null, title: next, why: READY_TO_SHIP, url: null });
  }

  // The sessions working on several of its items, so a reader can show each
  // as one, and how far along each piece being built is, by its plan's lanes.
  let batches = [];
  let plans = [];
  let jobs = [];
  if (dataDir) {
    let entries = null;
    try {
      entries = readWork(dataDir, settings.repo);
    } catch (err) {
      problems.push(problemLine('could not read the board of work in flight', err));
    }
    if (entries !== null) {
      // A finished issue is no session's work any more: only those still out make a batch.
      batches = batchesOf(entries, items.filter((item) => item.status !== FINISHED));
      plans = plansOf(entries, projectDir, exec);
      jobs = jobsOf(entries);
    }
  }

  return {
    project: settings.project,
    // The project's folder, so a reader can tell which project a session's folder is in.
    folder: projectDir,
    repo: settings.repo,
    level: settings.level,
    shipping: settings.shipping,
    live,
    next,
    items,
    progress,
    later,
    needsYou,
    batches,
    plans,
    jobs,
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
  if (dataAt !== -1 && (!dataDir || dataDir.startsWith('--'))) throw new Error('--data needs a folder');
  const out = opts.out ?? ((text) => console.log(text));
  const s = standing(projectDir, opts.exec ?? run, new Date(), { dataDir });
  if (argv.includes('--json')) {
    out(JSON.stringify(s, null, 2));
    return;
  }
  // The text form is the dashboard's, for this one project.
  const { renderText, gatherNeedsYou } = await import('./dashboard.mjs');
  const projects = [s];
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
