#!/usr/bin/env node
// Set up a batch of work in one step: the branch off the main ref, its
// worktree under the main checkout, the entry on the board, the issues'
// status labels, and the brief that starts the work session.
// Usage: node start-work.mjs --type <feat|fix|chore> --issue <n> --title "<t>" [--issues 12,13]
//          [--paths <a> <b> …] [--force] [--dry-run] [--json] --cwd <dir> --data <dir>
// Exits 2, having made nothing, when the work clashes with other work and --force is not given.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setStatus } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { branchName, sessionTitle } from './lib/names.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { board, claim, readWork } from './lib/work.mjs';
import { overlap, touches } from './overlap.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{ branch: string, worktree: string, sessionTitle: string, brief: string,
 *   issues: number[], paths: string[], clashes: { branch: string, shared: string[] }[] }} Plan
 */

const TYPES = ['feat', 'fix', 'chore'];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = join(PLUGIN, 'templates', 'work-brief.md');
const WORKTREES = '.claude/worktrees/';

/** The main checkout's root and its git folder, also from inside a linked worktree. */
function mainCheckout(projectDir, exec) {
  const common = resolve(exec('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: projectDir }));
  return { root: dirname(common), common };
}

/** Whether a ref names a commit in the repo at `cwd`. */
function refExists(exec, cwd, ref) {
  try {
    exec('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd });
    return true;
  } catch {
    return false;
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

/** How to take away a half-made batch, as text for Jason: nothing here runs it. */
function removeHint(root, branch, worktree) {
  return `to remove them, in ${root} run: git worktree remove --force "${worktree}" and then: git branch -D ${branch}`;
}

/**
 * A real path as a printed command needs it: absolute, forward slashes. A
 * session's shell has no plugin variables, so a script prints the path itself.
 */
const printed = (p) => resolve(p).replace(/\\/g, '/');

/** The command that puts a session id on a branch's board entry, with real paths. */
function claimCommand(dataDir, branch, rest = '') {
  return `node "${printed(join(PLUGIN, 'scripts', 'work.mjs'))}" claim ${branch} --session <your session id>${rest} --cwd . --data "${printed(dataDir)}"`;
}

/** Paths as git shows them: forward slashes, no leading `./`, no trailing slash. */
const normal = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

/** Which of `area` shares a file or folder with `paths`. */
const sharedWith = (area, paths) => area.filter((a) => paths.some((p) => touches(a, p) || touches(p, a)));

/**
 * Work out a batch: its branch, worktree, session title, brief, and the
 * board entries and unfinished branches that share files or folders with
 * `paths`. It makes nothing in the repository; reading the board may tidy
 * it (see `board`). A path with a line break or control character is refused.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {{ type: string, issue: number, title: string, issues?: number[], paths?: string[], exec: Exec }} ask
 * @returns {Plan}
 */
export function planWork(projectDir, dataDir, { type, issue, title, issues = [], paths = [], exec }) {
  if (!TYPES.includes(type)) throw new Error(`the type must be feat, fix or chore, not "${type}"`);
  if (!Number.isInteger(issue) || issue <= 0) throw new Error(`the issue must be a positive whole number, not "${issue}"`);
  if (typeof title !== 'string' || !title.trim()) throw new Error('the work needs a title');
  // eslint-disable-next-line no-control-regex
  const bad = paths.find((p) => typeof p !== 'string' || p === '' || /[\u0000-\u001f\u007f]/.test(p));
  if (bad !== undefined) throw new Error(`a path must be text, not empty, with no line breaks or control characters, not ${JSON.stringify(bad)}`);

  const { root } = mainCheckout(projectDir, exec);
  const { repo } = readSettings(root); // a project not on the toolkit is refused here, before anything else
  const branch = branchName(type, issue, title);
  const worktree = join(root, '.claude', 'worktrees', branch.replace(/\//g, '-'));

  if (refExists(exec, root, `refs/heads/${branch}`) || refExists(exec, root, `refs/remotes/origin/${branch}`)) {
    let tree = null;
    try {
      tree = worktreeOf(exec, root, branch);
    } catch {
      // no worktree list: say there is none
    }
    let onBoard = null;
    try {
      onBoard = readWork(dataDir, repo).some((e) => e.branch === branch);
    } catch {
      // the board cannot be read: say so below
    }
    const treeText = tree ? `its worktree is ${tree}` : 'no worktree has it checked out';
    const boardText = onBoard === null ? 'the board could not be read' : onBoard ? 'it is on the board' : 'it is not on the board';
    throw new Error(`a branch named ${branch} already exists: ${treeText}, and ${boardText}`);
  }
  if (existsSync(worktree)) throw new Error(`a worktree folder ${worktree} already exists`);

  const area = paths.map(normal).filter(Boolean);
  const allIssues = [...new Set([issue, ...issues])];
  const titled = sessionTitle(issue, title);

  let rows;
  try {
    rows = board(root, dataDir);
  } catch (err) {
    throw new Error(`could not read the board: ${err.message}`);
  }

  const clashes = [];
  if (area.length) {
    const onBoard = new Set();
    for (const row of rows) {
      onBoard.add(row.branch);
      const shared = [...new Set(sharedWith([...row.paths.map(normal), ...row.files], area))];
      if (shared.length) clashes.push({ branch: row.branch, shared });
    }
    for (const other of overlap(root, { paths: area })) {
      const name = other.branch.replace(/^origin\//, '');
      if (onBoard.has(name)) continue;
      const shared = sharedWith(other.files, area);
      if (shared.length) clashes.push({ branch: other.branch, shared });
    }
  }

  const fill = {
    title: titled,
    branch,
    issues: allIssues.map((n) => `#${n}`).join(', '),
    paths: area.length
      ? area.join(', ')
      : `not named yet: before your first edit, claim it on the board instead of step 1's command: \`${claimCommand(dataDir, branch, ' --paths <folder> <folder>')}\``,
    work: printed(join(PLUGIN, 'scripts', 'work.mjs')),
    labels: printed(join(PLUGIN, 'scripts', 'labels.mjs')),
    standard: printed(join(PLUGIN, 'STANDARD.md')),
    data: printed(dataDir),
    repo,
  };
  const brief = readFileSync(TEMPLATE, 'utf8').replace(/\{\{(\w+)\}\}/g, (all, key) => fill[key] ?? all);

  return { branch, worktree, sessionTitle: titled, brief, issues: allIssues, paths: area, clashes };
}

/**
 * Make a planned batch: fetch the main branch, add the worktree on the new
 * branch at the main ref, put it on the board as `building`, and set each
 * issue's status label to `building`. A failed fetch or label call is named in
 * `problems` and the rest goes on; a failed worktree step stops everything.
 * @param {Plan} plan
 * @param {{ projectDir: string, dataDir: string, exec: Exec, force?: boolean }} opts
 * @returns {{ branch: string, worktree: string, sessionTitle: string, brief: string, problems: string[] }}
 */
export function startWork(plan, { projectDir, dataDir, exec, force = false }) {
  if (plan.clashes.length && !force) {
    const list = plan.clashes.map((c) => `${c.branch} (${c.shared.join(', ')})`).join('; ');
    throw new Error(`the work shares files with ${list}; make it one batch or one after the other, or go ahead with force`);
  }
  const { root, common } = mainCheckout(projectDir, exec);
  const { repo, branches } = readSettings(root);
  const main = branches.main;
  const problems = [];

  try {
    exec('git', ['fetch', 'origin', main], { cwd: root });
  } catch (err) {
    problems.push(`could not fetch origin/${main}, so the work starts from the local ref: ${err.message}`);
  }
  const base = refExists(exec, root, `refs/remotes/origin/${main}`) ? `origin/${main}` : main;

  const branchBefore = refExists(exec, root, `refs/heads/${plan.branch}`);
  try {
    exec('git', ['worktree', 'add', '--no-track', '-b', plan.branch, plan.worktree, base], { cwd: root });
  } catch (err) {
    const made = [];
    if (!branchBefore && refExists(exec, root, `refs/heads/${plan.branch}`)) made.push(`the branch ${plan.branch}`);
    if (existsSync(plan.worktree)) made.push(`the worktree ${plan.worktree}`);
    const half = made.length
      ? `; it got as far as making ${made.join(' and ')}, which now exist, and nothing is on the board; ${removeHint(root, plan.branch, plan.worktree)}`
      : '';
    throw new Error(`could not make the worktree: ${err.message}${half}`);
  }

  // Keep the new folder out of the main checkout's status: a local exclude, never committed.
  try {
    const exclude = join(common, 'info', 'exclude');
    mkdirSync(dirname(exclude), { recursive: true });
    const text = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
    if (!text.split(/\r?\n/).includes(WORKTREES)) appendFileSync(exclude, `${text && !text.endsWith('\n') ? '\n' : ''}${WORKTREES}\n`);
  } catch {
    // the status only shows the folder
  }

  try {
    claim(dataDir, repo, { branch: plan.branch, sessionId: null, title: plan.sessionTitle, issues: plan.issues, paths: plan.paths, clone: common });
  } catch (err) {
    throw new Error(`the branch ${plan.branch} and the worktree ${plan.worktree} now exist, but the board entry could not be written (${err.message}); `
      + `to finish, run in the worktree: ${claimCommand(dataDir, plan.branch).replace('<your session id>', '<session id>')}; `
      + `or ${removeHint(root, plan.branch, plan.worktree)}`);
  }

  for (const n of plan.issues) {
    try {
      setStatus(repo, n, 'building', exec);
    } catch (err) {
      problems.push(`could not set #${n} to building: ${err.message}`);
    }
  }
  return { branch: plan.branch, worktree: plan.worktree, sessionTitle: plan.sessionTitle, brief: plan.brief, problems };
}

// The command line.

function parse(argv) {
  const flags = {};
  let current = null;
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      current = arg.slice(2);
      flags[current] = [];
    } else if (current) {
      flags[current].push(arg);
      if (current !== 'paths') current = null;
    } else {
      throw new Error(`"${arg}" is not an option`);
    }
  }
  return flags;
}

function value(flags, name) {
  const v = flags[name]?.[0];
  if (!v) throw new Error(`--${name} needs a value`);
  return v;
}

const asNumber = (text) => (/^\d+$/.test(text) ? Number(text) : text);

function main(argv) {
  const flags = parse(argv);
  const cwd = flags.cwd?.[0] ?? process.cwd();
  const dataDir = value(flags, 'data');
  const issues = flags.issues
    ? value(flags, 'issues').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      if (!/^[1-9]\d*$/.test(s)) throw new Error(`--issues must be issue numbers like 12,13, not "${flags.issues[0]}"`);
      return Number(s);
    })
    : [];
  const plan = planWork(cwd, dataDir, {
    type: value(flags, 'type'),
    issue: asNumber(value(flags, 'issue')),
    title: value(flags, 'title'),
    issues,
    paths: flags.paths ?? [],
    exec: run,
  });

  if (plan.clashes.length && !flags.force) {
    if (flags.json) console.log(JSON.stringify(plan, null, 2));
    else {
      console.log(`Nothing made: ${plan.branch} would share files with other work in flight.`);
      for (const c of plan.clashes) console.log(`  ${c.branch}: ${c.shared.join(', ')}`);
      console.log('Make it one batch, or one after the other, or run again with --force.');
    }
    process.exitCode = 2;
    return;
  }

  const done = flags['dry-run'] ? { ...plan, problems: [] } : startWork(plan, { projectDir: cwd, dataDir, exec: run, force: true });
  if (flags.json) {
    console.log(JSON.stringify(done, null, 2));
    return;
  }
  console.log([done.worktree, done.branch, done.sessionTitle, '', done.brief.trimEnd()].join('\n'));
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
