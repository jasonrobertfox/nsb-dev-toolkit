#!/usr/bin/env node
// Which other unfinished branches touch the same files as this one.
// Reads local refs only: it never fetches.
// Usage: node overlap.mjs --cwd <dir> [--paths <a> <b> …] [--json]

import { resolve } from 'node:path';
import { baseRef } from './lib/base.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { SettingsError } from './lib/settings.mjs';

/**
 * @typedef {{ branch: string, worktree: string | null, files: string[], shared: string[] }} Overlap
 */

/**
 * The main, develop and production branch names, from the project's settings
 * (lib/project.mjs: origin's develop's copy when this folder's own name no
 * develop and that one does); `main`, none and `production` when the project
 * has no settings file.
 * @returns {{ main: string, develop: string | null, production: string }}
 */
export function branchNames(top) {
  try {
    const { branches } = projectSettings(top).settings;
    return { main: branches.main, develop: branches.develop, production: branches.production ?? 'production' };
  } catch (err) {
    if (err instanceof SettingsError && err.code === 'missing') return { main: 'main', develop: null, production: 'production' };
    throw err;
  }
}

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** Local branch name → the path of the worktree that has it checked out. */
function worktrees(git) {
  const found = new Map();
  let path = null;
  for (const line of git('worktree', 'list', '--porcelain').split('\n')) {
    if (line.startsWith('worktree ')) path = resolve(line.slice('worktree '.length).trim());
    else if (line.startsWith('branch refs/heads/') && path) found.set(line.slice('branch refs/heads/'.length).trim(), path);
  }
  return found;
}

/** Repo paths as git shows them: forward slashes, no leading `./`. */
const normal = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');

/** Whether `file` is `path`, or under the folder `path`. */
export function touches(file, path) {
  const p = normal(path).replace(/\/+$/, '');
  return p === '' || file === p || file.startsWith(`${p}/`);
}

/**
 * Every other unfinished branch, local or remote-tracking, with the files it
 * changes since its merge base with the main ref, and which of them this
 * branch (its commits and its uncommitted changes) or the given `paths` also
 * touch. A branch is unfinished when it holds commits the base lacks: the
 * project's base (lib/base.mjs), `origin/<develop>` where it has one, else
 * `origin/<main>`, else the local main branch. Never lists the main, develop,
 * production or `release/v*` branches, or this branch.
 * @param {string} projectDir
 * @param {{ paths?: string[] }} [opts]
 * @returns {Overlap[]}
 */
export function overlap(projectDir, { paths = [] } = {}) {
  const top = run('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir });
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
  const mainRef = baseRef(exists, names);
  if (!mainRef) throw new Error(`there is no ${names.main} branch to compare with`);

  let current = null;
  try {
    current = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    // A detached HEAD is on no branch.
  }
  const skip = (name) => [names.main, names.develop, names.production, current].includes(name) || name.startsWith('release/v');

  // Branch name → the ref to read; a local branch wins over a remote-tracking one.
  const candidates = new Map();
  for (const ref of lines(git('for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'))) {
    if (ref.startsWith('refs/heads/')) {
      const name = ref.slice('refs/heads/'.length);
      candidates.set(name, { label: name, ref });
    } else {
      const short = ref.slice('refs/remotes/'.length);
      const name = short.slice(short.indexOf('/') + 1);
      if (name === 'HEAD' || short.indexOf('/') === -1) continue;
      if (!candidates.has(name)) candidates.set(name, { label: short, ref });
    }
  }

  // --no-renames: a renamed file counts under its old name too, so another branch editing it is seen.
  const changed = (...range) => lines(git('diff', '--name-only', '--no-renames', ...range));

  const mine = new Set();
  if (exists('HEAD')) {
    try {
      for (const f of changed(`${mainRef}...HEAD`)) mine.add(f);
    } catch {
      // No merge base with the main ref: this branch's commits cannot be compared, the rest still can.
    }
    for (const f of changed('HEAD')) mine.add(f);
  }
  for (const f of lines(git('ls-files', '--others', '--exclude-standard'))) mine.add(f);
  const shares = (file) => mine.has(file) || paths.some((p) => touches(file, p));

  const where = worktrees(git);
  const found = [];
  for (const [name, { label, ref }] of candidates) {
    if (skip(name)) continue;
    if (Number(git('rev-list', '--count', `${mainRef}..${ref}`)) === 0) continue;
    let files;
    try {
      files = changed(`${mainRef}...${ref}`).sort();
    } catch {
      continue; // No merge base with the main ref: nothing to compare.
    }
    found.push({
      branch: label,
      worktree: ref.startsWith('refs/heads/') ? where.get(name) ?? null : null,
      files,
      shared: files.filter(shares),
    });
  }
  return found.sort((a, b) => a.branch.localeCompare(b.branch));
}

// The command line.

function main(argv) {
  const at = argv.indexOf('--cwd');
  const cwd = at === -1 ? process.cwd() : argv[at + 1];
  const from = argv.indexOf('--paths');
  const paths = [];
  if (from !== -1) {
    for (const arg of argv.slice(from + 1)) {
      if (arg.startsWith('--')) break;
      paths.push(arg);
    }
  }
  const list = overlap(cwd, { paths });
  if (argv.includes('--json')) {
    console.log(JSON.stringify(list, null, 2));
    return;
  }
  const sharing = list.filter((e) => e.shared.length > 0);
  if (sharing.length === 0) {
    console.log('No other unfinished branch touches these files.');
    return;
  }
  console.log(sharing
    .map((e) => [`${e.branch}${e.worktree ? ` (checked out at ${e.worktree})` : ''} also touches:`, ...e.shared.map((f) => `  ${f}`)].join('\n'))
    .join('\n\n'));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.log(`Could not read branches: ${err.message}`);
  }
  process.exitCode = 0;
}
