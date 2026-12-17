#!/usr/bin/env node
// The release manager's side of a hand-over, in one command: in the develop
// checkout, bring develop up to origin's, merge each handed-over piece (one
// built on another after it), run the whole check once, and only on a pass
// push develop, label the pieces' issues `finished` and sweep each piece
// (its worktree, port, local branch, board entry and branch on GitHub). It
// stops for a conflict or a failed check, and run again after the fix, it
// skips what is merged. A patch is refused: it ships from main (ship.mjs).
// With --as <id> (the release role holder's id) its push of develop carries
// DEVKIT_ROLE=<id>, which the push guard's git hook asks for; in a moved
// project (`roles: "split"`) it refuses to run for anyone but that holder, and
// merges in the Integrator's own checkout (see develop.mjs), pushing its HEAD to
// develop; then, where the settings name a live folder, it brings that folder
// to develop, only ever by fast-forward.
// Usage: node finish.mjs <branch> [<branch> …] [--no-sweep] [--as <id>] --cwd <dir> --data <dir>

import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { check } from './check.mjs';
import { cleanup, planCleanup } from './cleanup.mjs';
import { develop } from './develop.mjs';
import { setStatus } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { asRoleHolder, requireReleaseRole } from './lib/release-role.mjs';
import { run } from './lib/run.mjs';
import { drop, readWork } from './lib/work.mjs';
import { reportedIssues } from './release-notes.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

