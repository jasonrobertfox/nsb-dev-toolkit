#!/usr/bin/env node
// After a piece's pull request is merged into develop, its after-steps, each
// best effort: the settings read again from origin's develop and the live
// folder fast-forwarded to it, the dev preview restarted there with
// `livePreview.restart` where the merge changed a path under
// `livePreview.when` (only as the settings stand in the live folder before it
// moves: a change to liveFolder or livePreview runs no command, and says so), the
// issues labelled `finished` (not one the pull request is only `Part of: #n`), the board entry dropped, the branch deleted on
// GitHub. The worktree and the local branch are left for the app's archive.
// Run with --after-merge from the main checkout, for every pull request merged
//   by its session, with the app's Merge button or on GitHub: it finds every piece on the board
//   whose pull request GitHub shows merged and runs its after-steps once (the
//   side panel runs it).
// A patch is refused: it ships from main (ship.mjs --branch). A project with
// no develop is refused.
// Usage: node finish.mjs --after-merge --cwd <main checkout> --data <dir>

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { cleanup, planCleanup } from './cleanup.mjs';
import { setStatus } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { answeredIssues } from './lib/own-issue.mjs';
import { projectFile, projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { roleFile } from './lib/role.mjs';
import { run } from './lib/run.mjs';
import { SETTINGS_FILE, settingsFrom } from './lib/settings.mjs';
import { drop, readWork } from './lib/work.mjs';
import { partIssues, reportedIssues } from './release-notes.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {(command: string, cwd: string) => { ok: boolean, error?: string }} Runner */

/** Run a command in `cwd` through the shell, its output shown. */
function shellRun(command, cwd) {
  const child = spawnSync(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true });
  if (child.error) return { ok: false, error: `it could not start: ${child.error.message}` };
  return child.status === 0 ? { ok: true } : { ok: false, error: `exit ${child.status}` };
}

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
export function sweepPiece(projectDir, dataDir, branch, { keep = [], exec = run, settingsRef } = {}) {
  const top = mainTop(projectDir, exec);
  const opts = { keep, dataDir, branch, settingsRef };
  const problems = [];
  let kept = null;
  try {
    const here = planCleanup(top, opts, exec);
    kept = here.kept.find((k) => k.branch === branch)?.why ?? null;
    const done = cleanup(top, here, opts, exec);
    problems.push(...done.failed.map((f) => `${f.what}: ${f.error}`));
    const there = planCleanup(top, { ...opts, fetch: false }, exec);
    const gone = cleanup(top, there, { ...opts, remote: true }, exec);
    problems.push(...gone.failed.map((f) => `${f.what}: ${f.error}`));
  } catch (err) {
    problems.push(`could not sweep ${branch}: ${err.message}`);
  }
  try {
    const { repo } = projectSettings(top, exec, settingsRef).settings;
    drop(dataDir, repo, branch);
  } catch (err) {
    problems.push(`could not take ${branch} off the board: ${err.message}`);
  }
  return { kept, problems };
}

/**
 * Bring the live folder to origin's develop, only ever by fast-forward, after
 * develop has moved. A relative path is the main checkout's. It is left as it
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

/** @typedef {{ liveFolder: object | null, livePreview: { restart: string, when: string[] } | null }} LiveSettings */

/**
 * The settings' liveFolder and livePreview in a folder (`ref` null) or at a
 * ref (both null when there is no settings file), or null when they cannot be read.
 * @param {string} dir
 * @param {string | null} ref
 * @param {Exec} [exec]
 * @returns {LiveSettings | null}
 */
function liveSettings(dir, ref, exec = run) {
  try {
    const text = projectFile(dir, ref, SETTINGS_FILE, exec);
    if (text === null) return { liveFolder: null, livePreview: null };
    const { liveFolder = null, livePreview = null } = settingsFrom(text);
    return { liveFolder, livePreview };
  } catch {
    return null;
  }
}

