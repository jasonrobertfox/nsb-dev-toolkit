#!/usr/bin/env node
// Sweep up worktrees and branches whose work is finished: on origin's develop
// where the project has one, or on main. Never develop itself or its checkout.
// A dry run unless --apply; it never forces a removal and never loses work.
// --apply sweeps this clone's worktrees and branches and never touches origin;
// --apply --remote deletes only the merged branches on origin and removes nothing here.
// --branch <name> sweeps that one piece and nothing else, as ship.mjs does when a patch is shipped.
// Usage: node cleanup.mjs --cwd <dir> --data <dir> [--keep <folder> …] [--branch <name>] [--apply] [--remote] [--json]

import { existsSync, lstatSync, readdirSync, realpathSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { RELEASE_CHECKOUT } from './develop.mjs';
import { baseRef, finishedRefs } from './lib/base.mjs';
import { isMain } from './lib/main.mjs';
import { givePortBack } from './lib/ports.mjs';
import { projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { run } from './lib/run.mjs';
import { SettingsError } from './lib/settings.mjs';
import { drop, readWork } from './lib/work.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {{ branch: string | null, worktree: string | null, why: string }} Item */
/** @typedef {{ remove: Item[], kept: Item[], remote: string[], problems: string[] }} Plan */
/** @typedef {{ path: string, head: string | null, branch: string | null, locked: boolean, bare: boolean }} Tree */

/**
 * Names of folders that are only ever rebuilt (installed packages, build
 * output, caches). A worktree may hold such a folder when git ignores it whole
 * and still be removed; any other ignored file keeps it, since git would
 * delete it and it is not on main.
 */
const REBUILT = new Set([
  'node_modules', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.svelte-kit', '.turbo', '.vite',
  '.parcel-cache', '.cache', '__pycache__', '.pytest_cache',
]);

/**
 * A piece's own scratch folder at the top of its worktree: superpowers' plan
 * ledger and briefs. Wholly ignored, it goes with the worktree once the piece
 * is finished (#18); anything else ignored still keeps the worktree.
 */
const SCRATCH = '.superpowers/';

const firstLine = (text) => String(text).split('\n')[0];

/**
 * The names a branch on origin must have to be offered for deletion: work
 * branches and release branches. Anything else (`release`, `staging`,
 * `gh-pages`, …) may be a host's deploy branch and is never offered.
 */
const WORK_BRANCH = /^((feat|fix|chore|claude)\/.+|release\/v\d+\.\d+\.\d+)$/;

/** A folder as one comparable string: its real path where it resolves, any slash, any case on Windows. */
function folderKey(path) {
  let full;
  try {
    full = realpathSync.native(path);
  } catch {
    full = resolve(path);
  }
  return process.platform === 'win32' ? full.toLowerCase() : full;
}

/** Whether `inner` is the folder `outer` or inside it. */
function within(inner, outer) {
  const rel = relative(folderKey(outer), folderKey(inner));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** `git worktree list --porcelain` read; the main checkout comes first. */
function worktrees(exec, cwd) {
  const list = [];
  for (const block of exec('git', ['worktree', 'list', '--porcelain'], { cwd }).split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const path = lines.find((l) => l.startsWith('worktree '))?.slice('worktree '.length).trim();
    if (!path) continue;
    const field = (name) => lines.find((l) => l === name || l.startsWith(`${name} `));
    list.push({
      path: resolve(path),
      head: field('HEAD')?.slice('HEAD '.length).trim() ?? null,
      branch: field('branch')?.slice('branch refs/heads/'.length).trim() ?? null,
      locked: Boolean(field('locked')),
      bare: Boolean(field('bare')),
    });
  }
  return list;
}

/** The main checkout, the worktree the command runs in, the main ref, the protected names and the board. */
function lookAround(projectDir, dataDir, exec, settingsRef) {
  const here = resolve(exec('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir }));
  const trees = worktrees(exec, here);
  const main = trees[0];
  const root = main.path;
  const git = (...args) => exec('git', ['-c', 'core.quotepath=off', ...args], { cwd: root });
  const exists = (ref) => {
    try {
      git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return true;
    } catch {
      return false;
    }
  };

  const problems = [];
  let settings = null;
  try {
    // A patch sweep uses the shipped revision even when main has local edits.
    settings = projectSettings(root, exec, settingsRef).settings;
  } catch (err) {
    if (!(err instanceof SettingsError && err.code === 'missing')) problems.push(err.message);
  }
  const names = {
    main: settings?.branches.main ?? 'main',
    develop: settings?.branches.develop ?? null,
    production: settings?.branches.production ?? 'production',
  };
  const repo = settings?.repo ?? null;

  // The board: branch → state. Null when the project is on the toolkit but its board cannot be read.
  let board = new Map();
  if (settings || problems.length) {
    try {
      if (!repo) throw new Error('the settings file cannot be read');
      if (!dataDir) throw new Error('no data folder was given');
      board = new Map(readWork(dataDir, repo).map((e) => [e.branch, e.state]));
    } catch (err) {
      board = null;
      problems.push(`the work board could not be read (${err.message}), so nothing is removed`);
    }
  }

  const protectedBranches = new Set([names.main, names.develop, names.production, main.branch].filter(Boolean));
  const cwd = process.cwd();
  // A develop checkout, such as the live folder, kept whatever it holds.
  const developTree = join(root, '.claude', 'worktrees', 'develop');
  // The release checkout ship.mjs works in, on no branch at develop (develop.mjs): kept the same way.
  const releaseTree = join(root, ...RELEASE_CHECKOUT);
  // The main checkout, the develop and release checkouts, the worktree named by --cwd, and any worktree this process stands in.
  const protectedTree = (path) => [root, here, developTree, releaseTree].some((p) => folderKey(p) === folderKey(path)) || within(cwd, path);
  return { here, trees, root, git, exists, names, repo, board, problems, protectedBranches, protectedTree };
}

/** A ref's branch name: `refs/remotes/origin/develop` → `develop`. */
const shortName = (ref) => ref.replace(/^refs\/(remotes\/origin|heads)\//, '');

/**
 * Where work counts as finished (lib/base.mjs): origin's develop and
 * origin's main, else the local main; and the base, the one ref counts of
 * commits not yet finished are taken against.
 */
function finishingOf({ exists, names }) {
  const finished = finishedRefs(exists, names);
  if (!finished.length) throw new Error(`there is no ${names.main} branch to compare with`);
  return { finished, base: baseRef(exists, names), remote: finished[0].startsWith('refs/remotes/') };
}

function isAncestor(git, ref, into) {
  try {
    git('merge-base', '--is-ancestor', ref, into);
    return true;
  } catch {
    return false;
  }
}

/** The first finished ref all of `ref`'s commits are in, or null. */
const finishedIn = (git, ref, finished) => finished.find((into) => isAncestor(git, ref, into)) ?? null;

/**
 * Whether a path is a link to a folder (a directory symlink or, on Windows, a
 * junction), or a link whose target is gone. The sweep removes these as links
 * before git removes a worktree, since git would delete through them.
 */
function isFolderLink(path) {
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
  } catch {
    return false;
  }
  try {
    return statSync(path).isDirectory();
  } catch {
    return true; // its target is gone
  }
}

const noSlash = (p) => p.replace(/\/$/, '');

/**
 * Why a worktree's folder cannot be removed without losing something, or
 * null when it can: a change not committed, a file git does not track, or a
 * file git ignores that is not in a folder that is only ever rebuilt.
 */
function unsafeFolder(exec, folder) {
  const git = (...args) => exec('git', ['-c', 'core.quotepath=off', ...args], { cwd: folder });
  // Porcelain v2, whose entries never start with a space (the runner trims its output).
  // Each entry is its kind, a fixed number of fields, then the path; a rename's old path follows as its own entry.
  const FIELDS = { 1: 8, 2: 9, u: 10, '?': 1 };
  const changed = [];
  let skipNext = false;
  for (const e of git('status', '--porcelain=v2', '-z').split('\0')) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    const kind = e[0];
    if (!(kind in FIELDS) || e[1] !== ' ') continue;
    if (kind === '2') skipNext = true;
    const path = e.split(' ').slice(FIELDS[kind]).join(' ');
    if (kind === '?' && isFolderLink(join(folder, noSlash(path)))) continue; // removed as a link before git removes the worktree
    changed.push(path);
  }
  if (changed.length) {
    const what = changed.slice(0, 3).join(', ');
    return `its worktree has a change not committed (${changed.length === 1 ? what : `${changed.length} files: ${what}${changed.length > 3 ? ', …' : ''}`})`;
  }
  const ignored = git('ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z')
    .split('\0')
    .filter(Boolean)
    // Exempt only a wholly ignored folder (git shows it as `name/`) whose own name is a rebuilt one, and a folder link.
    .filter((p) => !(p.endsWith('/') && REBUILT.has(noSlash(p).split('/').pop())))
    .filter((p) => p !== SCRATCH)
    .filter((p) => !isFolderLink(join(folder, noSlash(p))));
  if (ignored.length) {
    return `its worktree holds files git ignores that are not on main and would be deleted: ${ignored.slice(0, 3).join(', ')}${ignored.length > 3 ? ', …' : ''}`;
  }
  return null;
}

/**
 * Which worktrees and local branches can go because all their work is on the
 * main branch, which stay and why, and which branches on origin are merged.
 * Fetches from origin first (unless `fetch` is false); changes nothing else.
 * @param {string} projectDir
 * With `branch`, only that branch, its worktree and its branch on origin are looked at.
 * @param {{ keep?: string[], dataDir?: string, fetch?: boolean, branch?: string, settingsRef?: string }} opts
 * @param {Exec} exec
 * @returns {Plan}
 */
export function planCleanup(projectDir, { keep = [], dataDir, fetch = true, branch: only, settingsRef } = {}, exec = run) {
  // Fetched first: the settings are read after it, so a refresh onto origin's develop counts at once.
  let fetchProblem = null;
  try {
    if (fetch) exec('git', ['-c', 'core.quotepath=off', 'fetch', '--prune', 'origin'], { cwd: projectDir });
  } catch (err) {
    fetchProblem = `could not fetch from origin, so this plan uses what this clone last knew: ${firstLine(err.message)}`;
  }
  const look = lookAround(projectDir, dataDir, exec, settingsRef);
  const { trees, git, board, problems, protectedBranches, protectedTree } = look;
  if (fetchProblem) problems.unshift(fetchProblem);
  const { finished, base, remote } = finishingOf(look);

  // Candidates: every linked worktree, then every local branch no worktree has.
  const candidates = [];
  const seen = new Set();
  for (const tree of trees.slice(1)) {
    if (tree.branch) seen.add(tree.branch);
    if (tree.bare || protectedTree(tree.path) || (tree.branch && protectedBranches.has(tree.branch))) continue;
    candidates.push({ branch: tree.branch, tree });
  }
  for (const branch of git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (!seen.has(branch) && !protectedBranches.has(branch)) candidates.push({ branch, tree: null });
  }

  const plan = { remove: [], kept: [], remote: [], problems };
  for (const { branch, tree } of candidates) {
    if (only !== undefined && branch !== only) continue;
    const worktree = tree?.path ?? null;
    const there = worktree !== null && existsSync(worktree);
    const ref = branch ? `refs/heads/${branch}` : tree.head;
    let why = null;
    const into = finishedIn(git, ref, finished);
    if (!into) {
      const n = Number(git('rev-list', '--count', `${base}..${ref}`));
      const last = git('log', '-1', '--format=%cs', `${base}..${ref}`);
      why = `${n} commit${n === 1 ? '' : 's'} not on ${shortName(base)}, last one ${last}`;
    } else if (there && keep.some((k) => within(k, worktree))) {
      why = 'an open session is using it';
    } else if (tree?.locked) {
      why = 'its worktree is locked';
    } else if (board === null) {
      why = 'the work board could not be read';
    } else if (branch && board.has(branch) && board.get(branch) !== 'handed-over') {
      why = `on the board as ${board.get(branch)}`;
    } else if (there) {
      why = unsafeFolder(exec, worktree);
    }
    if (why) plan.kept.push({ branch, worktree, why });
    else {
      const gone = worktree && !there ? '; its worktree folder is already gone' : '';
      plan.remove.push({ branch, worktree, why: `all its commits are on ${shortName(into)}${gone}` });
    }
  }

  if (remote) {
    const keptNames = new Set(plan.kept.map((k) => k.branch));
    const inUse = (name) => board === null || (board.has(name) && board.get(name) !== 'handed-over');
    for (const ref of git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin').split('\n').map((l) => l.trim()).filter(Boolean)) {
      const name = ref.slice('refs/remotes/origin/'.length);
      if (only !== undefined && name !== only) continue;
      if (!WORK_BRANCH.test(name) || protectedBranches.has(name) || keptNames.has(name) || inUse(name)) continue;
      if (trees.some((t) => t.branch === name && protectedTree(t.path))) continue;
      if (finishedIn(git, ref, finished)) plan.remote.push(name);
    }
  }
  return plan;
}

/** Remove a link without ever following it: unlink, or rmdir for a directory link, neither of which can recurse. */
function removeLink(path) {
  try {
    unlinkSync(path);
  } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EISDIR') throw err;
    rmdirSync(path);
  }
}

/** The file calls the link walk makes, gathered so a test can make one fail. Not for other use. */
export const walkFs = { readdirSync, lstatSync };

/**
 * Remove every folder link (junction or directory symlink) anywhere in a
 * worktree, the link only: the walk reads each entry with lstat, never goes
 * through a link and skips `.git`. Git would delete the files a link points
 * at when it removes the worktree. A link git tracks is left: git removes it
 * itself, as a link, and removing it here would leave the worktree dirty.
 * Throws when a folder cannot be read or a link cannot be removed, saying how
 * many links went already; the caller then leaves the worktree where it is.
 * @param {string} folder
 * @param {Exec} exec
 * @returns {number} how many links were removed
 */
function removeFolderLinks(folder, exec) {
  const tracked = new Set(exec('git', ['-c', 'core.quotepath=off', 'ls-files', '-z'], { cwd: folder }).split('\0').filter(Boolean));
  let count = 0;
  const fail = (what, err) => {
    const before = count ? ` (${count} folder link${count === 1 ? ' was' : 's were'} removed already: reinstall its packages to restore them)` : '';
    return new Error(`${what}, so the worktree was not removed${before}: ${firstLine(err.message)}`);
  };
  const stack = [folder];
  while (stack.length) {
    const dir = stack.pop();
    let names;
    try {
      names = walkFs.readdirSync(dir);
    } catch (err) {
      throw fail(`could not read the folder ${dir}`, err);
    }
    for (const name of names) {
      if (dir === folder && name === '.git') continue;
      const path = join(dir, name);
      let stat;
      try {
        stat = walkFs.lstatSync(path);
      } catch (err) {
        throw fail(`could not read ${path}`, err);
      }
      if (stat.isSymbolicLink()) {
        if (!isFolderLink(path) || tracked.has(relative(folder, path).replace(/\\/g, '/'))) continue;
        try {
          removeLink(path);
        } catch (err) {
          throw fail(`could not remove the link ${path}`, err);
        }
        count += 1;
      } else if (stat.isDirectory()) {
        stack.push(path);
      }
    }
  }
  return count;
}

/** The local half of a sweep: each planned worktree and branch, checked again first. */
function sweepHere(projectDir, plan, { keep, dataDir, settingsRef }, exec, removed, failed) {
  const look = lookAround(projectDir, dataDir, exec, settingsRef);
  const { root, git, repo, protectedBranches, protectedTree } = look;
  const { finished, base } = finishingOf(look);

  for (const { branch, worktree } of plan.remove) {
    const what = branch ?? worktree;
    try {
      if (branch && protectedBranches.has(branch)) throw new Error(`${branch} is never removed`);
      if (worktree && protectedTree(worktree)) throw new Error('this worktree is never removed');
      if (worktree && keep.some((k) => within(k, worktree))) throw new Error('an open session is using it');
      // Look again: the plan may be old.
      const tree = worktree ? worktrees(exec, root).find((t) => folderKey(t.path) === folderKey(worktree)) : null;
      const ref = branch ? `refs/heads/${branch}` : tree?.head;
      if (!ref || !finishedIn(git, ref, finished)) throw new Error(`it has commits not on ${shortName(base)} now`);
      const board = lookAround(projectDir, dataDir, exec, settingsRef).board;
      if (board === null) throw new Error('the work board could not be read');
      if (branch && board.has(branch) && board.get(branch) !== 'handed-over') throw new Error(`it is on the board as ${board.get(branch)} now`);

      if (worktree && tree) {
        if (existsSync(worktree)) {
          if (tree.locked) throw new Error('its worktree is locked now');
          const unsafe = unsafeFolder(exec, worktree);
          if (unsafe) throw new Error(unsafe.replace(/^its worktree/, 'its worktree now'));
          const links = removeFolderLinks(worktree, exec);
          try {
            git('worktree', 'remove', worktree);
          } catch (err) {
            const note = links ? `; its ${links} folder link${links === 1 ? ' was' : 's were'} removed first: reinstall its packages (for example npm install) to restore them` : '';
            throw new Error(`${firstLine(err.message)}${note}`);
          }
        } else {
          git('worktree', 'prune');
        }
        removed.push(`worktree ${worktree}`);
        if (dataDir) {
          try {
            givePortBack(dataDir, worktree);
          } catch (err) {
            failed.push({ what: `the dev server port of ${worktree}`, error: firstLine(err.message) });
          }
        }
      }
      if (branch) {
        if (isAncestor(git, ref, 'HEAD')) {
          git('branch', '-d', branch);
        } else {
          // Finished on develop, which the main checkout does not have checked out, so `branch -d`
          // would refuse. Delete the ref only if it still points at the commit checked above.
          const sha = git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
          if (!finishedIn(git, sha, finished)) throw new Error(`it has commits not on ${shortName(base)} now`);
          git('update-ref', '-d', ref, sha);
          try {
            git('config', '--remove-section', `branch.${branch}`);
          } catch {
            // it had no settings of its own
          }
        }
        removed.push(`branch ${branch}`);
        if (repo && dataDir) {
          try {
            drop(dataDir, repo, branch);
          } catch (err) {
            failed.push({ what: `the board entry for ${branch}`, error: firstLine(err.message) });
          }
        }
      }
    } catch (err) {
      failed.push({ what, error: firstLine(err.message) });
    }
  }
  try {
    git('worktree', 'prune');
  } catch (err) {
    failed.push({ what: 'git worktree prune', error: firstLine(err.message) });
  }
}

/**
 * The remote half of a sweep: each planned branch on origin, checked again
 * after a fresh fetch, and deleted only if a fresh plan with the same `keep`
 * still lists it, so a branch kept here for any reason stays on origin too.
 */
function sweepOrigin(projectDir, plan, opts, exec, removed, failed) {
  if (!plan.remote.length) return;
  const look = lookAround(projectDir, opts.dataDir, exec, opts.settingsRef);
  const { git, protectedBranches } = look;
  try {
    git('fetch', '--prune', 'origin');
  } catch (err) {
    for (const name of plan.remote) failed.push({ what: `origin/${name}`, error: `could not fetch from origin first: ${firstLine(err.message)}` });
    return;
  }
  const now = planCleanup(projectDir, { ...opts, fetch: false }, exec);
  const remoteFinished = finishingOf(look).finished.filter((r) => r.startsWith('refs/remotes/'));
  for (const name of plan.remote) {
    const what = `origin/${name}`;
    try {
      if (!WORK_BRANCH.test(name) || protectedBranches.has(name)) throw new Error(`${name} is never removed`);
      const keptHere = now.kept.find((k) => k.branch === name);
      if (keptHere) throw new Error(`it is kept here: ${keptHere.why}`);
      if (!now.remote.includes(name)) throw new Error('it is no longer a merged branch on origin that can go');
      const ref = `refs/remotes/origin/${name}`;
      if (!look.exists(ref)) throw new Error('it is no longer on origin');
      if (!finishedIn(git, ref, remoteFinished)) throw new Error(`it has commits not on ${shortName(baseRef(look.exists, look.names) ?? look.names.main)} now`);
      exec('git', ['push', 'origin', '--delete', name], { cwd: projectDir, ...asToolkitPush('cleanup.mjs') });
      removed.push(what);
    } catch (err) {
      failed.push({ what, error: firstLine(err.message) });
    }
  }
}

/**
 * Carry out one half of a plan. Without `remote`: for each planned entry,
 * after checking again that it is not kept for an open session, its branch is
 * merged and its worktree clean, remove every folder link in the worktree,
 * remove the worktree (never forced), delete the branch (never forced) and
 * take it off the board; origin is never touched. With `remote`: delete only
 * the merged branches on origin, each checked again after a fresh fetch and
 * never one kept here (for `keep` or any other reason), and remove nothing
 * here. One failure does not stop the rest.
 * @param {string} projectDir
 * @param {Plan} plan
 * `branch` is the one piece the plan was made for, if it was.
 * @param {{ remote?: boolean, keep?: string[], dataDir?: string, branch?: string, settingsRef?: string }} opts
 * @param {Exec} exec
 * @returns {{ removed: string[], failed: { what: string, error: string }[] }}
 */
export function cleanup(projectDir, plan, { remote = false, keep = [], dataDir, branch, settingsRef } = {}, exec = run) {
  const removed = [];
  const failed = [];
  const opts = { keep, dataDir, branch, settingsRef };
  if (remote) sweepOrigin(projectDir, plan, opts, exec, removed, failed);
  else sweepHere(projectDir, plan, opts, exec, removed, failed);
  return { removed, failed };
}

// The command line.

const VALUED = ['cwd', 'data', 'branch'];
const SWITCHES = ['apply', 'remote', 'json'];
/** Every option the command line accepts, `keep` included. */
export const OPTIONS = Object.freeze([...VALUED, 'keep', ...SWITCHES]);
const USAGE = 'Usage: cleanup.mjs --cwd <dir> --data <dir> [--keep <folder> …] [--branch <name>] [--apply] [--remote] [--json]';

function parse(argv) {
  const flags = { keep: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i].startsWith('--') ? argv[i].slice(2) : null;
    if (name === 'keep') {
      let j = i + 1;
      while (j < argv.length && !argv[j].startsWith('--')) flags.keep.push(argv[j++]);
      if (j === i + 1) throw new Error(`--keep needs a folder. ${USAGE}`);
      i = j - 1;
    } else if (VALUED.includes(name)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`--${name} needs a value. ${USAGE}`);
      flags[name] = value;
      i += 1;
    } else if (SWITCHES.includes(name)) {
      flags[name] = true;
    } else {
      throw new Error(`"${argv[i]}" is not an option. ${USAGE}`);
    }
  }
  if (!flags.data) throw new Error(`--data is required. ${USAGE}`);
  return flags;
}

const itemLine = (e) => `  ${e.branch ?? '(no branch)'}${e.worktree ? `  (worktree ${e.worktree})` : ''}: ${e.why}`;

function main(argv) {
  const flags = parse(argv);
  const cwd = flags.cwd ?? process.cwd();
  const plan = planCleanup(cwd, { keep: flags.keep, dataDir: flags.data, branch: flags.branch }, run);
  const remote = Boolean(flags.remote);
  const done = flags.apply ? cleanup(cwd, plan, { remote, keep: flags.keep, dataDir: flags.data, branch: flags.branch }, run) : null;
  if (flags.json) {
    console.log(JSON.stringify(done ? { plan, ...done } : plan, null, 2));
    return;
  }

  const out = plan.problems.map((p) => `Note: ${p}`);
  const remoteLines = plan.remote.map((r) => `  ${r}`);
  if (done) {
    out.push(done.removed.length ? `Removed (${done.removed.length}):` : 'Removed nothing.');
    out.push(...done.removed.map((r) => `  ${r}`));
    if (done.failed.length) {
      out.push(`Could not remove (${done.failed.length}):`);
      out.push(...done.failed.map((f) => `  ${f.what}: ${f.error}`));
    }
  } else if (remote) {
    out.push(plan.remote.length ? `Would delete on GitHub (${plan.remote.length}), and nothing here:` : 'No merged branch on GitHub to delete.');
    out.push(...remoteLines);
  } else {
    out.push(plan.remove.length ? `Would remove (${plan.remove.length}):` : 'Nothing to remove: no worktree or branch here has all its work finished.');
    out.push(...plan.remove.map(itemLine));
  }
  if (!remote && plan.kept.length) {
    out.push(`Kept (${plan.kept.length}):`);
    out.push(...plan.kept.map(itemLine));
  }
  if (!remote && plan.remote.length) {
    out.push(`Merged branches on GitHub (${plan.remote.length}), deleted only by a separate --apply --remote:`);
    out.push(...remoteLines);
  }
  if (!done) out.push(`This was a dry run: nothing was changed. Run again with ${remote ? '--apply --remote' : '--apply'} to ${remote ? 'delete them on GitHub' : 'remove what is listed'}.`);
  console.log(out.join('\n'));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
