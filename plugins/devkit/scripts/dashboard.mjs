#!/usr/bin/env node
// Where every project under the projects folder stands, as a text table and
// as one self-contained page. It only reads the projects; the one thing it
// writes is index.html in the output folder. The data folder is the toolkit's:
// each project's board of work in flight is read from it.
// Usage: node dashboard.mjs --data <dir> [--root <dir>] [--out <dir>] [--json]

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { worktreesOf } from './lib/lanes.mjs';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings, SETTINGS_FILE, SettingsError, settingsFrom } from './lib/settings.mjs';
import { readArchitect } from './lib/role.mjs';
import { readWork, shortTime } from './lib/work.mjs';
import { homeAsTilde, problemLine, standing } from './standing.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {import('./standing.mjs').Standing} Standing */
/** @typedef {{ project: string, folder: string, problems: string[] }} Unread */
/**
 * The project's Architect, as its record says.
 * @typedef {{ sessionId: string, title: string, since: string, agent: string }} Holder
 * A session building a piece, as the project's board says.
 * @typedef {{ branch: string, title: string, sessionId: string, issues: number[], state: string }} Builder
 */
/**
 * @typedef {{
 *   root: string, at: string,
 *   projects: (Standing | Unread)[],
 *   needsYou: { project: string, number: number | null, title: string, why: string, session: string | null }[],
 * }} Dashboard
 */

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const TITLE_WIDTH = 48;

/** The statuses of the pieces still out, as the roadmap's statusesOf gives them; merged and not started are not out. */
const OUT = ['waiting on you', 'building', 'stale'];
/** A project's items still out: waiting on his look, being built, or stale. */
const outOf = (p) => (p.items ?? []).filter((i) => OUT.includes(i.status));
/** A project's merged items. */
const mergedOf = (p) => (p.items ?? []).filter((i) => i.status === 'merged');

/** The projects folder named in the toolkit's config.json. */
export function defaultRoot() {
  return JSON.parse(readFileSync(CONFIG, 'utf8')).projectsRoot;
}

/**
 * The direct subfolders of `root` that are projects, sorted by name: those
 * holding a toolkit settings file, and those whose main branch holds one.
 * @param {string} root
 * @returns {string[]}
 */
export function projectsUnder(root) {
  return findProjects(root).folders;
}

/** @typedef {{ settings: import('./lib/settings.mjs').Settings | null, error: Error | null, branch: string | null }} Elsewhere */

/**
 * The settings of a git folder that has none of its own, read from its main
 * branch: from a worktree of the same repo that holds them, the one on the
 * main branch first. Null when none is found or git cannot be read; it never throws.
 * @param {string} folder
 * @param {Exec} exec
 * @returns {Elsewhere | null}
 */
function settingsElsewhere(folder, exec) {
  if (!existsSync(join(folder, '.git'))) return null; // git here would find a repo above it
  try {
    const git = (...args) => exec('git', args, { cwd: folder }).trim();
    let main = 'main';
    try {
      main = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '') || 'main';
    } catch {
      // no origin/HEAD: the main branch is main
    }
    const trees = worktreesOf(git('worktree', 'list', '--porcelain'));
    const holder = [trees.get(main), ...trees.values()]
      .find((tree) => tree !== undefined && existsSync(join(tree, SETTINGS_FILE)));
    let read;
    if (holder !== undefined) read = () => readSettings(holder);
    else {
      // No worktree holds them: the main branch's own copy, local or as fetched.
      let text = null;
      for (const ref of [main, `origin/${main}`]) {
        try {
          text = exec('git', ['show', `${ref}:${SETTINGS_FILE}`], { cwd: folder });
          break;
        } catch {
          // not on this ref: try the next
        }
      }
      if (text === null) return null;
      read = () => settingsFrom(text);
    }
    const branch = git('branch', '--show-current') || null;
    try {
      return { settings: read(), error: null, branch };
    } catch (err) {
      return { settings: null, error: err, branch };
    }
  } catch {
    return null;
  }
}

