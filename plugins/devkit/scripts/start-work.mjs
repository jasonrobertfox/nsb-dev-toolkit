#!/usr/bin/env node
// Set up a batch of work in one step: the branch off the project's base, its
// worktree under the main checkout, the approved design (and its mockup)
// committed on the branch and linked from the issue, the entry on the board,
// the issues' status labels, and the brief that starts the work session.
// Usage: node start-work.mjs --type <feat|fix|chore> --issue <n> --title "<t>" [--issues 12,13]
//          [--paths <a> <b> …] [--design <file.md>] [--mockup <file> …] [--from <branch> | --patch]
//          [--force] [--dry-run] [--json] --cwd <dir> --data <dir>
// New work is cut from origin's develop where the project has one, else from
// origin's main; --patch cuts a fix from origin's main, and --from from the
// piece it builds on. A managed project's piece needs --design. Exits 2, having made nothing, when
// the work clashes with other work and --force is not given.

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setStatus } from './labels.mjs';
import { baseName } from './lib/base.mjs';
import { isMain } from './lib/main.mjs';
import { branchName, sessionTitle } from './lib/names.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { board, claim, readWork } from './lib/work.mjs';
import { overlap, touches } from './overlap.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {{ source: string, target: string }} DesignFile a file to copy from `source` to `target`, in the worktree */
/**
 * @typedef {{ branch: string, worktree: string, title: string, sessionTitle: string, brief: string,
 *   issues: number[], paths: string[], clashes: { branch: string, shared: string[] }[],
 *   design: DesignFile | null, mockups: DesignFile[], from: string | null, patch: boolean, base: string }} Plan
 *   `base` is the branch the work is cut from: the piece it builds on, `main` for a patch, else the project's base.
 */

const TYPES = ['feat', 'fix', 'chore'];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = join(PLUGIN, 'templates', 'work-brief.md');
const WORKTREES = '.claude/worktrees/';
const SPECS = 'docs/superpowers/specs';
/** A branch name the brief can print inside a code span and git can take as one argument. */
const BRANCH = /^[A-Za-z0-9._][A-Za-z0-9._/-]*$/;
/** A design or mockup file name the brief can print inside a code span. */
const FILE_NAME = /^[A-Za-z0-9._-]+$/;

/**
 * The approved design and the picked mockup's files, checked, with where each
 * goes on the branch. A managed piece must have a design; throws on the first
 * file that will not do.
 * @returns {{ design: DesignFile | null, mockups: DesignFile[] }}
 */
function designFiles(level, design, mockups) {
  if (design === undefined || design === null || design === '') {
    if (mockups.length) throw new Error('a mockup goes with its design: give --design <file> too');
    if (level === 'managed') throw new Error('a piece in a managed project starts with its approved design: give it with --design <file>');
    return { design: null, mockups: [] };
  }
  if (extname(design).toLowerCase() !== '.md') throw new Error(`the design must be a .md file, not ${basename(design)}`);
  const file = (source) => {
    const name = basename(String(source));
    if (!FILE_NAME.test(name)) throw new Error(`a design or mockup file name must be only letters, digits, dots, hyphens and underscores, not "${name}"`);
    if (!existsSync(source) || !statSync(source).isFile()) throw new Error(`the file ${source} is not there`);
    return { source: resolve(source), target: `${SPECS}/${name}` };
  };
  const all = [file(design), ...mockups.map(file)];
  const seen = new Set();
  for (const { target } of all) {
    if (seen.has(target)) throw new Error(`two files are both named ${basename(target)}, and the design and its mockup go side by side in one folder`);
    seen.add(target);
  }
  return { design: all[0], mockups: all.slice(1) };
}

/** The brief's first sentence about the design. */
function designLine({ design, mockups }) {
  if (!design) return 'Your design is not written yet: write it with Jason by `superpowers:brainstorming`, and commit it under `docs/superpowers/specs/` once he approves it.';
  const beside = mockups.length ? `, with its mockup beside it (${mockups.map((m) => `\`${basename(m.target)}\``).join(', ')})` : '';
  return `Your approved design is \`${design.target}\`, committed on this branch${beside}; read it first, whole.`;
}

/** Copy the design and its mockup into the new worktree and commit them, for the lead issue. */
function commitDesign(plan, exec) {
  const files = [plan.design, ...plan.mockups];
  for (const { source, target } of files) {
    mkdirSync(dirname(join(plan.worktree, target)), { recursive: true });
    copyFileSync(source, join(plan.worktree, target));
  }
  exec('git', ['add', '--', ...files.map((f) => f.target)], { cwd: plan.worktree });
  exec('git', ['commit', '-q', '-m', `The approved design for ${plan.title}.`, '-m', `Reports: #${plan.issues[0]}`], { cwd: plan.worktree });
}

