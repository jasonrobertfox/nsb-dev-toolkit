#!/usr/bin/env node
// Make a project's develop branch and the release manager's checkout of it,
// `.claude/worktrees/develop` under the main checkout. It takes the local
// develop where there is one, else origin's (tracking it), else makes it from
// --from (default origin's main). It never pushes: the release manager pushes
// develop by hand, and only once the whole check has passed on it. In a moved
// project (`roles: "split"`) only the session holding the release role makes
// it, naming itself with --as <id>.
// Usage: node develop.mjs --cwd <dir> [--from <ref>] [--as <id> --data <dir>] [--json]

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { requireReleaseRole } from './lib/release-role.mjs';
import { run } from './lib/run.mjs';
import { readSettings, SettingsError } from './lib/settings.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

const WORKTREES = '.claude/worktrees/';

const firstLine = (text) => String(text).split('\n')[0];

/** The main checkout's root and its git folder, also from inside a linked worktree. */
function mainCheckout(projectDir, exec) {
  const common = resolve(exec('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: projectDir }));
  return { root: dirname(common), common };
}

/** The commit a ref names, or null. */
function commitOf(exec, cwd, ref) {
  try {
    return exec('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd });
  } catch {
    return null;
  }
}

/** The folder of the worktree that has `branch` checked out, or null. */
function worktreeOf(exec, cwd, branch) {
  let path = null;
  for (const line of exec('git', ['worktree', 'list', '--porcelain'], { cwd }).split('\n')) {
    if (line.startsWith('worktree ')) path = resolve(line.slice('worktree '.length).trim());
    else if (line.trim() === `branch refs/heads/${branch}`) return path;
  }
  return null;
}

/**
 * Make the develop branch and its checkout, where they are not already there.
 * @param {string} projectDir any folder in the project, a worktree included
 * @param {{ from?: string, as?: string, dataDir?: string }} opts `from`: the commit a new develop starts at; refused when
 *   origin already has develop. `as` and `dataDir`: in a moved project, the release role holder's id and the data folder
 * @param {Exec} exec
 * @returns {{ branch: string, worktree: string, made: boolean, onOrigin: boolean, problems: string[] }}
 */
export function develop(projectDir, { from, as, dataDir } = {}, exec = run) {
  const { root, common } = mainCheckout(projectDir, exec);
  let project = null;
  try {
    project = projectSettings(root, exec).settings;
  } catch {
    // no settings, or settings with problems: read below as before
  }
  requireReleaseRole(project, dataDir, as);
  let settings = null;
  try {
    settings = readSettings(root);
  } catch (err) {
    if (!(err instanceof SettingsError && err.code === 'missing')) throw err;
  }
  const main = settings?.branches.main ?? 'main';
  const branch = settings?.branches.develop ?? 'develop';
  const git = (...args) => exec('git', args, { cwd: root });
  const problems = [];

  try {
    git('fetch', 'origin');
  } catch (err) {
    problems.push(`could not fetch from origin, so this uses what this clone last knew: ${firstLine(err.message)}`);
  }
  const onOrigin = commitOf(exec, root, `refs/remotes/origin/${branch}`) !== null;
  const local = commitOf(exec, root, `refs/heads/${branch}`);

  // Every refusal comes before anything is made.
  let start = null;
  if (from !== undefined) {
    if (onOrigin) throw new Error(`origin already has ${branch}: it is taken from there, so leave out --from`);
    start = commitOf(exec, root, from);
    if (start === null) throw new Error(`${from} is not a commit this clone has`);
    if (local !== null && local !== start) {
      throw new Error(`a local ${branch} already exists at another commit: leave out --from to use it, or look at why it is there`);
    }
  } else if (local === null && !onOrigin) {
    const ref = commitOf(exec, root, `refs/remotes/origin/${main}`) !== null ? `origin/${main}` : main;
    start = commitOf(exec, root, ref);
    if (start === null) throw new Error(`there is no ${main} to make ${branch} from`);
  }
  const checkedOut = worktreeOf(exec, root, branch);
  const target = join(root, '.claude', 'worktrees', 'develop');
  if (!checkedOut && existsSync(target)) {
    throw new Error(`there is already a folder at ${target} that is not ${branch}'s checkout: move it away, then run this again`);
  }

  let made = false;
  if (local === null) {
    if (start === null) git('branch', '--track', branch, `origin/${branch}`);
    else git('branch', '--no-track', branch, start);
    made = true;
  }

  let worktree = checkedOut;
  if (!worktree) {
    git('worktree', 'add', target, branch);
    worktree = target;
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

  return { branch, worktree, made, onOrigin, problems };
}

// The command line.

const USAGE = 'Usage: develop.mjs --cwd <dir> [--from <ref>] [--as <id> --data <dir>] [--json]';

function parse(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name === 'cwd' || name === 'from' || name === 'as' || name === 'data') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`--${name} needs a value. ${USAGE}`);
      flags[name] = value;
      i += 1;
    } else if (name === 'json') {
      flags.json = true;
    } else {
      throw new Error(`"${argv[i]}" is not an option. ${USAGE}`);
    }
  }
  return flags;
}

function main(argv) {
  const flags = parse(argv);
  const done = develop(flags.cwd ?? process.cwd(), { from: flags.from, as: flags.as, dataDir: flags.data }, run);
  if (flags.json) {
    console.log(JSON.stringify(done, null, 2));
    return;
  }
  const lines = [
    `${done.branch} is checked out at ${done.worktree}${done.made ? ' (made now)' : ''}.`,
    done.onOrigin
      ? `origin has ${done.branch}.`
      : `${done.branch} is not on origin yet: push it only once the whole check has passed on it.`,
  ];
  console.log(lines.join('\n'));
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