/**
 * The project folders under `root`, for each kept folder the other folders
 * found for the same repo, and the settings of each folder whose own are
 * missing but whose main branch has them.
 * @param {string} root
 * @param {Exec} [exec]
 * @returns {{ folders: string[], also: Map<string, string[]>, found: Map<string, Elsewhere> }}
 */
function findProjects(root, exec = run) {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`no folder at ${root}`);
    throw err;
  }
  const found = new Map();
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
    .map((name) => join(root, name))
    .filter((folder) => {
      if (existsSync(join(folder, SETTINGS_FILE))) return true;
      const elsewhere = settingsElsewhere(folder, exec);
      if (elsewhere !== null) found.set(folder, elsewhere);
      return elsewhere !== null;
    });

  // Two folders for one repo (a clone and a worktree, say) show once: one
  // holding its own settings before one read from its main branch, then the
  // one whose .git is a folder, else the first by name.
  const chosen = new Map();
  const repoOf = (folder) => {
    if (found.has(folder)) return found.get(folder).settings?.repo ?? null;
    try {
      return readSettings(folder).repo;
    } catch {
      return null; // listed as it is; dashboard() says what is wrong with it
    }
  };
  const isClone = (folder) => {
    try {
      return statSync(join(folder, '.git')).isDirectory();
    } catch {
      return false;
    }
  };
  const rank = (folder) => (found.has(folder) ? 0 : 2) + (isClone(folder) ? 1 : 0);
  const kept = [];
  const sameRepo = new Map();
  for (const folder of folders) {
    const repo = repoOf(folder);
    if (repo === null) {
      kept.push(folder);
      continue;
    }
    sameRepo.set(repo, [...(sameRepo.get(repo) ?? []), folder]);
    const before = chosen.get(repo);
    if (before === undefined) {
      chosen.set(repo, folder);
      kept.push(folder);
    } else if (rank(folder) > rank(before)) {
      chosen.set(repo, folder);
      kept[kept.indexOf(before)] = folder;
    }
  }
  const also = new Map();
  for (const [repo, found] of sameRepo) {
    if (found.length > 1) also.set(chosen.get(repo), found.filter((f) => f !== chosen.get(repo)));
  }
  return { folders: kept.sort((a, b) => basename(a).localeCompare(basename(b), 'en', { sensitivity: 'base' })), also, found };
}

/**
 * Every project's needsYou, each with its project's name, its issue's url (null for none) and the
 * title of the session holding it on the board, where its "Merge it" button is (null for none).
 */
export function gatherNeedsYou(projects) {
  return projects.flatMap((p) => (p.needsYou ?? []).map((n) => ({
    project: p.project, ...n, url: n.url ?? null,
    session: n.number === null ? null : (p.builders ?? []).findLast((b) => b.issues.includes(n.number))?.title ?? null,
  })));
}

/** Why it waits, and where: the session holding it, which has its "Merge it" button. */
const whyAndWhere = (n) => (n.session ? `${n.why}, in ${n.session}` : n.why);

/**
 * Every project under `root`, read one after another. A project that cannot
 * be read is still listed, after the ones that could, with the reason in its
 * problems. A repo found in two folders is listed once, saying where else.
 * With `data`, the toolkit's data folder, each project carries its batches
 * from the board there.
 * @param {{ root: string, data?: string }} opts
 * @param {Exec} exec
 * @param {Date} [now]
 * @returns {Dashboard}
 */
/**
 * A project's Architect, from its record in the data folder, or null. Reads
 * only. A record that cannot be read adds a problem line.
 * @param {string | undefined} data
 * @param {{ repo?: string, problems: string[] }} project
 * @returns {Holder | null}
 */
export function architectOf(data, project) {
  if (!data || !project.repo) return null;
  try {
    return readArchitect(data, project.repo);
  } catch (err) {
    project.problems.push(problemLine("could not read the Architect's record", err));
    return null;
  }
}

/**
 * Every session on a project's board, in board order, by its title. Reads
 * only. A board that cannot be read is already a problem line of the standing.
 * @param {string | undefined} data
 * @param {{ repo?: string }} project
 * @returns {Builder[]}
 */
