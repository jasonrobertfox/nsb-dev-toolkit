#!/usr/bin/env node
// What shipped between two versions, from the commits themselves: as data,
// and as the Markdown of a GitHub release page. It never creates the release.
// Usage: node release-notes.mjs --cwd <dir> [--from <tag>] [--to <ref>] [--json] [--out <file>]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings, SettingsError } from './lib/settings.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{ from: string | null, to: string, issues: number[],
 *   commits: { sha: string, subject: string, issues: number[] }[],
 *   unreferenced: { sha: string, subject: string }[] }} Shipped
 */

/** A version tag, with or without the leading `v`, as next-version.mjs reads it. */
const VERSION_TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;
const ALSO_CHANGED_MAX = 20;

/** Ascending whole numbers, no repeats. */
const ascending = (numbers) => [...new Set(numbers)].sort((a, b) => a - b);

/** The issue numbers on a message's lines that start as `start` matches. */
function issuesOn(message, start) {
  const found = [];
  for (const [, rest] of message.matchAll(start)) {
    for (const [, n] of rest.matchAll(/#(\d+)/g)) found.push(Number(n));
  }
  return ascending(found.filter((n) => n > 0));
}

/** The issue numbers on a message's `Reports:` lines: the work answers them. */
export const reportedIssues = (message) => issuesOn(message, /^Reports:(.*)$/gm);

/** The issue numbers on a message's `Part of:` lines: some of each is still to do, so nothing marks or closes it. */
export const partIssues = (message) => issuesOn(message, /^Part of:(.*)$/gm);

/** The commit a ref names, or null when it names none. */
function commitOf(git, ref) {
  try {
    return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  } catch {
    return null;
  }
}

/** The highest version tag that is an ancestor of `toSha` and not on it; null when there is none. */
function latestTagBefore(git, toSha) {
  const versions = git('tag', '--list')
    .split('\n')
    .map((t) => t.trim())
    .map((tag) => ({ tag, m: VERSION_TAG.exec(tag) }))
    .filter(({ m }) => m)
    .map(({ tag, m }) => ({ tag, v: [Number(m[1]), Number(m[2]), Number(m[3])] }))
    .sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
  for (const { tag } of versions) {
    const sha = commitOf(git, `refs/tags/${tag}`);
    if (!sha || sha === toSha) continue;
    try {
      git('merge-base', '--is-ancestor', sha, toSha);
      return tag;
    } catch {
      // not part of `to`
    }
  }
  return null;
}

/**
 * The commits between two refs and the issues their `Reports:` lines name.
 * `to` defaults to HEAD; `from` to the highest version tag that is an
 * ancestor of `to` and not on the same commit, so the answer is the same just
 * before and just after `to` is tagged. With no such tag, `from` is null and
 * the whole history up to `to` counts. Commits are oldest first.
 * @param {string} projectDir
 * @param {{ from?: string | null, to?: string }} range
 * @param {Exec} exec
 * @returns {Shipped}
 */
export function shipped(projectDir, { from, to = 'HEAD' } = {}, exec = run) {
  const git = (...args) => exec('git', ['-c', 'core.quotepath=off', ...args], { cwd: projectDir });
  const toSha = commitOf(git, to);
  if (!toSha) throw new Error(`there is no commit named ${to}`);
  const start = from ?? latestTagBefore(git, toSha);
  if (start && !commitOf(git, start)) throw new Error(`there is no commit named ${start}`);

  const range = start ? [`${start}..${toSha}`] : [toSha];
  const log = git('log', '--reverse', '--format=%H%x00%P%x00%s%x00%B%x1e', ...range, '--');
  const commits = [];
  const unreferenced = [];
  for (const record of log.split('\x1e')) {
    const [sha, parents, subject, body] = record.replace(/^\s+/, '').split('\x00');
    if (!sha) continue;
    const issues = reportedIssues(body ?? '');
    commits.push({ sha, subject, issues });
    const isMerge = parents.trim().split(/\s+/).length > 1;
    if (issues.length === 0 && !isMerge) unreferenced.push({ sha, subject });
  }
  return { from: start, to, issues: ascending(commits.flatMap((c) => c.issues)), commits, unreferenced };
}

/** The project's `owner/name`, or null when its settings file is missing or invalid. */
function repoOf(git) {
  try {
    return readSettings(git('rev-parse', '--show-toplevel')).repo;
  } catch (err) {
    if (err instanceof SettingsError) return null;
    throw err;
  }
}

/** Other people's text made one plain line. */
// eslint-disable-next-line no-control-regex
const oneLine = (text) => String(text).replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();

// `&#64;` relies on GitHub not treating an entity as a mention: to be confirmed on the first real release.
/**
 * Other people's text made plain Markdown on one line: every character that
 * Markdown or HTML would act on is escaped, and `@` written as `&#64;` so it
 * mentions no one.
 */
export const plainText = (text) => oneLine(text).replace(/[\\`*_[\]<>#|~]/g, '\\$&').replace(/@/g, '&#64;');

/**
 * An issue's title and whether it is labelled `bug`, read with gh; null when
 * gh cannot read it. The title is only ever returned, never put in a command.
 */
function readIssue(exec, cwd, repo, n) {
  const args = ['issue', 'view', String(n), '--repo', repo, '--json', 'number,title,labels'];
  try {
    const issue = JSON.parse(exec('gh', args, { cwd }));
    const title = plainText(issue?.title ?? '');
    if (!title) return null;
    const bug = Array.isArray(issue.labels) && issue.labels.some((l) => String(l?.name).toLowerCase() === 'bug');
    return { title, bug };
  } catch {
    return null;
  }
}

/**
 * The release notes in Markdown: a first line saying where they start, then
 * What's new, Fixes and Also changed, each left out when it has nothing.
 * `version`, when given and already tagged, is the default `to`.
 * @param {string} projectDir
 * @param {{ from?: string | null, to?: string, version?: string, repo?: string }} range
 * @param {Exec} exec
 * @returns {string}
 */
export function notes(projectDir, { from, to, version, repo: shippedRepo } = {}, exec = run) {
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const end = to ?? (version && commitOf(git, `refs/tags/${version}`) ? version : 'HEAD');
  const data = shipped(projectDir, { from, to: end }, exec);
  const repo = shippedRepo ?? (data.issues.length ? repoOf(git) : null);

  const news = [];
  const fixes = [];
  for (const n of data.issues) {
    const issue = repo ? readIssue(exec, projectDir, repo, n) : null; // with no repo to name, gh is not asked
    if (!issue) news.push(`- #${n}`);
    else (issue.bug ? fixes : news).push(`- ${issue.title} (#${n})`);
  }
  const also = data.unreferenced.slice(0, ALSO_CHANGED_MAX).map((c) => `- ${plainText(c.subject)}`);
  const more = data.unreferenced.length - ALSO_CHANGED_MAX;
  if (more > 0) also.push(`- and ${more} more`);

  const parts = [data.from ? `Changes since ${data.from}.` : 'First release.'];
  for (const [heading, lines] of [["## What's new", news], ['## Fixes', fixes], ['## Also changed', also]]) {
    if (lines.length) parts.push(heading, lines.join('\n'));
  }
  return `${parts.join('\n\n')}\n`;
}

// The command line.

const VALUED = ['cwd', 'from', 'to', 'out'];
const SWITCHES = ['json'];

function parse(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (VALUED.includes(name)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`--${name} needs a value`);
      flags[name] = value;
      i += 1;
    } else if (SWITCHES.includes(name)) {
      flags[name] = true;
    } else {
      throw new Error(`"${argv[i]}" is not an option. Usage: release-notes.mjs --cwd <dir> [--from <tag>] [--to <ref>] [--json] [--out <file>]`);
    }
  }
  return flags;
}

function main(argv) {
  const flags = parse(argv);
  const cwd = flags.cwd ?? process.cwd();
  const range = { from: flags.from, to: flags.to };
  if (flags.json) {
    console.log(JSON.stringify(shipped(cwd, range, run), null, 2));
    return;
  }
  const text = notes(cwd, range, run);
  if (flags.out) {
    mkdirSync(dirname(resolve(flags.out)), { recursive: true });
    writeFileSync(flags.out, text);
    console.log(`Wrote the release notes to ${flags.out}`);
    return;
  }
  process.stdout.write(text);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
