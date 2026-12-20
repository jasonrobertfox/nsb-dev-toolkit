#!/usr/bin/env node
// After a piece's pull request is merged into develop, its after-steps, each
// best effort: the settings read again from origin's develop and the live
// folder fast-forwarded to it, the dev preview restarted there with
// `livePreview.restart` where the merge changed a path under
// `livePreview.when` (only as the settings stand in the live folder before it
// moves: a change to liveFolder or livePreview runs no command, and says so), the
// issues labelled `finished`, the board entry dropped, the branch deleted on
// GitHub. The worktree and the local branch are left for the app's archive
// and /devkit:cleanup.
// - Without --after-merge, the merge itself: the work session merges its own
//   pull request on his "merge it" (the "Merge it" button its hand-over
//   offers, or his words), from its worktree: the branch's open
//   pull request (or the one numbered), into develop, not a draft; the branch
//   exactly what the pull request holds, pushed and with nothing uncommitted;
//   the own-issue check (lib/own-issue.mjs) on what it brings; then `gh pr
//   merge --merge --match-head-commit`, and the after-steps. No local merge,
//   no push of develop, no whole check: that runs at the release.
// - --after-merge, from the main checkout, for a pull request merged outside
//   its session (on GitHub, say): finds every piece on the board whose pull
//   request GitHub shows merged and runs its after-steps once (the side panel
//   and the Architect's start run it).
// A patch is refused: it ships from main (ship.mjs --branch). A project with
// no develop is refused: refresh.mjs --pr makes it.
// Usage: node finish.mjs [<pull request number>] --cwd <worktree> --data <dir>
//        node finish.mjs --after-merge --cwd <main checkout> --data <dir>

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { cleanup, planCleanup } from './cleanup.mjs';
import { uncommittedWork } from './hand-over.mjs';
import { setStatus } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { answeredIssues, checkOwnIssues } from './lib/own-issue.mjs';
import { projectFile, projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { run } from './lib/run.mjs';
import { SETTINGS_FILE, settingsFrom } from './lib/settings.mjs';
import { drop, readWork } from './lib/work.mjs';
import { reportedIssues } from './release-notes.mjs';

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

/**
 * Merge a pull request through GitHub, only while its head is still `sha`:
 * a merge commit whose subject is the pull request's title and whose body
 * names the issues it reports. GitHub marks the pull request merged.
 * @param {string} repo
 * @param {{ number: number, sha: string, title: string, issues: number[] }} pr
 * @param {Exec} [exec]
 */
export function mergeOnGitHub(repo, { number, sha, title, issues }, exec = run) {
  exec('gh', ['pr', 'merge', String(number), '--repo', repo, '--merge', '--match-head-commit', sha,
    '--subject', title, '--body', `Reports: ${issues.map((i) => `#${i}`).join(', ')}`]);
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

/**
 * The board's pieces whose pull request into develop GitHub shows merged
 * since the piece was claimed: merged outside its session, waiting on
 * the after-steps. A patch is left: ship.mjs --branch ships and sweeps it.
 * Throws when GitHub cannot be read.
 * @param {string} repo
 * @param {import('./lib/work.mjs').Entry[]} entries  the board's
 * @param {{ main: string, develop?: string | null }} names  the project's branches
 * @param {Exec} [exec]
 * @returns {{ entry: import('./lib/work.mjs').Entry, pr: { number: number, title: string, url: string, body: string } }[]}
 */
export function mergedPieces(repo, entries, names, exec = run) {
  const waiting = entries.filter((e) => e.base !== names.main);
  if (!waiting.length || !names.develop) return [];
  const prs = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--state', 'merged', '--limit', '100',
    '--json', 'number,title,url,headRefName,baseRefName,body,mergedAt']) || '[]');
  return waiting.flatMap((entry) => {
    const pr = prs.find((x) => x.headRefName === entry.branch && x.baseRefName === names.develop
      && !(entry.since && x.mergedAt && x.mergedAt < entry.since));
    return pr ? [{ entry, pr: { number: pr.number, title: pr.title, url: pr.url, body: pr.body ?? '' } }] : [];
  });
}

/**
 * The after-steps for every piece merged outside its session, run from
 * the main checkout: once each, since each step takes the piece off the
 * board, so a second run does nothing.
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
  if (!names.develop) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it');
  let pieces;
  try {
    pieces = mergedPieces(repo, readWork(dataDir, repo), names, exec);
  } catch (err) {
    return { merged: [], problems: [`could not read the merged pull requests of ${repo}, so nothing was done: ${err.message.split('\n')[0]}`] };
  }
  // Read once, before the first piece moves the live folder: a change any merge made holds the restart for all.
  const before = previewSettings(top, settings.liveFolder);
  const merged = pieces.map(({ entry, pr }) => {
    const own = [];
    let changed = [];
    try {
      changed = JSON.parse(exec('gh', ['pr', 'view', String(pr.number), '--repo', repo, '--json', 'files'])).files.map((f) => f.path);
    } catch (err) {
      own.push(`could not read the files #${pr.number} changed, so the dev preview is not restarted for it: ${err.message.split('\n')[0]}`);
    }
    const issues = [...new Set([...answeredIssues(entry.branch, entry), ...reportedIssues(pr.body)])].sort((a, b) => a - b);
    const steps = afterSteps(top, dataDir, { settings, before, branch: entry.branch, issues, changed, exec, runShell });
    return { branch: entry.branch, pullRequest: { number: pr.number, title: pr.title, url: pr.url }, issues,
      live: steps.live, preview: steps.preview, problems: [...own, ...steps.problems] };
  });
  return { merged, problems: [] };
}

/** What `gh pr view` is asked for. */
const PR_FIELDS = 'number,state,isDraft,baseRefName,headRefName,headRefOid,title,url';

/**
 * Merge the work session's own pull request through GitHub. Throws, with what
 * to do, at a refusal; nothing has moved then.
 * @param {string} projectDir the piece's worktree
 * @param {string} dataDir
 * @param {{ pr?: number, exec?: Exec, runShell?: Runner }} opts  `pr`: the pull request's number; else the open one of
 *   this checkout's branch. `runShell` runs the dev preview's restart.
 * @returns {{ pullRequest: { number: number, title: string, url: string }, finished: number[],
 *   live: { folder: string, moved: boolean, why: string | null } | null,
 *   preview: { command: string, restarted: boolean } | null, problems: string[] }}
 */
export function finish(projectDir, dataDir, { pr, exec = run, runShell = shellRun } = {}) {
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const top = mainTop(projectDir, exec);
  const { settings } = projectSettings(top, exec);
  const { repo, branches: names } = settings;
  if (!names.develop) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it');
  let branch;
  try {
    branch = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  } catch {
    throw new Error('this checkout is on no branch: run finish.mjs from the piece\'s own worktree');
  }
  const entry = readWork(dataDir, repo).find((e) => e.branch === branch) ?? null;
  if (entry?.base === names.main) throw new Error(`${branch} is a patch: its pull request goes into main, and it ships with ship.mjs --branch ${branch} on Jason's yes, which merges it back into develop`);
  if (uncommittedWork(git).length) throw new Error('there are uncommitted changes: commit them and hand over again, or put them back, then run finish.mjs again');

  let view;
  try {
    view = JSON.parse(exec('gh', ['pr', 'view', pr === undefined ? branch : String(pr), '--repo', repo, '--json', PR_FIELDS]));
  } catch (err) {
    throw new Error(`there is no open pull request for ${pr === undefined ? branch : `#${pr}`}: open it with hand-over.mjs (${err.message.split('\n')[0]})`);
  }
  const n = view.number;
  if (view.state === 'MERGED') {
    throw new Error(`pull request #${n} is merged already: its after-steps run with finish.mjs --after-merge from the main checkout, which the side panel runs by itself`);
  }
  if (view.state !== 'OPEN') throw new Error(`pull request #${n} is ${String(view.state).toLowerCase()}, not open: nothing to merge`);
  if (view.isDraft) throw new Error(`pull request #${n} is a draft: mark it ready (gh pr ready ${n}) once Jason has looked, then run finish.mjs again`);
  if (view.baseRefName !== names.develop) {
    throw new Error(`pull request #${n} goes into ${view.baseRefName}, not ${names.develop}: only work for ${names.develop} is merged here`);
  }
  if (view.headRefName !== branch) {
    throw new Error(`pull request #${n} is ${view.headRefName}'s, not this checkout's ${branch}: run finish.mjs from its own worktree`);
  }

  git('fetch', '-q', 'origin');
  const sha = view.headRefOid;
  const at = (ref) => {
    try {
      return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
    } catch {
      return null;
    }
  };
  if (at(`refs/remotes/origin/${branch}`) !== sha) {
    throw new Error(`origin/${branch} is not the pull request's head (${sha.slice(0, 7)}): push the branch, or hand it over again, then run finish.mjs again`);
  }
  if (at('HEAD') !== sha) {
    throw new Error(`this checkout's HEAD is not the pull request's head (${sha.slice(0, 7)}): it holds commits not pushed: `
      + 'push it, or hand it over again, then run finish.mjs again');
  }
  const answers = answeredIssues(branch, entry);
  const commits = checkOwnIssues(git, `origin/${names.develop}..origin/${branch}`, answers, 'nothing was merged');
  const finished = [...new Set([...answers, ...commits.flatMap((c) => reportedIssues(c.body))])].sort((a, b) => a - b);
  const changed = git('diff', '--name-only', `origin/${names.develop}...origin/${branch}`).split(/\r?\n/).filter(Boolean);
  const before = previewSettings(top, settings.liveFolder);

  mergeOnGitHub(repo, { number: n, sha, title: view.title, issues: finished }, exec);

  // Past the merge, nothing stops: each failure is a line in `problems`.
  const { live, preview, problems } = afterSteps(top, dataDir, { settings, before, branch, issues: finished, changed, exec, runShell });
  return { pullRequest: { number: n, title: view.title, url: view.url }, finished, live, preview, problems };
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
  let pr;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--after-merge') flags.afterMerge = true;
    else if (arg === '--cwd' || arg === '--data') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else if (arg.startsWith('--')) throw new Error(`"${arg}" is not an option`);
    else if (/^\d+$/.test(arg) && pr === undefined) pr = Number(arg);
    else throw new Error(`"${arg}" is not a pull request: give the pull request's number, or nothing for this branch's own`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  if (flags.afterMerge) {
    if (pr !== undefined) throw new Error('--after-merge takes no pull request: it finds every piece the app merged');
    const after = afterMerge(flags.cwd ?? process.cwd(), flags.data);
    if (!after.merged.length && !after.problems.length) console.log('No pull request merged since the last run.');
    for (const done of after.merged) {
      console.log(`Pull request #${done.pullRequest.number}, "${done.pullRequest.title}", was merged into develop: ${done.pullRequest.url}`);
      for (const line of afterLines(done)) console.log(`  ${line}`);
      for (const problem of done.problems) console.error(problem);
    }
    for (const problem of after.problems) console.error(problem);
    return;
  }
  const done = finish(flags.cwd ?? process.cwd(), flags.data, { pr });
  const { pullRequest: p } = done;
  console.log(`Pull request #${p.number}, "${p.title}", is merged into develop: ${p.url}`);
  for (const line of afterLines({ ...done, issues: done.finished })) console.log(line);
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