/**
 * The settings the dev preview last ran with: those in the live folder,
 * read before it moves. It moves only with these after-steps, so a change
 * merged by any pull request, on the board or not, differs from them until
 * a run has held the restart for it and said so. Null with no live folder.
 * @param {string} top
 * @param {{ path: string } | null | undefined} liveFolder
 * @returns {LiveSettings | null}
 */
function previewSettings(top, liveFolder) {
  if (!liveFolder) return null;
  return liveSettings(isAbsolute(liveFolder.path) ? resolve(liveFolder.path) : resolve(top, liveFolder.path), null);
}

/** Whether two readings of liveFolder and livePreview are the same, both read. */
const sameLive = (a, b) => Boolean(a && b)
  && JSON.stringify([a.liveFolder, a.livePreview]) === JSON.stringify([b.liveFolder, b.livePreview]);

/**
 * The steps after a pull request is merged into develop, each best effort,
 * a failure a line in `problems`: the settings read again from origin's
 * develop, the live folder fast-forwarded to it, the dev preview restarted
 * where `changed` holds a path under `livePreview.when`, the issues labelled
 * `finished`, the board entry dropped, the branch deleted on GitHub (gone
 * already when GitHub deleted it itself).
 * The restart runs only as the settings stand in the live folder before it
 * moves (`before`): when liveFolder or livePreview on develop differ from
 * them, or either cannot be read, no command runs at all, so a pull request
 * cannot have its own command run on the owner's computer the moment it merges.
 * @param {string} top the main checkout
 * @param {string} dataDir
 * @param {{ settings: import('./lib/settings.mjs').Settings, before: LiveSettings | null, branch: string, issues: number[],
 *   changed: string[], exec: Exec, runShell: Runner }} piece
 * @returns {{ live: { folder: string, moved: boolean, why: string | null } | null,
 *   preview: { command: string, restarted: boolean, held?: boolean } | null, problems: string[] }}
 */
function afterSteps(top, dataDir, { settings, before, branch, issues, changed, exec, runShell }) {
  const { repo, branches: names } = settings;
  const git = (...args) => exec('git', args, { cwd: top });
  const problems = [];
  let after = null;
  try {
    git('fetch', '-q', 'origin');
    after = liveSettings(top, `refs/remotes/origin/${names.develop}`, exec);
    if (!after) throw new Error(`the settings on origin/${names.develop} cannot be read`);
  } catch (err) {
    problems.push(`could not read the settings on origin/${names.develop} again, so the ones from before the merge are used: ${err.message.split('\n')[0]}`);
  }
  const now = after ?? before ?? { liveFolder: settings.liveFolder ?? null, livePreview: settings.livePreview ?? null };
  const live = now.liveFolder ? fastForwardLive(top, now.liveFolder.path, names.develop, exec) : null;
  let preview = null;
  const named = before?.livePreview ?? now.livePreview;
  if (live?.moved && named && !sameLive(before, after)) {
    preview = { command: named.restart, restarted: false, held: true };
  } else if (live?.moved && named && changed.some((file) => named.when.some((start) => file.startsWith(start)))) {
    const done = runShell(named.restart, live.folder);
    preview = { command: named.restart, restarted: done.ok };
    if (!done.ok) problems.push(`the dev preview did not restart with ${named.restart}${done.error ? ` (${done.error})` : ''}: restart it by hand in ${live.folder}`);
  }
  for (const i of issues) {
    try {
      setStatus(repo, i, 'finished', exec);
    } catch (err) {
      problems.push(`could not label #${i} finished: ${err.message.split('\n')[0]}`);
    }
  }
  try {
    drop(dataDir, repo, branch);
  } catch (err) {
    problems.push(`could not take ${branch} off the board: ${err.message}`);
  }
  try {
    if (git('ls-remote', '--heads', 'origin', `refs/heads/${branch}`)) exec('git', ['push', '-q', 'origin', '--delete', branch], { cwd: top, ...asToolkitPush('finish.mjs') });
  } catch (err) {
    problems.push(`could not delete ${branch} on GitHub: ${err.message.split('\n')[0]}`);
  }
  return { live, preview, problems };
}