/** The main checkout's top folder, from any folder of the repo. */
export function mainTop(projectDir, exec = run) {
  const common = exec('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: projectDir });
  return dirname(common);
}

/**
 * Sweep one finished piece, here and then on GitHub, as `cleanup.mjs
 * --branch <b> --apply` and then `--apply --remote` do, and take it off
 * the board. One failure does not stop the rest.
 * @returns {{ kept: string | null, problems: string[] }}
 */
export function sweepPiece(projectDir, dataDir, branch, { keep = [], exec = run } = {}) {
  const top = mainTop(projectDir, exec);
  const problems = [];
  let kept = null;
  try {
    const here = planCleanup(top, { keep, dataDir, branch }, exec);
    kept = here.kept.find((k) => k.branch === branch)?.why ?? null;
    const done = cleanup(top, here, { keep, dataDir, branch }, exec);
    problems.push(...done.failed.map((f) => `${f.what}: ${f.error}`));
    const there = planCleanup(top, { keep, dataDir, branch, fetch: false }, exec);
    const gone = cleanup(top, there, { remote: true, keep, dataDir, branch }, exec);
    problems.push(...gone.failed.map((f) => `${f.what}: ${f.error}`));
  } catch (err) {
    problems.push(`could not sweep ${branch}: ${err.message}`);
  }
  try {
    const { repo } = projectSettings(top, exec).settings;
    drop(dataDir, repo, branch);
  } catch (err) {
    problems.push(`could not take ${branch} off the board: ${err.message}`);
  }
  return { kept, problems };
}

/**
 * Bring the live folder to origin's develop, only ever by fast-forward, after
 * develop is pushed. A relative path is the main checkout's. It is left as it
 * is, with the reason, when it is not there, not a checkout of this project,
 * not on develop, holds uncommitted changes, or cannot fast-forward; never an error.
 * @param {string} top the main checkout
 * @param {string} path the settings' liveFolder.path, as written
 * @param {string} developName
 * @param {Exec} exec
 * @returns {{ folder: string, moved: boolean, why: string | null }}
 */
export function fastForwardLive(top, path, developName, exec = run) {
  const folder = isAbsolute(path) ? resolve(path) : resolve(top, path);
  const left = (why) => ({ folder, moved: false, why });
  if (!existsSync(folder)) return left('it is not there');
  const live = (...args) => exec('git', args, { cwd: folder });
  const here = (...args) => exec('git', args, { cwd: top });
  const key = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  let same = false;
  try {
    const common = (git) => git('rev-parse', '--path-format=absolute', '--git-common-dir');
    same = key(common(live)) === key(common(here));
    if (!same) same = live('remote', 'get-url', 'origin') === here('remote', 'get-url', 'origin');
  } catch {
    same = false;
  }
  if (!same) return left('it is not a checkout of this project');
  let branch;
  try {
    branch = live('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    return left(`it is on no branch, not ${developName}`);
  }
  if (branch !== developName) return left(`it is on ${branch}, not ${developName}`);
  if (live('status', '--porcelain')) return left('it has uncommitted changes');
  try {
    live('fetch', '-q', 'origin');
  } catch {
    // what this clone last fetched is used
  }
  try {
    live('merge', '-q', '--ff-only', `origin/${developName}`);
  } catch {
    return left(`it cannot fast-forward to origin/${developName}: it holds commits ${developName} lacks`);
  }
  return { folder, moved: true, why: null };
}

/** `branches` in an order where a piece built on another listed one comes after it. */
function ordered(branches, entries) {
  const out = [];
  const place = (b, seen = new Set()) => {
    if (out.includes(b) || seen.has(b)) return;
    seen.add(b);
    const under = entries.get(b)?.base;
    if (under && branches.includes(under)) place(under, seen);
    out.push(b);
  };
  for (const b of branches) place(b);
  return out;
}

/**
 * Take handed-over pieces into develop. Throws, with what to do, on a
 * refusal, a conflict (the merge left in progress) or a failed check; nothing
 * is pushed then.
 * @param {string} projectDir any folder of the project
 * @param {string} dataDir
 * @param {{ branches: string[], sweep?: boolean, as?: string, exec?: Exec,
 *   runCheck?: (command: string, cwd: string) => { ok: boolean, error?: string } }} opts
 * @returns {{ merged: string[], skipped: string[], pushed: boolean, finished: number[],
 *   swept: { branch: string, kept: string | null }[], live: { folder: string, moved: boolean, why: string | null } | null,
 *   problems: string[] }}
 */
export function finish(projectDir, dataDir, { branches, sweep = true, as, exec = run, runCheck = shellCheck }) {
  if (!branches?.length) throw new Error('name the handed-over branches to finish');
  const top = mainTop(projectDir, exec);
  const { settings } = projectSettings(top, exec);
  const { repo, branches: names, liveFolder } = settings;
  requireReleaseRole(settings, dataDir, as);
  if (!names.develop) throw new Error('this project has no develop branch: a basics project ships its branch with ship.mjs --branch');
  const entries = new Map(readWork(dataDir, repo).map((e) => [e.branch, e]));
  for (const b of branches) {
    const entry = entries.get(b);
    if (!entry || entry.state !== 'handed-over') throw new Error(`${b} is not handed over on the board: only handed-over work is merged`);
    if (entry.base === names.main) throw new Error(`${b} is a patch: it ships from main with ship.mjs --branch ${b}, and is merged back into develop then`);
  }

  const tree = develop(top, { as, dataDir }, exec).worktree;
  const git = (...args) => exec('git', args, { cwd: tree });
  if (existsSync(join(git('rev-parse', '--absolute-git-dir'), 'MERGE_HEAD'))) {
    throw new Error(`a merge is in progress in ${tree}: resolve it and commit, then run finish.mjs again`);
  }
  if (git('status', '--porcelain')) throw new Error(`${tree} has uncommitted changes: commit them or put them back first`);
  git('fetch', '-q', 'origin');
  try {
    git('merge', '-q', '--ff-only', `origin/${names.develop}`);
  } catch (err) {
    throw new Error(`${names.develop} cannot fast-forward to origin/${names.develop}: tell Jason where it stands (${err.message.split('\n')[0]})`);
  }
  const before = git('rev-parse', `origin/${names.develop}`);

  const merged = [];
  const skipped = [];
  for (const b of ordered(branches, entries)) {
    let inHead = false;
    try {
      git('merge-base', '--is-ancestor', `origin/${b}`, 'HEAD');
      inHead = true;
    } catch {
      // not merged yet
    }
    if (inHead) {
      skipped.push(b);
      continue;
    }
    const issues = [...new Set([...(entries.get(b).issues ?? []), ...reportedIssues(git('log', '--format=%B', `HEAD..origin/${b}`))])].sort((x, y) => x - y);
    const message = `The work on ${b} is merged into ${names.develop}.${issues.length ? `\n\nReports: ${issues.map((n) => `#${n}`).join(', ')}` : ''}`;
    try {
      git('merge', '-q', '--no-ff', '-m', message, `origin/${b}`);
    } catch (err) {
      const files = git('diff', '--name-only', '--diff-filter=U');
      const where = files ? ` in ${files.split(/\r?\n/).join(', ')}` : '';
      throw new Error(`merging ${b} stopped on a conflict${where}, left in progress in ${tree}: resolve it, commit, `
        + `then run finish.mjs again with the same branches${files ? '' : ` (${err.message.split('\n')[0]})`}`);
    }
    merged.push(b);
  }

  const result = check(tree, { dataDir, runCommand: runCheck });
  if (!result.ok) {
    throw new Error(`the whole check failed on ${names.develop}${result.note ? ` (${result.note})` : ''}: nothing was pushed. `
      + `Fix it in ${tree}, commit, and run finish.mjs again; the fix earns the next run`);
  }
  exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${names.develop}`], { cwd: tree, ...asRoleHolder(as) });
  const live = liveFolder ? fastForwardLive(top, liveFolder.path, names.develop, exec) : null;

  const problems = [];
  const finished = reportedIssues(git('log', '--format=%B', `${before}..HEAD`));
  for (const b of branches) for (const n of entries.get(b).issues ?? []) if (!finished.includes(n)) finished.push(n);
  finished.sort((x, y) => x - y);
  for (const n of finished) {
    try {
      setStatus(repo, n, 'finished', exec);
    } catch (err) {
      problems.push(`could not label #${n} finished: ${err.message}`);
    }
  }
  const swept = [];
  if (sweep) {
    for (const b of branches) {
      const { kept, problems: more } = sweepPiece(top, dataDir, b, { exec });
      swept.push({ branch: b, kept });
      problems.push(...more);
    }
  }
  return { merged, skipped, pushed: true, finished, swept, live, problems };
}

