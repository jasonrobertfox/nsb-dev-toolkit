#!/usr/bin/env node
// The push guard for any agent: a git pre-push hook. In a project on the
// toolkit (any copy of its settings readable), a push to a protected branch
// (main, develop, production, and the names its settings give them) or of a
// piece's branch (feat/, fix/, chore/), its deletion too, goes only when the
// environment variable DEVKIT_PUSH is set, which only the toolkit's own
// scripts do for their own pushes (lib/protected-push.mjs). A piece's branch
// is pushed by hand-over.mjs, which checks its commits first; finish.mjs merges
// it on Jason's "merge it" (its session's "Merge it" button); a release goes
// out with ship.mjs. Every other push passes untouched, as does every push in
// a folder with no settings.
// A guard against mistakes, not a lock: anyone can set the variable by hand,
// and the rules say never to.
//
// It imports nothing from the toolkit: git-hook.mjs copies it into the
// repo's hooks folder, so it keeps working when the toolkit's own folder
// moves with a new version.
// Usage (from the hooks folder's pre-push, git's ref lines on stdin):
//   node devkit-pre-push.mjs <remote> <url>
// A refusal writes its reason to stderr and exits 1.

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The live branches by their usual names, guarded even when no settings can be read. */
const LIVE_NAMES = ['main', 'develop', 'production'];
const SETTINGS_FILE = '.claude/dev-toolkit.json';
/** The ref origin's develop's settings are read from, as lib/project.mjs reads them. */
const DEVELOP_REF = 'refs/remotes/origin/develop';

const isText = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * The remote branches a push updates or deletes, from git's ref lines
 * (`<local ref> <local oid> <remote ref> <remote oid>`); tags and other refs left out.
 * @param {string} text
 * @returns {string[]}
 */
export function pushedBranches(text) {
  const branches = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const remoteRef = line.trim().split(/\s+/)[2];
    if (remoteRef?.startsWith('refs/heads/')) branches.push(remoteRef.slice('refs/heads/'.length));
  }
  return branches;
}

/** The live branches: the usual names and every name a copy of the settings gives. */
function liveNames(copies) {
  const names = new Set(LIVE_NAMES);
  for (const copy of copies) {
    for (const key of ['main', 'develop', 'production']) {
      const name = copy?.branches?.[key];
      if (isText(name)) names.add(name);
    }
  }
  return names;
}

/** A piece's branch, pushed only by the toolkit's scripts. */
const PIECE = /^(feat|fix|chore)\/./;

/** Whether the project is on the toolkit: any copy of its settings is there. */
const onToolkit = (copies) => copies.some(Boolean);

/** A list of names as text: `main`, `main and develop`, `main, develop and production`. */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * Whether the push may go.
 * @param {{ refs: string, copies: (object | null)[], env: Record<string, string | undefined> }} input
 *   `copies` are the settings as raw JSON (null where a copy is missing or unreadable)
 * @returns {{ allow: boolean, reason?: string }}
 */
export function judge({ refs, copies, env }) {
  const pushed = pushedBranches(refs);
  if (!pushed.length) return { allow: true };
  const live = liveNames(copies);
  const hits = [...new Set(pushed.filter((branch) => live.has(branch)))];
  const pieces = [...new Set(pushed.filter((branch) => !live.has(branch) && PIECE.test(branch)))];
  if ((!hits.length && !pieces.length) || !onToolkit(copies)) return { allow: true };
  if (isText(env.DEVKIT_PUSH)) return { allow: true };
  return { allow: false, reason: hits.length ? refusal(hits) : pieceRefusal(pieces) };
}

const NEVER = 'Never set DEVKIT_PUSH by hand, and never push with --no-verify.';

function refusal(hits) {
  return `devkit: this push to ${listed(hits)} is refused: only the toolkit's scripts push it. `
    + 'Merge your work through its pull request with the "Merge it" button its session offers, or Jason\'s "merge it": finish.mjs merges it; a release goes out with ship.mjs. '
    + NEVER;
}

function pieceRefusal(pieces) {
  return `devkit: this push of ${listed(pieces)} is refused: a piece's branch pushes through /devkit:hand-over (hand-over.mjs), `
    + 'which checks its commits first, before its pull request and after it. '
    + NEVER;
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
}

/** A settings file's JSON, or null when it is missing or cannot be read. */
function parsed(read) {
  try {
    const obj = JSON.parse(read());
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

/**
 * The project's settings as raw JSON, in three copies: the checkout's own,
 * the main checkout's (null when the checkout is the main one), and origin's
 * develop's. Each is null where it is missing or cannot be read; nothing throws.
 * @param {string} cwd  any folder of the checkout being pushed from
 * @returns {(object | null)[]}
 */
export function settingsCopies(cwd) {
  let top = cwd;
  let mainDir = null;
  try {
    top = git(cwd, ['rev-parse', '--show-toplevel']);
    const common = resolve(top, git(cwd, ['rev-parse', '--git-common-dir']));
    if (basename(common) === '.git' && resolve(dirname(common)).toLowerCase() !== resolve(top).toLowerCase()) mainDir = dirname(common);
  } catch {
    // not a checkout git can read: the folder's own copy only
  }
  return [
    parsed(() => readFileSync(join(top, SETTINGS_FILE), 'utf8')),
    mainDir ? parsed(() => readFileSync(join(mainDir, SETTINGS_FILE), 'utf8')) : null,
    parsed(() => git(top, ['show', `${DEVELOP_REF}:${SETTINGS_FILE}`])),
  ];
}

async function readStdin() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main() {
  const refs = await readStdin();
  const pushed = pushedBranches(refs);
  if (!pushed.length) return;
  let verdict;
  try {
    const copies = settingsCopies(process.cwd());
    verdict = judge({ refs, copies, env: process.env });
  } catch (err) {
    // Past the quick pass, a failure refuses a push to a live branch by its usual name, saying why.
    const hits = pushed.filter((branch) => LIVE_NAMES.includes(branch));
    verdict = hits.length
      ? { allow: false, reason: `devkit: the push guard could not judge this push to ${listed(hits)}: ${err.message}` }
      : { allow: true };
  }
  if (!verdict.allow) {
    process.stderr.write(`${verdict.reason}\n`);
    process.exitCode = 1;
  }
}

/** Whether this file is the script node was asked to run (as the copy in a hooks folder, under any name). */
function runAsScript() {
  if (!process.argv[1]) return false;
  const real = (path) => {
    try {
      return realpathSync.native(path);
    } catch {
      return resolve(path);
    }
  };
  return real(process.argv[1]).toLowerCase() === real(fileURLToPath(import.meta.url)).toLowerCase();
}

if (runAsScript()) {
  main().catch((err) => {
    process.stderr.write(`devkit: the push guard failed: ${err.message}\n`);
    process.exitCode = 1;
  });
}