export function buildersOf(data, project) {
  if (!data || !project.repo) return [];
  try {
    return readWork(data, project.repo).map(({ branch, title, sessionId, issues, state }) => ({
      branch, title, sessionId, issues: [...issues], state,
    }));
  } catch {
    return [];
  }
}

export function dashboard({ root, data }, exec, now = new Date()) {
  if (!data) throw new Error("the dashboard needs the toolkit's data folder, where the board is: each status reads it");
  const { folders, also, found } = findProjects(root, exec);
  const projects = folders.map((folder) => {
    const elsewhere = found.get(folder);
    let project;
    try {
      if (elsewhere?.error) throw elsewhere.error;
      project = standing(folder, exec, now, { dataDir: data, settings: elsewhere?.settings ?? undefined });
    } catch (err) {
      const problem = err instanceof SettingsError
        ? problemLine('could not read the settings', err)
        : problemLine('could not read the project', err);
      project = { project: basename(folder), folder, problems: [problem] };
    }
    if (elsewhere?.settings) {
      project.problems.push(`its folder is on ${elsewhere.branch ?? 'no branch'}, not ${elsewhere.settings.branches.main}`);
    }
    for (const other of also.get(folder) ?? []) project.problems.push(`also found in ${other}`);
    // Who the project's sessions are, for a reader that names them, such as the side panel.
    project.architect = architectOf(data, project);
    project.builders = buildersOf(data, project);
    return project;
  });
  projects.sort(byActivity);
  return { root, at: now.toISOString(), projects, needsYou: gatherNeedsYou(projects) };
}

/**
 * The active projects first: those with something waiting on Jason, then the
 * one with the newest commit on any branch; a project that could not be read
 * comes last. Projects alike keep their order by name.
 */
export function byActivity(a, b) {
  const waits = (p) => Array.isArray(p.needsYou) && p.needsYou.length > 0;
  const worked = (p) => Date.parse(p.lastWork ?? '') || 0;
  return Number(!isRead(a)) - Number(!isRead(b)) || Number(waits(b)) - Number(waits(a)) || worked(b) - worked(a);
}

// The text

/** A job's piece as `#n`, its lead issue, or its branch when it has none. */
const jobIssue = (job) => (job.issues?.length ? `#${job.issues[0]}` : job.branch);

/** A title, an issue's or a session's, cut to 48 characters, ending in … when cut. */
const cut = (title) => (title.length > TITLE_WIDTH ? `${title.slice(0, TITLE_WIDTH - 1)}…` : title);
const widest = (texts) => Math.max(0, ...texts.map((t) => t.length));
const isRead = (p) => Array.isArray(p.items);
const liveText = (p) => (p.live ? `live ${p.live.version} (${p.live.date})` : 'nothing shipped yet');

/** A project's progress: from standing, or counted from its items. */
function progressOf(p) {
  if (p.progress) return p.progress;
  const items = p.items ?? [];
  const count = (status) => items.filter((i) => i.status === status).length;
  const progress = { building: count('building'), waiting: count('waiting on you'), stale: count('stale'), merged: count('merged') };
  return { ...progress, total: progress.building + progress.waiting + progress.stale + progress.merged };
}

/**
 * The dashboard as plain text: what needs Jason, then each project.
 * @param {Dashboard} d
 * @returns {string}
 */