/** Where the after-merge keeps, per repo, the latest merge it has seen. */
export function markFile(dataDir, repo) {
  return join(dataDir, 'after-merge', basename(roleFile(dataDir, repo)));
}

function readMark(dataDir, repo) {
  try {
    return JSON.parse(readFileSync(markFile(dataDir, repo), 'utf8')).since ?? null;
  } catch {
    return null;
  }
}

function writeMark(dataDir, repo, since) {
  const file = markFile(dataDir, repo);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ since })}\n`);
}

/**
 * The pull requests merged into develop that wait on their after-steps: each
 * board piece's, and any other merged since the mark (the latest merge an
 * earlier run saw). With no mark yet, only the board's: the first run marks
 * where it starts and replays no older merge. A patch is left: ship.mjs
 * --branch ships and sweeps it. Throws when GitHub cannot be read.
 * @param {string} repo
 * @param {import('./lib/work.mjs').Entry[]} entries  the board's
 * @param {{ main: string, develop?: string | null }} names  the project's branches
 * @param {string | null} since  the mark
 * @param {Exec} [exec]
 * @returns {{ pieces: { entry: import('./lib/work.mjs').Entry | null, branch: string, pr: { number: number, title: string, url: string, body: string } }[], latest: string | null }}
 */
export function mergedPieces(repo, entries, names, since, exec = run) {
  if (!names.develop) return { pieces: [], latest: since };
  const prs = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--state', 'merged', '--base', names.develop, '--limit', '100',
    '--json', 'number,title,url,headRefName,baseRefName,body,mergedAt']) || '[]').filter((x) => x.baseRefName === names.develop);
  const short = (pr) => ({ number: pr.number, title: pr.title, url: pr.url, body: pr.body ?? '' });
  const onBoard = entries.filter((e) => e.base !== names.main);
  const pieces = onBoard.flatMap((entry) => {
    const pr = prs.find((x) => x.headRefName === entry.branch && !(entry.since && x.mergedAt && x.mergedAt < entry.since));
    return pr ? [{ entry, branch: entry.branch, pr: short(pr) }] : [];
  });
  const boardBranches = new Set(entries.map((e) => e.branch));
  if (since) {
    for (const pr of prs) {
      if (!boardBranches.has(pr.headRefName) && pr.mergedAt && pr.mergedAt > since) pieces.push({ entry: null, branch: pr.headRefName, pr: short(pr) });
    }
  }
  const seen = prs.map((x) => x.mergedAt).filter(Boolean).sort();
  const latest = [since, seen.at(-1)].filter(Boolean).sort().at(-1) ?? new Date().toISOString();
  return { pieces, latest };
}

/**
 * The pull requests merged into develop waiting on their after-steps, for a
 * reader such as standing.mjs. It moves no mark, except to start one where
 * there is none, so the after-steps pick up every merge from here on.
 * @param {string} dataDir
 * @param {string} repo
 * @param {import('./lib/work.mjs').Entry[]} entries
 * @param {{ main: string, develop?: string | null }} names
 * @param {Exec} [exec]
 */
export function waitingMerges(dataDir, repo, entries, names, exec = run) {
  const since = readMark(dataDir, repo);
  const found = mergedPieces(repo, entries, names, since, exec);
  if (!since && names.develop) writeMark(dataDir, repo, found.latest);
  return found.pieces;
}

/**
 * The after-steps for every pull request merged into develop, run from the
 * main checkout: once each, since each takes its piece off the board and
 * moves the mark, so a second run does nothing.
 * @param {string} projectDir  any folder of the project; its main checkout is used
 * @param {string} dataDir
 * @param {{ exec?: Exec, runShell?: Runner }} [opts]
 * @returns {{ merged: { branch: string, pullRequest: { number: number, title: string, url: string }, issues: number[],
 *   live: { folder: string, moved: boolean, why: string | null } | null, preview: { command: string, restarted: boolean } | null,
 *   problems: string[] }[], problems: string[] }}
 */
export function afterMerge(projectDir, dataDir, { exec = run, runShell = shellRun } = {}) {
  const top = mainTop(projectDir, exec);
  const { settings } = projectSettings(top, exec);
  const { repo, branches: names } = settings;
  if (!names.develop) throw new Error('this project has no develop branch');
  let pieces;
  try {
    const found = mergedPieces(repo, readWork(dataDir, repo), names, readMark(dataDir, repo), exec);
    pieces = found.pieces;
    writeMark(dataDir, repo, found.latest);
  } catch (err) {
    return { merged: [], problems: [`could not read the merged pull requests of ${repo}, so nothing was done: ${err.message.split('\n')[0]}`] };
  }
  // Read once, before the first piece moves the live folder: a change any merge made holds the restart for all.
  const before = previewSettings(top, settings.liveFolder);
  const merged = pieces.map(({ entry, branch, pr }) => {
    const own = [];
    let changed = [];
    try {
      changed = JSON.parse(exec('gh', ['pr', 'view', String(pr.number), '--repo', repo, '--json', 'files'])).files.map((f) => f.path);
    } catch (err) {
      own.push(`could not read the files #${pr.number} changed, so the dev preview is not restarted for it: ${err.message.split('\n')[0]}`);
    }
    const part = partIssues(pr.body);
    const issues = [...new Set([...answeredIssues(branch, entry), ...reportedIssues(pr.body)])].filter((n) => !part.includes(n)).sort((a, b) => a - b);
    const steps = afterSteps(top, dataDir, { settings, before, branch, issues, changed, exec, runShell });
    return { branch, pullRequest: { number: pr.number, title: pr.title, url: pr.url }, issues,
      live: steps.live, preview: steps.preview, problems: [...own, ...steps.problems] };
  });
  return { merged, problems: [] };
}

