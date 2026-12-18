#!/usr/bin/env node
// Start a piece of work in one step. Two ways:
// - here (--here), run by a session the app started in its own worktree: the
//   app's branch, cut from origin's develop, is renamed in place to the
//   piece's name (never a second worktree), claimed on the board with the
//   session's id and its issues, and the issues labelled `building`;
// - a new worktree, for a patch (--patch, cut from origin's main) or for an
//   agent with no app worktree (Codex): the branch off origin's develop (or
//   the piece it builds on, --from, once that is off the board) and its
//   worktree under the main checkout, claimed and labelled the same way.
// Either way it prints the session's title, and what else is under way: each
// piece building on the board and each open pull request into develop, and,
// where --paths is given, which of them touch the same paths. Past the
// `builders` count it says so in one line. It never refuses for either.
// Usage: node start-work.mjs --here --issue <n> --title "<few words>" [--type feat|fix|chore] [--issues 12,13]
//          [--paths <a> <b> …] --session <id> [--json] --cwd . --data <dir>
//        node start-work.mjs --issue <n> --title "<few words>" [--type feat|fix|chore] [--issues 12,13]
//          [--paths <a> <b> …] [--from <branch> | --patch] [--session <id>] [--dry-run] [--json] --cwd <dir> --data <dir>
// A project with no develop is refused: refresh.mjs --pr makes it.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setStatus } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { branchName, builderTitle } from './lib/names.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { board, claim, readWork } from './lib/work.mjs';
import { overlap, touches } from './overlap.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/**
 * @typedef {{ what: string, branch: string, shared: string[] }} UnderWay
 *   another piece or open pull request: `what` names it (`#51 The joinery`, or the branch on the board),
 *   `shared` the paths it touches that this piece names
 * @typedef {{ branch: string, worktree: string, title: string, sessionTitle: string, issues: number[], paths: string[],
 *   from: string | null, patch: boolean, base: string, underWay: UnderWay[], overCount: string | null }} Plan
 *   `base` is the branch the work is cut from: the piece it builds on, `main` for a patch, else develop.
 */

const TYPES = ['feat', 'fix', 'chore'];
const WORKTREES = '.claude/worktrees/';
const DEFAULT_BUILDERS = 3;
/** A branch name git can take as one argument. */
const BRANCH = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;
/** The app's own branch in its worktree: `<prefix>/<name>`, any prefix. */
const APP_BRANCH = /^[^/\s]+\/[^/\s]+$/;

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