export function renderText(d) {
  if (d.projects.length === 0) {
    return `No project under ${d.root} uses the toolkit yet. To start one, open it in Claude Code and run /devkit:adopt.`;
  }
  const blocks = [];

  if (d.needsYou.length === 0) blocks.push('NEEDS YOU: nothing');
  else {
    const refs = d.needsYou.map((n) => (n.number === null ? cut(n.title) : `#${n.number} ${cut(n.title)}`));
    const pw = widest(d.needsYou.map((n) => n.project));
    const rw = widest(refs);
    // A session's title is cut as an issue's is, so a long one keeps the row on one line; the page wraps it whole.
    const where = (n) => whyAndWhere({ ...n, session: n.session && cut(n.session) });
    blocks.push(['NEEDS YOU', ...d.needsYou.map((n, i) => `  ${n.project.padEnd(pw)}  ${refs[i].padEnd(rw)}  ${where(n)}`)].join('\n'));
  }

  const read = d.projects.filter(isRead);
  const items = read.flatMap(outOf);
  const numW = widest(items.map((i) => `#${i.number}`));
  const tw = widest(items.map((i) => cut(i.title)));

  // Each header is columns: name, next release, how many are merged, building
  // and waiting on him, what is live. A column no project fills is left out; an empty cell is padded.
  const headers = new Map(read.map((p) => {
    const { building, waiting, merged } = progressOf(p);
    return [p, [p.project, `next ${p.next}`, merged ? `◆ ${merged} merged` : '',
      building ? `${building} building` : '', waiting ? `${waiting} waiting on you` : '', liveText(p)]];
  }));
  const COUNTED = [0, 1, 2, 3, 4];
  const widths = COUNTED.map((col) => widest([...headers.values()].map((h) => h[col])));
  widths[0] = widest(d.projects.map((p) => p.project));

  for (const p of d.projects) {
    const lines = [];
    if (!isRead(p)) lines.push(p.project);
    else {
      const cells = headers.get(p);
      lines.push(COUNTED.filter((col) => widths[col] > 0)
        .map((col) => cells[col].padEnd(widths[col]))
        .concat(cells[5])
        .join('  '));
      // The merged pieces are counted in the header, not listed.
      for (const i of outOf(p)) {
        lines.push(`  ${`#${i.number}`.padEnd(numW)} ${cut(i.title).padEnd(tw)}  ${i.status}`);
      }
      for (const job of p.jobs ?? []) {
        const log = job.log ? `, log ${homeAsTilde(job.log)}` : '';
        lines.push(`  ▸ ${job.agent} on ${jobIssue(job)}: ${job.task}, since ${shortTime(job.since)}${log}`);
      }
      if (p.items.length === 0 && p.problems.length === 0) lines.push('  nothing in flight');
      if (p.later > 0) lines.push(`  later: ${p.later} not started`);
    }
    for (const problem of p.problems) lines.push(`  ! ${problem}`);
    blocks.push(lines.join('\n'));
  }
  return blocks.join('\n\n');
}

// The page

const esc = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** `#n`, linked when the url is a GitHub page. */
function issueRef(number, url) {
  const text = `#${esc(number)}`;
  return typeof url === 'string' && url.startsWith('https://github.com/')
    ? `<a href="${esc(url)}">${text}</a>`
    : text;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');

/** "8 Dec" from YYYY-MM-DD, with the year when it is not `year`. */
function shortDate(isoDate, year) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate ?? '');
  if (!m) return String(isoDate);
  const shown = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  return Number(m[1]) === year ? shown : `${shown} ${m[1]}`;
}

/** An ISO time in local time as "9 Dec, 15:04" (with the year when asked), in a <time> element. */
function when(iso, { withYear = false } = {}) {
  const t = new Date(iso);
  const shown = Number.isNaN(t.getTime())
    ? iso
    : `${t.getDate()} ${MONTHS[t.getMonth()]}${withYear ? ` ${t.getFullYear()}` : ''}, ${p2(t.getHours())}:${p2(t.getMinutes())}`;
  return `<time datetime="${esc(iso)}">${esc(shown)}</time>`;
}

const SEARCH = 'A standing page for software projects. For each project it shows the next release with a progress bar '
  + 'of its pieces of work, the live version and each piece in progress. '
  + 'It also lists what is waiting on you, such as a yes to ship.';

// One stylesheet from Google Fonts, the page's only outside load; the font
// tokens fall back to faces every phone and desktop has.
const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;600&family=Barlow:wght@400;500;600&display=swap';

// Neutrals lean slightly toward the pine accent. The three status colours:
// merged (deep pine), waiting on his look (ochre), building (slate).
const LIGHT = {
  bg: '#f4f6f5', ink: '#18211d', muted: '#536059', rule: '#d5ddd8', accent: '#1c6a4e',
  'st-merged': '#237a55', 'st-look': '#c98418', 'st-building': '#8592a3',
};
const DARK = {
  bg: '#121816', ink: '#e4ebe7', muted: '#9aa8a1', rule: '#2b3531', accent: '#7fcfa8',
  'st-merged': '#56c08f', 'st-look': '#e0a03c', 'st-building': '#66748a',
};
const tokens = (palette) => Object.entries(palette).map(([name, value]) => `--${name}: ${value};`).join(' ');