/** Run the check command in `cwd` through the shell, its output shown. */
function shellCheck(command, cwd) {
  const child = spawnSync(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true });
  if (child.error) return { ok: false, error: `The check could not start: ${child.error.message}` };
  if (child.status === null) return { ok: false, error: 'The check was stopped before it finished: no receipt kept.' };
  return { ok: child.status === 0 };
}

function main(argv) {
  const branches = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-sweep') flags.noSweep = true;
    else if (arg === '--cwd' || arg === '--data' || arg === '--as') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else if (arg.startsWith('--')) throw new Error(`"${arg}" is not an option`);
    else branches.push(arg);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  const done = finish(flags.cwd ?? process.cwd(), flags.data, { branches, sweep: !flags.noSweep, as: flags.as });
  if (done.merged.length) console.log(`Merged into develop: ${done.merged.join(', ')}.`);
  if (done.skipped.length) console.log(`Already on develop: ${done.skipped.join(', ')}.`);
  console.log(`The whole check passed and develop is pushed. Finished: ${done.finished.map((n) => `#${n}`).join(', ') || 'no issue named'}.`);
  if (done.live?.moved) console.log(`The live folder ${done.live.folder} is fast-forwarded to develop.`);
  else if (done.live) console.log(`The live folder ${done.live.folder} is left as it is: ${done.live.why}.`);
  for (const s of done.swept) console.log(s.kept ? `${s.branch}: its worktree is kept (${s.kept})` : `${s.branch}: swept here and on GitHub.`);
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