/** Whether `a` is an ancestor of `b` (or the same commit). */
function isAncestor(exec, cwd, a, b) {
  try {
    exec('git', ['merge-base', '--is-ancestor', a, b], { cwd });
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

/** How to take away a half-made piece, as text for Jason: nothing here runs it. */
function removeHint(root, branch, worktree) {
  return `to remove them, in ${root} run: git worktree remove --force "${worktree}" and then: git branch -D ${branch}`;
}

/** Paths as git shows them: forward slashes, no leading `./`, no trailing slash. */
const normal = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');

/** Which of this piece's `area` shares a file or folder with another's `paths`. */
const sharedWith = (area, paths) => area.filter((a) => paths.some((p) => touches(a, p) || touches(p, a)));

/** Keep the worktrees folder out of the main checkout's status: a local exclude, never committed. */
function excludeWorktrees(common) {
  try {
    const exclude = join(common, 'info', 'exclude');
    mkdirSync(dirname(exclude), { recursive: true });
    const text = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
    if (!text.split(/\r?\n/).includes(WORKTREES)) appendFileSync(exclude, `${text && !text.endsWith('\n') ? '\n' : ''}${WORKTREES}\n`);
  } catch {
    // the status only shows the folder
  }
}

/**
 * What else is under way: each piece on the board but `branch`, and each open
 * pull request into `base` whose branch is not on the board; with `area`,
 * the paths each shares with it. Unfinished branches not on either touching
 * the same paths are named too. A pull request list that cannot be read is a
 * problem, never a refusal.
 * @returns {{ underWay: UnderWay[], problems: string[] }}
 */
function underWayOf({ root, repo, rows, branch, from, base, area, exec }) {
  const underWay = [];
  const problems = [];
  const named = new Set([branch]);
  for (const row of rows) {
    if (row.branch === branch) continue;
    named.add(row.branch);
    const shared = area.length ? sharedWith(area, [...row.paths.map(normal), ...row.files]) : [];
    underWay.push({ what: `${row.branch} (${row.state === 'handed-over' ? 'handed over' : 'building'})`, branch: row.branch, shared });
  }
  try {
    const prs = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--base', base, '--state', 'open', '--json', 'number,title,headRefName,files']) || '[]');
    for (const pr of prs) {
      if (named.has(pr.headRefName)) {
        const row = underWay.find((u) => u.branch === pr.headRefName);
        if (row) row.what = `#${pr.number} ${pr.title} (${pr.headRefName})`;
        continue;
      }
      named.add(pr.headRefName);
      const files = (pr.files ?? []).map((f) => normal(String(f.path ?? '')));
      underWay.push({ what: `#${pr.number} ${pr.title} (${pr.headRefName})`, branch: pr.headRefName, shared: area.length ? sharedWith(area, files) : [] });
    }
  } catch (err) {
    problems.push(`could not list the open pull requests into ${base}: ${err.message.split('\n')[0]}`);
  }
  if (area.length) {
    for (const other of overlap(root, { paths: area })) {
      const name = other.branch.replace(/^origin\//, '');
      if (named.has(name) || name === from) continue;
      named.add(name);
      const shared = sharedWith(area, other.files);
      if (shared.length) underWay.push({ what: `${name} (not on the board)`, branch: name, shared });
    }
  }
  return { underWay, problems };
}

/** The lines that say what else is under way, and the builders line. */
export function underWayLines(underWay, overCount) {
  const lines = underWay.map((u) => (u.shared.length
    ? `${u.what} touches ${u.shared.join(', ')}: wait behind it, or say go`
    : u.what));
  if (overCount) lines.push(overCount);
  return lines;
}

/** The checked arguments every way shares, and the project's settings. */
function asked(projectDir, { type = 'feat', issue, title, issues = [], paths = [] }, exec) {
  if (!TYPES.includes(type)) throw new Error(`the type must be feat, fix or chore, not "${type}"`);
  if (!Number.isInteger(issue) || issue <= 0) throw new Error(`the issue must be a positive whole number, not "${issue}"`);
  if (typeof title !== 'string' || !title.trim()) throw new Error('the work needs a title');
  // eslint-disable-next-line no-control-regex
  const bad = paths.find((p) => typeof p !== 'string' || p === '' || /[\u0000-\u001f\u007f]/.test(p));
  if (bad !== undefined) throw new Error(`a path must be text, not empty, with no line breaks or control characters, not ${JSON.stringify(bad)}`);
  const { root, common } = mainCheckout(projectDir, exec);
  const { settings } = projectSettings(root, exec);
  if (!settings.branches.develop) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it');
  return {
    root, common, settings,
    branch: branchName(type, issue, title),
    sessionTitle: builderTitle(settings.acronym, issue, title),
    issues: [...new Set([issue, ...issues])],
    area: paths.map(normal).filter(Boolean),
  };
}

/** The board's rows, or a refusal saying it could not be read. */
function rowsOf(root, dataDir) {
  try {
    return board(root, dataDir);
  } catch (err) {
    throw new Error(`could not read the board: ${err.message}`);
  }
}

/** The one line said past the `builders` count, or null. */
function overCountLine(rows, settings) {
  const cap = settings.builders ?? DEFAULT_BUILDERS;
  const building = rows.length + 1;
  return building > cap ? `${building} pieces are open with this one, past the ${cap} the settings name: it goes ahead.` : null;
}

/** Label each issue `building`; a failure is a problem. */
function labelBuilding(repo, issues, exec, problems) {
  for (const n of issues) {
    try {
      setStatus(repo, n, 'building', exec);
    } catch (err) {
      problems.push(`could not set #${n} to building: ${err.message}`);
    }
  }
}

/**
 * Start the piece in the app's own worktree, the checkout `projectDir` names.
 * Refused, with nothing changed, unless it is a linked worktree on the app's
 * branch (`<prefix>/<name>`) or already on the piece's, cut from origin's
 * develop. On the piece's branch already, it only claims.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {{ type?: string, issue: number, title: string, issues?: number[], paths?: string[], session: string, exec?: Exec }} ask
 * @returns {{ branch: string, worktree: string, sessionTitle: string, renamed: boolean, issues: number[],
 *   underWay: UnderWay[], overCount: string | null, problems: string[] }}
 */
export function startHere(projectDir, dataDir, { session, exec = run, ...ask }) {
  if (typeof session !== 'string' || !session.trim()) throw new Error('--here needs --session <your session id>: the piece is claimed for it');
  const a = asked(projectDir, ask, exec);
  const { root, common, settings, branch } = a;
  const { repo, branches } = settings;
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const top = resolve(git('rev-parse', '--show-toplevel'));
  const samePath = (x, y) => (process.platform === 'win32' ? resolve(x).toLowerCase() === resolve(y).toLowerCase() : resolve(x) === resolve(y));
  if (samePath(top, root)) throw new Error('--here runs in the app\'s own worktree, not in the main checkout: start the session in a worktree, or leave out --here');
  let current;
  try {
    current = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    throw new Error('this worktree is on no branch: --here renames the app\'s branch, so start from it');
  }
  const already = current === branch;
  if (!already && !APP_BRANCH.test(current)) throw new Error(`this worktree is on ${current}, not the app's own branch (<prefix>/<name>) nor ${branch}`);
  if (!already && [branches.main, branches.develop, branches.production].includes(current)) {
    throw new Error(`this worktree is on ${current}: --here renames only the app's own branch`);
  }
  const problems = [];
  try {
    git('fetch', '-q', 'origin', branches.develop);
  } catch (err) {
    problems.push(`could not fetch origin/${branches.develop}, so the one fetched before is used: ${err.message.split('\n')[0]}`);
  }
  if (!refExists(exec, root, `refs/remotes/origin/${branches.develop}`)) throw new Error(`origin has no ${branches.develop}: run refresh.mjs --pr, which makes it`);
  if (!isAncestor(exec, projectDir, `origin/${branches.develop}`, 'HEAD')) {
    throw new Error(`${current} is not cut from origin/${branches.develop}: with nothing committed on it yet, bring it there with `
      + `\`git merge --ff-only origin/${branches.develop}\` (else \`git rebase origin/${branches.develop}\`), then run this again`);
  }
  if (!already && (refExists(exec, root, `refs/heads/${branch}`) || refExists(exec, root, `refs/remotes/origin/${branch}`))) {
    const tree = worktreeOf(exec, root, branch);
    throw new Error(`a branch named ${branch} already exists${tree ? `, checked out at ${tree}` : ''}: pick another title, or work there`);
  }
  const rows = rowsOf(root, dataDir);
  const { underWay, problems: listed } = underWayOf({ root, repo, rows, branch, from: null, base: branches.develop, area: a.area, exec });
  problems.push(...listed);
  const overCount = already ? null : overCountLine(rows.filter((r) => r.branch !== branch), settings);

  if (!already) git('branch', '-m', current, branch);
  excludeWorktrees(common);
  claim(dataDir, repo, {
    branch, sessionId: session.trim(), title: a.sessionTitle, issues: a.issues, paths: a.area, clone: common, base: branches.develop,
  });
  labelBuilding(repo, a.issues, exec, problems);
  return { branch, worktree: top, sessionTitle: a.sessionTitle, renamed: !already, issues: a.issues, underWay, overCount, problems };
}

/**
 * Work out a piece in a new worktree: its branch, worktree, title, and what
 * else is under way. It makes nothing in the repository; reading the board
 * may tidy it (see `board`). Refused: a branch or worktree that exists, a
 * patch that is not a fix or builds on another piece, and --from naming a
 * piece still on the board (#46: build on it once it is on develop).
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {{ type?: string, issue: number, title: string, issues?: number[], paths?: string[],
 *   from?: string, patch?: boolean, exec?: Exec }} ask
 * @returns {Plan}
 */
export function planWork(projectDir, dataDir, { from, patch = false, exec = run, ...ask }) {
  const a = asked(projectDir, ask, exec);
  const { root, settings, branch } = a;
  const { repo, branches } = settings;
  const builtOn = from === undefined || from === null || from === '' ? null : String(from);
  if (builtOn !== null && (!BRANCH.test(builtOn) || [branches.main, branches.develop, branches.production].includes(builtOn))) {
    throw new Error(`--from must name another piece's branch, not "${builtOn}"`);
  }
  if (patch && (ask.type ?? 'feat') !== 'fix') throw new Error('a patch is a fix: give --type fix');
  if (patch && builtOn !== null) throw new Error(`a patch starts from main, so it cannot also build on ${builtOn}`);
  const base = builtOn ?? (patch ? branches.main : branches.develop);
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

  const rows = rowsOf(root, dataDir);
  if (builtOn !== null && rows.some((row) => row.branch === builtOn)) {
    throw new Error(`${builtOn} is still on the board, not finished: build on it once it is on ${branches.develop}, from origin/${branches.develop}`);
  }
  const { underWay, problems } = underWayOf({ root, repo, rows, branch, from: builtOn, base: branches.develop, area: a.area, exec });
  return {
    branch, worktree, title: ask.title.trim(), sessionTitle: a.sessionTitle, issues: a.issues, paths: a.area,
    from: builtOn, patch: Boolean(patch), base, underWay, overCount: overCountLine(rows, settings), problems,
  };
}

/**
 * Make a planned piece: fetch the branch it is cut from (`plan.base`, which
 * origin must have), add the worktree on the new branch there, put it on the
 * board as `building` (for `session` where given), and set each issue's
 * status label to `building`. A failed fetch or label call is named in
 * `problems` and the rest goes on; a failed worktree or board step stops everything.
 * @param {Plan} plan
 * @param {{ projectDir: string, dataDir: string, session?: string, exec?: Exec }} opts
 * @returns {{ branch: string, worktree: string, sessionTitle: string, underWay: UnderWay[], overCount: string | null, problems: string[] }}
 */
export function startWork(plan, { projectDir, dataDir, session, exec = run }) {
  const { root, common } = mainCheckout(projectDir, exec);
  const { repo } = projectSettings(root, exec).settings;
  const problems = [...(plan.problems ?? [])];
  let fetched = null;
  try {
    exec('git', ['fetch', 'origin', plan.base], { cwd: root });
  } catch (err) {
    fetched = err;
  }
  if (!refExists(exec, root, `refs/remotes/origin/${plan.base}`)) {
    const why = plan.from ? 'a piece is cut only from a pushed branch' : 'run refresh.mjs --pr, which makes develop';
    throw new Error(`origin has no ${plan.base}: ${why}${fetched ? ` (${fetched.message})` : ''}`);
  }
  if (fetched) problems.push(`could not fetch origin/${plan.base}, so the work starts from the one fetched before: ${fetched.message}`);

  const branchBefore = refExists(exec, root, `refs/heads/${plan.branch}`);
  try {
    exec('git', ['worktree', 'add', '--no-track', '-b', plan.branch, plan.worktree, `origin/${plan.base}`], { cwd: root });
  } catch (err) {
    const made = [];
    if (!branchBefore && refExists(exec, root, `refs/heads/${plan.branch}`)) made.push(`the branch ${plan.branch}`);
    if (existsSync(plan.worktree)) made.push(`the worktree ${plan.worktree}`);
    const half = made.length
      ? `; it got as far as making ${made.join(' and ')}, which now exist, and nothing is on the board; ${removeHint(root, plan.branch, plan.worktree)}`
      : '';
    throw new Error(`could not make the worktree: ${err.message}${half}`);
  }
  excludeWorktrees(common);

  try {
    claim(dataDir, repo, {
      branch: plan.branch, sessionId: session ?? null, title: plan.sessionTitle, issues: plan.issues, paths: plan.paths, clone: common, base: plan.base,
    });
  } catch (err) {
    throw new Error(`the branch ${plan.branch} and the worktree ${plan.worktree} now exist, but the board entry could not be written (${err.message}); `
      + `${removeHint(root, plan.branch, plan.worktree)}, then run this again`);
  }
  labelBuilding(repo, plan.issues, exec, problems);
  return { branch: plan.branch, worktree: plan.worktree, sessionTitle: plan.sessionTitle, underWay: plan.underWay, overCount: plan.overCount, problems };
}

// The command line.

const FLAGS = new Set(['here', 'type', 'issue', 'title', 'issues', 'paths', 'from', 'patch', 'session', 'dry-run', 'json', 'cwd', 'data']);
const SWITCHES = new Set(['here', 'patch', 'dry-run', 'json']);

function parse(argv) {
  const flags = {};
  let current = null;
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const name = arg.slice(2);
      if (!FLAGS.has(name)) throw new Error(`"${arg}" is not an option`);
      flags[name] = [];
      current = SWITCHES.has(name) ? null : name;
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
  const ask = {
    type: flags.type ? value(flags, 'type') : 'feat',
    issue: asNumber(value(flags, 'issue')),
    title: value(flags, 'title'),
    issues,
    paths: flags.paths ?? [],
    exec: run,
  };
  const session = flags.session ? value(flags, 'session') : undefined;
  let done;
  if (flags.here) {
    for (const name of ['from', 'patch', 'dry-run']) if (flags[name]) throw new Error(`--${name} does not go with --here`);
    done = startHere(cwd, dataDir, { ...ask, session });
  } else {
    const plan = planWork(cwd, dataDir, { ...ask, from: flags.from ? value(flags, 'from') : undefined, patch: Boolean(flags.patch) });
    done = flags['dry-run'] ? plan : startWork(plan, { projectDir: cwd, dataDir, session, exec: run });
  }
  if (flags.json) {
    console.log(JSON.stringify(done, null, 2));
    return;
  }
  console.log(`${done.branch} in ${done.worktree}`);
  console.log(`Title: ${done.sessionTitle}`);
  const lines = underWayLines(done.underWay, done.overCount);
  if (lines.length) {
    console.log('Under way:');
    for (const line of lines) console.log(`  ${line}`);
  }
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