/** Each status's class, and the token it colours with: stale in the building grey. */
const STATUS_TOKENS = { merged: 'merged', 'to-look': 'look', building: 'building', stale: 'building' };
/** Each status's class: waiting on you is the to-look one. */
const STATUS_CLASS = { merged: 'merged', 'waiting on you': 'to-look', building: 'building', stale: 'stale' };

const STYLE = `
:root { color-scheme: light; ${tokens(LIGHT)}
  --font-display: "Barlow Semi Condensed", "Arial Narrow", "Roboto Condensed", system-ui, sans-serif;
  --font-body: "Barlow", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  /* layout: a ruled header, the one set-off "Needs you" list, then project blocks in a grid (one column on a phone, two on a wide screen), each led by its next release and its bar */ }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; ${tokens(DARK)} } }
:root[data-theme="dark"] { color-scheme: dark; ${tokens(DARK)} }
${Object.entries(STATUS_TOKENS).map(([status, token]) => `.st-${status} { --st: var(--st-${token}); }`).join('\n')}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--font-body);
  font-size: 1rem; line-height: 1.5; overflow-wrap: anywhere; }
main { max-width: 68rem; margin: 0 auto; padding: 1.75rem max(1rem, 4vw) 2.5rem; }
h1, h2 { font-family: var(--font-display); font-weight: 600; line-height: 1.15; margin: 0; text-wrap: balance; }
h1 { font-size: 1.75rem; letter-spacing: 0.01em; padding-bottom: 0.75rem; border-bottom: 2px solid var(--ink); margin-bottom: 1.75rem; }
p { margin: 0; }
a { color: var(--accent); text-underline-offset: 0.15em; }
a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
ul { list-style: none; margin: 0; padding: 0; }
.num, .rel, .caption, time { font-variant-numeric: tabular-nums; }
.needs { border-left: 4px solid var(--st-look); padding: 0.125rem 0 0.125rem 1rem; margin-bottom: 2.75rem; }
.needs h2 { font-size: 1.25rem; margin-bottom: 0.5rem; }
.needs ul { max-width: 40rem; }
.needs-none { color: var(--muted); margin-bottom: 2.25rem; }
.nrow { display: grid; grid-template-columns: 1fr auto; gap: 0.125rem 1rem; align-items: baseline; padding: 0.375rem 0; }
.where { display: block; color: var(--muted); font-size: 0.875rem; }
.why { color: var(--ink); font-weight: 500; text-align: right; }
.projects { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 27rem), 1fr)); gap: 2.75rem 3.5rem; }
.project { min-width: 0; border-top: 1px solid var(--rule); padding-top: 1rem; }
.project h2 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.125rem 0.75rem; }
.rel { font-size: 1.875rem; letter-spacing: 0.01em; }
.proj { font-family: var(--font-body); font-size: 1.0625rem; font-weight: 500; }
.live { color: var(--muted); font-size: 0.9375rem; margin-top: 0.25rem; }
.progress { margin-top: 1rem; }
.bar { display: flex; gap: 2px; height: 0.625rem; }
.bar.empty { background: var(--rule); border-radius: 2px; }
.seg { flex: 1 1 0; min-width: 2px; background: var(--st); }
.seg:first-child { border-radius: 2px 0 0 2px; }
.seg:last-child { border-radius: 0 2px 2px 0; }
.caption { margin-top: 0.5rem; font-size: 0.9375rem; color: var(--muted); }
.caption.ready { color: var(--accent); font-weight: 600; }
.rows { margin-top: 1rem; }
.row { display: grid; grid-template-columns: 3.25rem 1fr auto; gap: 0.25rem 0.75rem; align-items: baseline; padding: 0.5rem 0; border-top: 1px solid var(--rule); }
.row:last-child { border-bottom: 1px solid var(--rule); }
.num { color: var(--muted); }
.chip { justify-self: end; font-size: 0.8125rem; font-weight: 500; line-height: 1.6; padding: 0 0.5rem; border-radius: 999px; white-space: nowrap; color: var(--ink); background: color-mix(in srgb, var(--st) 22%, var(--bg)); }
.jobs { margin-top: 0.75rem; }
.job { display: grid; grid-template-columns: auto 1fr; gap: 0.125rem 0.75rem; align-items: baseline; padding: 0.375rem 0; }
.job .chip { justify-self: start; }
.jwhen { grid-column: 2; color: var(--muted); font-size: 0.875rem; }
.quiet { color: var(--muted); font-size: 0.875rem; margin-top: 0.75rem; }
.warn { margin-top: 0.75rem; font-family: var(--font-body); }
footer { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--rule); color: var(--muted); font-size: 0.875rem; }
@media (max-width: 34rem) {
  .row { grid-template-columns: 3.25rem 1fr; }
  .chip { grid-column: 2; justify-self: start; }
  .nrow { grid-template-columns: 1fr; }
  .why { text-align: left; }
}
`;

