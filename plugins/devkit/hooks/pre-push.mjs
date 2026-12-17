#!/usr/bin/env node
// The release role's guard for any agent: a git pre-push hook. In a project
// that works as Architect, builders and Integrator (`roles: "split"` in any
// copy of its settings), a push to a live branch (main, develop, production,
// and the names its settings give them) goes only when the environment
// variable DEVKIT_ROLE names the session holding the release role. The
// toolkit's scripts set it for their own pushes when run with --as <id>.
// Every other push passes untouched, as does every push in a project that
// has not moved. A guard against mistakes, not a lock: anyone can set the
// variable by hand, and the rules say never to.
//
// It imports nothing from the toolkit: git-hook.mjs copies it into the
// repo's hooks folder, so it keeps working when the toolkit's own folder
// moves with a new version.
// Usage (from the hooks folder's pre-push, git's ref lines on stdin):
//   node devkit-pre-push.mjs --data <dir> <remote> <url>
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
const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;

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

/** Whether any copy of the settings says the project has moved. */
const moved = (copies) => copies.some((copy) => copy?.roles === 'split');

/** A list of names as text: `main`, `main and develop`, `main, develop and production`. */
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * Whether the push may go.
 * @param {{ refs: string, copies: (object | null)[], role: { sessionId: string, title: string } | null,
 *   env: Record<string, string | undefined> }} input
 *   `copies` are the settings as raw JSON (null where a copy is missing or unreadable)
 * @returns {{ allow: boolean, reason?: string }}
 */
export function judge({ refs, copies, role, env }) {
  const pushed = pushedBranches(refs);
  if (!pushed.length) return { allow: true };
  const live = liveNames(copies);
  const hits = [...new Set(pushed.filter((branch) => live.has(branch)))];
  if (!hits.length || !moved(copies)) return { allow: true };
  const as = env.DEVKIT_ROLE;
  if (role && isText(as) && as === role.sessionId) return { allow: true };
  return { allow: false, reason: refusal(hits, role) };
}

function refusal(hits, role) {
  const names = listed(hits);
  const holder = role
    ? `"${role.title}" holds the release role.`
    : 'No session holds the release role: the Architect starts the Integrator, which takes it.';
  return `devkit: this push to ${names} is refused. Only the session holding the release role pushes ${names}, `
    + `through the toolkit's scripts run with --as <its id>. ${holder} `
    + 'Hand your branch over instead (/devkit:hand-over), or push your own branch and say so on its issue.';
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

/**
 * The session holding the release role, from the file role.mjs writes:
 * `<data>/roles/<owner>__<name>.json`. Null when there is none or it cannot be read.
 * @param {string | undefined} data
 * @param {string | undefined} repo
 * @returns {{ sessionId: string, title: string } | null}
 */
export function readHolder(data, repo) {
  const match = REPO.exec(repo ?? '');
  if (!isText(data) || !match) return null;
  const obj = parsed(() => readFileSync(join(data, 'roles', `${match[1]}__${match[2]}.json`), 'utf8'));
  if (!isText(obj?.sessionId)) return null;
  return { sessionId: obj.sessionId, title: isText(obj.title) ? obj.title : obj.sessionId };
}

/** The repo a role is read for: the first copy that says split and names one, else any copy's. */
function repoOf(copies) {
  const named = (copy) => isText(copy?.repo);
  return (copies.find((copy) => copy?.roles === 'split' && named(copy)) ?? copies.find(named))?.repo;
}

async function readStdin() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main(argv) {
  const at = argv.indexOf('--data');
  const data = at === -1 ? undefined : argv[at + 1];
  const refs = await readStdin();
  const pushed = pushedBranches(refs);
  if (!pushed.length) return;
  let verdict;
  try {
    const copies = settingsCopies(process.cwd());
    verdict = judge({ refs, copies, role: readHolder(data, repoOf(copies)), env: process.env });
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
  main(process.argv.slice(2)).catch((err) => {
    process.stderr.write(`devkit: the push guard failed: ${err.message}\n`);
    process.exitCode = 1;
  });
}