/** Folders compared as this machine compares them. */
const samePath = (a, b) => (process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));

/**
 * Whether `file` is an untracked file in a checkout of the repo whose git
 * folder is `common`: a draft that would trip the release merge if left there.
 */
function isDraftIn(common, file, exec) {
  const cwd = dirname(file);
  let theirs;
  try {
    theirs = exec('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd });
  } catch {
    return false; // not in any repo
  }
  if (!samePath(theirs, common)) return false;
  try {
    exec('git', ['ls-files', '--error-unmatch', '--', basename(file)], { cwd });
    return false; // tracked: never removed
  } catch {
    return true;
  }
}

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
 * Work out a batch: its branch, worktree, session title, brief, its design
 * and mockup files, and the board entries and unfinished branches that share
 * files or folders with `paths`. It makes nothing in the repository; reading
 * the board may tidy it (see `board`). A path with a line break or control
 * character is refused, and so is a managed piece with no design, and a
 * piece built on another that is still building, and a patch that is not a
 * fix or builds on another piece.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {{ type: string, issue: number, title: string, issues?: number[], paths?: string[],
 *   design?: string, mockups?: string[], from?: string, patch?: boolean, exec: Exec }} ask
 *   `design` is the approved design doc and `mockups` the picked mockup's files, wherever they are now.
 *   `from` is the branch of the piece this one builds on, cut from in place of the base; never a clash.
 *   `patch` cuts a fix from origin's main, never develop, so it carries no unreleased work.
 * @returns {Plan}
 */
export function planWork(projectDir, dataDir, { type, issue, title, issues = [], paths = [], design, mockups = [], from, patch = false, exec }) {
  if (!TYPES.includes(type)) throw new Error(`the type must be feat, fix or chore, not "${type}"`);
  if (!Number.isInteger(issue) || issue <= 0) throw new Error(`the issue must be a positive whole number, not "${issue}"`);
  if (typeof title !== 'string' || !title.trim()) throw new Error('the work needs a title');
  // eslint-disable-next-line no-control-regex
  const bad = paths.find((p) => typeof p !== 'string' || p === '' || /[\u0000-\u001f\u007f]/.test(p));
  if (bad !== undefined) throw new Error(`a path must be text, not empty, with no line breaks or control characters, not ${JSON.stringify(bad)}`);

  const { root } = mainCheckout(projectDir, exec);
  // A project not on the toolkit is refused here, before anything else. Its settings are origin's develop's where the
  // main checkout's own name no develop and that copy does (lib/project.mjs), so the base is develop from its refresh on.
  const { repo, level, branches } = projectSettings(root, exec).settings;
  const files = designFiles(level, design, mockups);
  const builtOn = from === undefined || from === null || from === '' ? null : String(from);
  if (builtOn !== null && (!BRANCH.test(builtOn) || [branches.main, branches.develop, branches.production].includes(builtOn))) {
    throw new Error(`--from must name another piece's branch, not "${builtOn}"`);
  }
  if (patch && type !== 'fix') throw new Error('a patch is a fix: give --type fix');
  if (patch && builtOn !== null) throw new Error(`a patch starts from main, so it cannot also build on ${builtOn}`);
  const base = builtOn ?? (patch ? branches.main : baseName(branches));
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
  const under = builtOn === null ? undefined : rows.find((row) => row.branch === builtOn);
  if (under && under.state !== 'handed-over') {
    throw new Error(`${builtOn} is still building: a piece that builds on it waits until it is handed over`);
  }

  const clashes = [];
  if (area.length) {
    const onBoard = new Set();
    for (const row of rows) {
      onBoard.add(row.branch);
      if (row.branch === builtOn) continue;
      const shared = [...new Set(sharedWith([...row.paths.map(normal), ...row.files], area))];
      if (shared.length) clashes.push({ branch: row.branch, shared });
    }
    for (const other of overlap(root, { paths: area })) {
      const name = other.branch.replace(/^origin\//, '');
      if (onBoard.has(name) || name === builtOn) continue;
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
    design: designLine(files),
    base: baseLine(builtOn, Boolean(patch), branches),
  };
  const brief = readFileSync(TEMPLATE, 'utf8').replace(/\{\{(\w+)\}\}/g, (all, key) => fill[key] ?? all);

  return {
    branch, worktree, title: title.trim(), sessionTitle: titled, brief, issues: allIssues, paths: area, clashes, ...files,
    from: builtOn, patch: Boolean(patch), base,
  };
}

/** The brief's sentence on where the branch starts and what it rebases on; '' for work cut from main in a project with no develop. */
function baseLine(builtOn, patch, branches) {
  if (builtOn !== null) {
    return ` Your piece builds on \`${builtOn}\`: your branch starts from it, `
      + `and when you hand over you rebase on \`origin/${builtOn}\`, not \`origin/${baseName(branches)}\`.`;
  }
  if (patch) {
    const never = branches.develop ? `, never on \`origin/${branches.develop}\`, so it carries no unreleased work` : '';
    return ` This is a patch: your branch starts from \`origin/${branches.main}\` and you rebase on it when you hand over${never}.`;
  }
  if (branches.develop) {
    return ` Your branch starts from \`origin/${branches.develop}\`, and when you hand over you rebase on \`origin/${branches.develop}\`.`;
  }
  return '';
}

/**
 * Make a planned batch: fetch the branch it is cut from (`plan.base`: the
 * main branch, or the project's develop or the piece it builds on, either of
 * which origin must have), add the worktree on the new branch there, commit the design and its mockup on it, put it on
 * the board as `building`, push it, link the design from the lead issue, take
 * the design's draft out of its checkout, and set each issue's status label to
 * `building`. A failed fetch, push, link, draft removal or label call is named
 * in `problems` and the rest goes on; a failed worktree or design step stops everything.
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
  const { repo, branches } = projectSettings(root, exec).settings;
  const main = branches.main;
  const problems = [];

  const start = plan.from ?? plan.base ?? main;
  let fetched = null;
  try {
    exec('git', ['fetch', 'origin', start], { cwd: root });
  } catch (err) {
    fetched = err;
  }
  let base;
  if (plan.from) {
    if (!refExists(exec, root, `refs/remotes/origin/${plan.from}`)) {
      throw new Error(`origin has no ${plan.from}: a piece is cut only from a pushed, handed-over branch${fetched ? ` (${fetched.message})` : ''}`);
    }
    if (fetched) problems.push(`could not fetch origin/${plan.from}, so the work starts from the one fetched before: ${fetched.message}`);
    base = `origin/${plan.from}`;
  } else if (start !== main) {
    if (!refExists(exec, root, `refs/remotes/origin/${start}`)) {
      throw new Error(`origin has no ${start} yet: the release manager makes it with develop.mjs and pushes it once the whole check has passed on it${fetched ? ` (${fetched.message})` : ''}`);
    }
    if (fetched) problems.push(`could not fetch origin/${start}, so the work starts from the one fetched before: ${fetched.message}`);
    base = `origin/${start}`;
  } else {
    if (fetched) problems.push(`could not fetch origin/${main}, so the work starts from the local ref: ${fetched.message}`);
    base = refExists(exec, root, `refs/remotes/origin/${main}`) ? `origin/${main}` : main;
  }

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

  if (plan.design) {
    try {
      commitDesign(plan, exec);
    } catch (err) {
      throw new Error(`the branch ${plan.branch} and the worktree ${plan.worktree} now exist, but the design could not be committed on it (${err.message}), `
        + `and nothing is on the board; ${removeHint(root, plan.branch, plan.worktree)}`);
    }
  }

  try {
    claim(dataDir, repo, { branch: plan.branch, sessionId: null, title: plan.sessionTitle, issues: plan.issues, paths: plan.paths, clone: common });
  } catch (err) {
    throw new Error(`the branch ${plan.branch} and the worktree ${plan.worktree} now exist, but the board entry could not be written (${err.message}); `
      + `to finish, run in the worktree: ${claimCommand(dataDir, plan.branch).replace('<your session id>', '<session id>')}; `
      + `or ${removeHint(root, plan.branch, plan.worktree)}`);
  }

  if (plan.design) {
    // Pushed, so the issue's link to the design works; the draft leaves its checkout, so the release merge cannot trip on it.
    try {
      exec('git', ['push', '-u', 'origin', plan.branch], { cwd: plan.worktree });
    } catch (err) {
      problems.push(`could not push ${plan.branch}, so the issue's link to its design works only once the branch is pushed: ${err.message}`);
    }
    const link = `https://github.com/${repo}/blob/${plan.branch}/${plan.design.target}`;
    try {
      exec('gh', ['issue', 'comment', String(plan.issues[0]), '--repo', repo, '--body', `The approved design: ${link}`]);
    } catch (err) {
      problems.push(`could not link the design from #${plan.issues[0]}: ${err.message}`);
    }
    for (const { source } of [plan.design, ...plan.mockups]) {
      try {
        if (isDraftIn(common, source, exec)) unlinkSync(source);
      } catch (err) {
        problems.push(`could not take the draft ${source} out of its checkout: ${err.message}`);
      }
    }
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
      if (current !== 'paths' && current !== 'mockup') current = null;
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
    design: flags.design ? value(flags, 'design') : undefined,
    mockups: flags.mockup ?? [],
    from: flags.from ? value(flags, 'from') : undefined,
    patch: Boolean(flags.patch),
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