function needsYouSection(d) {
  if (d.needsYou.length === 0) return '<p class="needs-none">Nothing is waiting on you.</p>';
  const rows = d.needsYou.map((n) => {
    const what = n.number === null
      ? `Release ${esc(n.title)}`
      // No GitHub link: he merges in the session holding it, with its "Merge it" button (#85).
      : `<span class="num">#${esc(n.number)}</span> ${esc(n.title)}`;
    return `<li class="nrow"><span class="what">${what}<span class="where">${esc(n.project)}</span></span><span class="why">${esc(whyAndWhere(n))}</span></li>`;
  });
  return `<section class="needs">\n<h2>Needs you</h2>\n<ul>\n${rows.join('\n')}\n</ul>\n</section>`;
}

const MAX_SEGMENTS = 24;
const statusClass = (status) => (Object.hasOwn(STATUS_CLASS, status) ? STATUS_CLASS[status] : 'building');

/**
 * The release's bar and its caption, the caption also being the bar's label.
 * The bar is the pieces still out; a merged piece has no segment, only the count.
 */
function progressBlock(p) {
  const { building, waiting, merged } = progressOf(p);
  const out = outOf(p);
  if (out.length === 0 && merged === 0) {
    return '<div class="progress"><div class="bar empty" role="img" aria-label="Nothing in progress"></div>'
      + '<p class="caption">Nothing in progress</p></div>';
  }
  const done = merged ? `◆ ${merged} merged` : '';
  if (out.length === 0) {
    // Everything is merged: no bar; ready only when standing called it so.
    const ready = (p.needsYou ?? []).some((n) => n.number === null);
    return `<div class="progress"><p class="caption${ready ? ' ready' : ''}">${esc(ready ? `${done}: ready to ship on your yes` : done)}</p></div>`;
  }
  const caption = [building && `${building} building`, waiting && `${waiting} waiting on you`, done]
    .filter(Boolean).join(' · ');
  let segs;
  if (out.length <= MAX_SEGMENTS) {
    segs = out.map((i) => `<span class="seg st-${statusClass(i.status)}"></span>`);
  } else {
    // Past 24 pieces, one block per status, as wide as its share.
    const counts = new Map();
    for (const i of out) counts.set(statusClass(i.status), (counts.get(statusClass(i.status)) ?? 0) + 1);
    segs = [...counts].map(([cls, n]) => `<span class="seg st-${cls}" style="flex-grow: ${n}"></span>`);
  }
  return `<div class="progress"><div class="bar" role="img" aria-label="${esc(caption)}">${segs.join('')}</div>`
    + `<p class="caption">${esc(caption)}</p></div>`;
}

