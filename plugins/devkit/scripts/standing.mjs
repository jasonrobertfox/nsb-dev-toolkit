#!/usr/bin/env node
// Where one project stands: what is live, the next release, each open piece
// of work by its status label, and what is waiting on Jason. It only reads:
// the project's settings, its local version tags and, through gh, its open issues.
// Usage: node standing.mjs --cwd <dir> [--json]

import { STATUS_LABELS } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { nextVersion } from './next-version.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{
 *   project: string, repo: string, level: string, shipping: string,
 *   live: { version: string, date: string } | null,
 *   next: string,
 *   items: { number: number, title: string, status: string, url: string }[],
 *   later: number,
 *   needsYou: { number: number | null, title: string, why: string }[],
 *   readAt: string,
 *   problems: string[],
 * }} Standing
 */

const VERSION_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;
const [, BUILDING, TO_LOOK, HANDED_OVER] = STATUS_LABELS;

export const WAITING_ON_LOOK = 'waiting on your look';
export const READY_TO_SHIP = 'everything is back: ready to ship on your yes';

/** The first line of an error's message, for a one-line problem. */
const firstLine = (err) => String(err?.message ?? err).split('\n')[0].trim();

/** The highest version tag, or null. */
function highestVersion(tags) {
  return tags
    .map((tag) => ({ tag, m: VERSION_TAG.exec(tag) }))
    .filter(({ m }) => m)
    .sort((a, b) => b.m[1] - a.m[1] || b.m[2] - a.m[2] || b.m[3] - a.m[3])[0]?.tag ?? null;
}

/** How far along a status is: its place in STATUS_LABELS. */
const rank = (status) => STATUS_LABELS.indexOf(status);

/**
 * Where one project stands. It reads; it changes nothing.
 * @param {string} projectDir
 * @param {Exec} exec  every git and gh call goes through it
 * @param {Date} [now]
 * @returns {Standing}
 * @throws {import('./lib/settings.mjs').SettingsError} when the settings are missing or invalid
 */
export function standing(projectDir, exec, now = new Date()) {
  const settings = readSettings(projectDir);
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
    problems.push(`could not read the version tags: ${firstLine(err)}`);
  }

  let items = [];
  let later = 0;
  try {
    const issues = JSON.parse(exec('gh', [
      'issue', 'list', '--repo', settings.repo, '--state', 'open', '--limit', '200',
      '--json', 'number,title,labels,url',
    ], { cwd: projectDir }));
    for (const { number, title, labels, url } of issues) {
      // An issue carrying two status labels counts at the one furthest along.
      const status = (labels ?? []).map((l) => l.name).filter((name) => rank(name) !== -1)
        .sort((a, b) => rank(b) - rank(a))[0];
      if (status === undefined) later += 1;
      else items.push({ number, title, status, url });
    }
    items.sort((a, b) => rank(b.status) - rank(a.status) || a.number - b.number);
  } catch (err) {
    items = [];
    later = 0;
    problems.push(`could not read the issues on GitHub: ${firstLine(err)}`);
  }

  const needsYou = items
    .filter((item) => item.status === TO_LOOK)
    .map(({ number, title }) => ({ number, title, why: WAITING_ON_LOOK }));
  // Jason's call: once something is handed over (or further) and nothing is
  // still being built or waiting on his look, the release is his to say yes to.
  const someBack = items.some((item) => rank(item.status) >= rank(HANDED_OVER));
  const someOut = items.some((item) => item.status === BUILDING || item.status === TO_LOOK);
  if (someBack && !someOut) needsYou.push({ number: null, title: next, why: READY_TO_SHIP });

  return {
    project: settings.project,
    repo: settings.repo,
    level: settings.level,
    shipping: settings.shipping,
    live,
    next,
    items,
    later,
    needsYou,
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
  const out = opts.out ?? ((text) => console.log(text));
  const s = standing(projectDir, opts.exec ?? run);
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