/** What finish.mjs says when a merge's change to the settings holds the restart. */
const HELD = 'The dev preview is not restarted: liveFolder or livePreview in .claude/dev-toolkit.json changed since the live folder '
  + 'last moved, or could not be read, so nothing it names is run. Check the setting, then restart the preview by hand.';

/** The lines that say what the after-steps did for one pull request. */
export function afterLines(done) {
  const lines = [`Merged: ${done.issues.map((i) => `#${i}`).join(', ') || 'no issue named'}, labelled finished and off the board.`];
  if (done.live?.moved) lines.push(`The live folder ${done.live.folder} is fast-forwarded to develop.`);
  else if (done.live) lines.push(`The live folder ${done.live.folder} is left as it is: ${done.live.why}.`);
  if (done.preview?.restarted) lines.push(`The dev preview is restarted with ${done.preview.command}.`);
  if (done.preview?.held) lines.push(HELD);
  return lines;
}

function main(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--after-merge') flags.afterMerge = true;
    else if (arg === '--cwd' || arg === '--data') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option: finish.mjs runs only --after-merge`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  if (!flags.afterMerge) throw new Error('finish.mjs runs only --after-merge: a pull request is merged by its session (gh pr merge) or the app\'s Merge button');
  const after = afterMerge(flags.cwd ?? process.cwd(), flags.data);
  if (!after.merged.length && !after.problems.length) console.log('No pull request merged since the last run.');
  for (const done of after.merged) {
    console.log(`Pull request #${done.pullRequest.number}, "${done.pullRequest.title}", was merged into develop: ${done.pullRequest.url}`);
    for (const line of afterLines(done)) console.log(`  ${line}`);
    for (const problem of done.problems) console.error(problem);
  }
  for (const problem of after.problems) console.error(problem);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
