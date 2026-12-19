#!/usr/bin/env node
// The release checkout ship.mjs works in: `.claude/worktrees/release` under
// the main checkout, on no branch, at origin's develop. Detached, so develop
// may stay checked out elsewhere, such as the live folder. It never pushes,
// and makes no develop: every project has one on origin, and where it has
// none, refresh.mjs --pr makes it.
// Usage: node develop.mjs --cwd <dir> [--json]

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

const WORKTREES = '.claude/worktrees/';

/** Where the release checkout is, under the main checkout. */
export const RELEASE_CHECKOUT = ['.claude', 'worktrees', 'release'];

const firstLine = (text) => String(text).split('\n')[0];

/** The commit a ref names, or null. */
function commitOf(exec, cwd, ref) {
  try {
    return exec('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd });
  } catch {
    return null;
  }
}

/** Whether `folder` is one of the repo's worktrees. */
function isWorktree(exec, cwd, folder) {
  const key = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  return exec('git', ['worktree', 'list', '--porcelain'], { cwd }).split('\n')
    .some((line) => line.startsWith('worktree ') && key(line.slice('worktree '.length).trim()) === key(folder));
}

/**
 * Make the release checkout where it is not already there. Throws, with what
 * to do, before anything is made.
 * @param {string} projectDir any folder in the project, a worktree included
 * @param {Exec} [exec]
 * @param {string} [developBranch] the branch ship.mjs read from committed settings
 * @returns {{ branch: string, worktree: string, made: boolean, problems: string[] }}
 */
export function develop(projectDir, exec = run, developBranch) {
  const common = resolve(exec('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: projectDir }));
  const root = dirname(common);
  const branch = developBranch ?? projectSettings(root, exec).settings.branches.develop;
  if (!branch) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it');
  const git = (...args) => exec('git', args, { cwd: root });
  const problems = [];
  try {
    git('fetch', 'origin');
  } catch (err) {
    problems.push(`could not fetch from origin, so this uses what this clone last knew: ${firstLine(err.message)}`);
  }
  if (commitOf(exec, root, `refs/remotes/origin/${branch}`) === null) {
    throw new Error(`origin has no ${branch}: run refresh.mjs --pr, which makes it`);
  }
  const worktree = join(root, ...RELEASE_CHECKOUT);
  let made = false;
  if (existsSync(worktree)) {
    if (!isWorktree(exec, root, worktree)) throw new Error(`there is already a folder at ${worktree} that is not the release checkout: move it away, then run this again`);
  } else {
    git('worktree', 'add', '--detach', worktree, `origin/${branch}`);
    made = true;
  }

  // Keep the checkout out of the main checkout's status: a local exclude, never committed.
  try {
    const exclude = join(common, 'info', 'exclude');
    mkdirSync(dirname(exclude), { recursive: true });
    const text = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
    if (!text.split(/\r?\n/).includes(WORKTREES)) appendFileSync(exclude, `${text && !text.endsWith('\n') ? '\n' : ''}${WORKTREES}\n`);
  } catch {
    // the status only shows the folder
  }
  return { branch, worktree, made, problems };
}

// The command line.

const USAGE = 'Usage: develop.mjs --cwd <dir> [--json]';

function parse(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--cwd') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`--cwd needs a value. ${USAGE}`);
      flags.cwd = value;
      i += 1;
    } else if (argv[i] === '--json') {
      flags.json = true;
    } else {
      throw new Error(`"${argv[i]}" is not an option. ${USAGE}`);
    }
  }
  return flags;
}

function main(argv) {
  const flags = parse(argv);
  const done = develop(flags.cwd ?? process.cwd(), run);
  if (flags.json) {
    console.log(JSON.stringify(done, null, 2));
    return;
  }
  console.log(`The release checkout is ${done.worktree}, at origin/${done.branch}${done.made ? ' (made now)' : ''}.`);
  for (const problem of done.problems) console.error(problem);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
