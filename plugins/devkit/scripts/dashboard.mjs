#!/usr/bin/env node
// Where every project under the projects folder stands, as a text table and
// as one self-contained page. It only reads the projects; the one thing it
// writes is index.html in the output folder.
// Usage: node dashboard.mjs --data <dir> [--root <dir>] [--out <dir>] [--json]

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings, SETTINGS_FILE, SettingsError } from './lib/settings.mjs';
import { problemLine, standing } from './standing.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {import('./standing.mjs').Standing} Standing */
/** @typedef {{ project: string, folder: string, problems: string[] }} Unread */
/**
 * @typedef {{
 *   root: string, at: string,
 *   projects: (Standing | Unread)[],
 *   needsYou: { project: string, number: number | null, title: string, why: string }[],
 * }} Dashboard
 */

const CONFIG = join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
const TITLE_WIDTH = 48;

/** How each status label reads to a person. */
const STATUS_WORDS = {
  planned: 'planned',
  building: 'building',
  'to-look': 'waiting on your look',
  'handed-over': 'handed over',
  'in-release': 'in release',
};
const statusWords = (status) => (Object.hasOwn(STATUS_WORDS, status) ? STATUS_WORDS[status] : status);

/** The projects folder named in the toolkit's config.json. */
export function defaultRoot() {
  return JSON.parse(readFileSync(CONFIG, 'utf8')).projectsRoot;
}

/**
 * The direct subfolders of `root` that hold a toolkit settings file, sorted by name.
 * @param {string} root
 * @returns {string[]}
 */
export function projectsUnder(root) {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`no folder at ${root}`);
    throw err;
  }
  const folders = entries
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, SETTINGS_FILE)))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
    .map((name) => join(root, name));

  // Two folders for one repo (a clone and a worktree, say) show once: the
  // one whose .git is a folder, else the first by name.
  const chosen = new Map();
  const repoOf = (folder) => {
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
  const kept = [];
  for (const folder of folders) {
    const repo = repoOf(folder);
    if (repo === null) {
      kept.push(folder);
      continue;
    }
    const before = chosen.get(repo);
    if (before === undefined) {
      chosen.set(repo, folder);
      kept.push(folder);
    } else if (!isClone(before) && isClone(folder)) {
      chosen.set(repo, folder);
      kept[kept.indexOf(before)] = folder;
    }
  }
  return kept.sort((a, b) => basename(a).localeCompare(basename(b), 'en', { sensitivity: 'base' }));
}

/** Every project's needsYou, each with its project's name and its issue's url (null for none). */
export function gatherNeedsYou(projects) {
  return projects.flatMap((p) => (p.needsYou ?? []).map((n) => ({ project: p.project, ...n, url: n.url ?? null })));
}

/**
 * Every project under `root`, read one after another. A project that cannot
 * be read is still listed, with the reason in its problems.
 * @param {{ root: string }} opts
 * @param {Exec} exec
 * @param {Date} [now]
 * @returns {Dashboard}
 */
export function dashboard({ root }, exec, now = new Date()) {
  const projects = projectsUnder(root).map((folder) => {
    try {
      return standing(folder, exec, now);
    } catch (err) {
      const problem = err instanceof SettingsError
        ? problemLine('could not read the settings', err)
        : problemLine('could not read the project', err);
      return { project: basename(folder), folder, problems: [problem] };
    }
  });
  return { root, at: now.toISOString(), projects, needsYou: gatherNeedsYou(projects) };
}

// The text