/** The jobs another agent is running for the project's pieces: the agent as a chip, the issue, the task, since when and its log. */
function jobsList(p) {
  const urls = new Map((p.items ?? []).map((i) => [i.number, i.url]));
  const rows = p.jobs.map((job) => {
    const n = job.issues?.[0];
    const piece = n === undefined ? esc(job.branch) : issueRef(n, urls.get(n));
    const log = job.log ? ` · <span class="log">${esc(homeAsTilde(job.log))}</span>` : '';
    return `<li class="job"><span class="chip st-building">${esc(job.agent)}</span>`
      + `<span class="jtask"><span class="num">${piece}</span> ${esc(job.task)}</span>`
      + `<span class="jwhen">since ${when(job.since)}${log}</span></li>`;
  });
  return `<ul class="jobs">\n${rows.join('\n')}\n</ul>`;
}

function projectSection(p, year) {
  const parts = [];
  if (!isRead(p)) parts.push(`<h2><span class="proj">${esc(p.project)}</span></h2>`);
  else {
    const rel = p.next === 'unknown' ? 'Next release unknown' : esc(p.next);
    parts.push(`<h2><span class="rel">${rel}</span> <span class="proj">${esc(p.project)}</span></h2>`);
    parts.push(p.live
      ? `<p class="live">Live ${esc(p.live.version)}, shipped ${esc(shortDate(p.live.date, year))}</p>`
      : '<p class="live">Nothing shipped yet</p>');
    parts.push(progressBlock(p));
    if (p.items.length > 0) {
      // The pieces still out, then the merged ones under them.
      parts.push(`<ul class="rows">\n${[...outOf(p), ...mergedOf(p)].map((i) => `<li class="row"><span class="num">${issueRef(i.number, i.url)}</span>`
        + `<span class="title">${esc(i.title)}</span>`
        + `<span class="chip st-${statusClass(i.status)}">${esc(i.status)}</span></li>`).join('\n')}\n</ul>`);
    }
    if (p.jobs?.length) parts.push(jobsList(p));
  }
  for (const problem of p.problems) parts.push(`<p class="warn"><strong>Problem:</strong> ${esc(problem)}</p>`);
  if (isRead(p)) {
    const later = p.later ? `Later: ${esc(p.later)} not started · ` : '';
    parts.push(`<p class="quiet">${later}Read ${when(p.readAt)}</p>`);
  }
  return `<section class="project">\n${parts.join('\n')}\n</section>`;
}

/**
 * The dashboard as one complete HTML page; its only outside load is the font stylesheet.
 * @param {Dashboard} d
 * @returns {string}
 */
export function renderHtml(d) {
  const built = new Date(d.at);
  const year = Number.isNaN(built.getTime()) ? new Date().getFullYear() : built.getFullYear();
  const body = d.projects.length === 0
    ? `<p>No project under ${esc(d.root)} uses the toolkit yet. To start one, open it in Claude Code and run /devkit:adopt.</p>`
    : `<div class="projects">\n${d.projects.map((p) => projectSection(p, year)).join('\n')}\n</div>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Development standing</title>
<meta name="claude:search" content="${esc(SEARCH)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${esc(FONTS)}">
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Development standing</h1>
${needsYouSection(d)}
${body}
<footer>Built ${when(d.at, { withYear: true })}</footer>
</main>
</body>
</html>
`;
}

// The command line

/** The value after `name`, or undefined when the flag is absent. */
function flag(argv, name) {
  const at = argv.indexOf(name);
  if (at === -1) return undefined;
  const value = argv[at + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} needs a folder`);
  return value;
}

/**
 * @param {string[]} argv
 * @param {{ exec?: Exec, out?: (text: string) => void }} [opts]
 */
export async function main(argv, opts = {}) {
  const data = flag(argv, '--data');
  if (!data) throw new Error('usage: dashboard.mjs --data <dir> [--root <dir>] [--out <dir>] [--json]; --data is required');
  const root = flag(argv, '--root') ?? defaultRoot();
  const outDir = resolve(flag(argv, '--out') ?? join(data, 'dashboard'));
  const out = opts.out ?? ((text) => console.log(text));

  const d = dashboard({ root, data }, opts.exec ?? run);
  if (argv.includes('--json')) {
    out(JSON.stringify(d, null, 2));
    return;
  }
  mkdirSync(outDir, { recursive: true });
  const page = join(outDir, 'index.html');
  writeFileSync(page, renderHtml(d));
  out(renderText(d));
  out(`Page: ${page}`);
}

if (isMain(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