/** A title cut to 48 characters, ending in … when cut. */
const cut = (title) => (title.length > TITLE_WIDTH ? `${title.slice(0, TITLE_WIDTH - 1)}…` : title);
const widest = (texts) => Math.max(0, ...texts.map((t) => t.length));
const isRead = (p) => Array.isArray(p.items);
const liveText = (p) => (p.live ? `live ${p.live.version} (${p.live.date})` : 'nothing shipped yet');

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
    blocks.push(['NEEDS YOU', ...d.needsYou.map((n, i) => `  ${n.project.padEnd(pw)}  ${refs[i].padEnd(rw)}  ${n.why}`)].join('\n'));
  }

  const read = d.projects.filter(isRead);
  const items = read.flatMap((p) => p.items);
  const nw = widest(d.projects.map((p) => p.project));
  const lw = widest(read.map(liveText));
  const numW = widest(items.map((i) => `#${i.number}`));
  const tw = widest(items.map((i) => cut(i.title)));

  for (const p of d.projects) {
    const lines = [];
    if (!isRead(p)) lines.push(p.project);
    else {
      lines.push(`${p.project.padEnd(nw)}  ${liveText(p).padEnd(lw)}  next ${p.next}`);
      for (const i of p.items) {
        lines.push(`  ${`#${i.number}`.padEnd(numW)} ${cut(i.title).padEnd(tw)}  ${statusWords(i.status)}`);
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
  const text = `#${number}`;
  return typeof url === 'string' && url.startsWith('https://github.com/')
    ? `<a href="${esc(url)}">${text}</a>`
    : text;
}

/** An ISO time as local "YYYY-MM-DD HH:MM", in a <time> element. */
function when(iso) {
  const t = new Date(iso);
  const p2 = (n) => String(n).padStart(2, '0');
  const shown = Number.isNaN(t.getTime())
    ? iso
    : `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
  return `<time datetime="${esc(iso)}">${esc(shown)}</time>`;
}

/** One row: what it is on the left, its status (with a small marker) on the right. */
const row = (what, status, marker, note = '') => `<li class="row"><span class="what">${what}${note}</span>`
  + `<span class="status"><span class="dot m-${marker}" aria-hidden="true"></span>${status}</span></li>`;

const SEARCH = 'A standing page for software projects. For each project it shows the live version, '
  + 'the next release and the work in progress. It also lists what is waiting for a look or a yes to ship.';

const STYLE = `
:root { color-scheme: light dark;
  --bg: #ffffff; --text: #1b1b1b; --muted: #5c5c5c; --link: #0b57d0; --rule: #e4e4e4;
  --m-planned: #9e9e9e; --m-building: #e0a100; --m-to-look: #d9480f; --m-handed-over: #7048e8; --m-in-release: #2f9e44; }
@media (prefers-color-scheme: dark) { :root {
  --bg: #141414; --text: #ececec; --muted: #a6a6a6; --link: #8ab4f8; --rule: #2e2e2e;
  --m-planned: #8a8a8a; --m-building: #f2c94c; --m-to-look: #ff8a5c; --m-handed-over: #a78bfa; --m-in-release: #5fd47a; } }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; background: var(--bg); color: var(--text);
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-size: 1rem; line-height: 1.5; overflow-wrap: anywhere; }
main { max-width: 42rem; margin: 0 auto; padding: 1.5rem 1rem 2.5rem; }
h1 { font-size: 1.5rem; line-height: 1.25; margin: 0 0 1.5rem; }
h2 { font-size: 1.125rem; line-height: 1.3; margin: 0; }
section { margin: 0 0 2.25rem; }
p { margin: 0.25rem 0 0; }
.meta, .later, .read, footer { color: var(--muted); }
.read { font-size: 0.875rem; margin-top: 0.5rem; }
a { color: var(--link); }
ul { list-style: none; margin: 0.75rem 0 0; padding: 0; }
.row { display: grid; grid-template-columns: 1fr auto; gap: 0.125rem 1rem; padding: 0.625rem 0; border-top: 1px solid var(--rule); }
.row:last-child { border-bottom: 1px solid var(--rule); }
.num { font-variant-numeric: tabular-nums; margin-right: 0.375rem; }
.where { display: block; color: var(--muted); font-size: 0.875rem; }
.status { color: var(--muted); text-align: right; }
.dot { display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 50%; margin-right: 0.4rem; vertical-align: 0.1em; }
.m-planned { background: var(--m-planned); } .m-building { background: var(--m-building); }
.m-to-look { background: var(--m-to-look); } .m-handed-over { background: var(--m-handed-over); }
.m-in-release { background: var(--m-in-release); }
.problems li { margin-top: 0.5rem; }
.problems li::before { content: "Problem: "; font-weight: 600; }
footer { font-size: 0.875rem; border-top: 1px solid var(--rule); padding-top: 1rem; }
@media (max-width: 30rem) {
  .row { grid-template-columns: 1fr; }
  .status { text-align: left; }
}
`;

function needsYouSection(d) {
  const body = d.needsYou.length === 0
    ? '<p>Nothing is waiting on you.</p>'
    : `<ul>${d.needsYou.map((n) => {
      const what = n.number === null
        ? `Release ${esc(n.title)}`
        : `<span class="num">${issueRef(n.number, n.url)}</span>${esc(n.title)}`;
      const marker = n.number === null ? 'in-release' : 'to-look';
      return row(what, esc(n.why), marker, `<span class="where">${esc(n.project)}</span>`);
    }).join('\n')}</ul>`;
  return `<section>\n<h2>Needs you</h2>\n${body}\n</section>`;
}

function projectSection(p) {
  const parts = [`<h2>${esc(p.project)}</h2>`];
  if (isRead(p)) {
    const live = p.live ? `Live ${esc(p.live.version)} (${esc(p.live.date)})` : 'Nothing shipped yet';
    parts.push(`<p class="meta">${live} · next ${esc(p.next)}</p>`);
    if (p.items.length > 0) {
      parts.push(`<ul>${p.items.map((i) => row(
        `<span class="num">${issueRef(i.number, i.url)}</span>${esc(i.title)}`,
        esc(statusWords(i.status)),
        Object.hasOwn(STATUS_WORDS, i.status) ? i.status : 'planned',
      )).join('\n')}</ul>`);
    } else if (p.problems.length === 0) parts.push('<p>Nothing in progress.</p>');
    if (p.later > 0) parts.push(`<p class="later">Later: ${p.later} not started</p>`);
  }
  if (p.problems.length > 0) parts.push(`<ul class="problems">${p.problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
  if (isRead(p)) parts.push(`<p class="read">Read ${when(p.readAt)}</p>`);
  return `<section>\n${parts.join('\n')}\n</section>`;
}

/**
 * The dashboard as one complete, self-contained HTML page.
 * @param {Dashboard} d
 * @returns {string}
 */
export function renderHtml(d) {
  const sections = d.projects.length === 0
    ? [needsYouSection(d), `<section>\n<p>No project under ${esc(d.root)} uses the toolkit yet. To start one, open it in Claude Code and run /devkit:adopt.</p>\n</section>`]
    : [needsYouSection(d), ...d.projects.map(projectSection)];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Development standing</title>
<meta name="claude:search" content="${esc(SEARCH)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Development standing</h1>
${sections.join('\n')}
<footer>Built ${when(d.at)}</footer>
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

  const d = dashboard({ root }, opts.exec ?? run);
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
