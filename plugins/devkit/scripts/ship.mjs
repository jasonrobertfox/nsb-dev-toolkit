#!/usr/bin/env node
// The ship, after Jason's yes, in one command. Two ways:
// - a release (no --branch): develop, brought up to origin's in the release
//   checkout (develop.mjs), goes into main;
// - a patch (--branch): the handed-over fix/ branch goes into main, its
//   draft pull request is closed saying the version, and main is merged back
//   into develop and pushed.
// A project with no develop is refused: make one on origin from main.
// First the project's full check (`commands.check`), on exactly the code that
// ships; a failure stops it before anything is pushed. `--no-check` skips it:
// a judgment for an internal tool when the change is small and its own tests
// passed, never for what people outside NSB use. Then: the version commit, main pushed, the project's ship command
// (`commands.patch` for a patch where named), `commands.live` where named,
// the tag, the GitHub release with its notes, the shipped issues marked
// `finished` closed (the others stay open and are listed), and the release's
// milestone closed.
// Shipping the toolkit itself, it says when the toolkit's main checkout,
// which every session loads, is not at the shipped commit.
// Its pushes and the project's ship or patch command carry DEVKIT_PUSH
// (lib/protected-push.mjs), which the old push guard's git hook, still in
// clones not yet cleaned, asks for;
// commands.live does not. Any session runs it, on Jason's yes.
// The version is the one Jason names (--version), else the next minor for a
// release and the next patch for a patch.
// Usage: node ship.mjs [--branch <b>] [--kind release|patch] [--version <vX.Y.Z>] [--no-check] [--dry-run] --cwd <dir> --data <dir>

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { develop } from './develop.mjs';
import { mainTop, sweepPiece } from './finish.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { run } from './lib/run.mjs';
import { readSettings, SETTINGS_FILE, settingsFrom } from './lib/settings.mjs';
import { nextVersion } from './next-version.mjs';
import { notes, shipped } from './release-notes.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {(command: string, cwd: string, opts?: { env?: NodeJS.ProcessEnv }) => { ok: boolean, error?: string }} Runner */

/** Run a command in `cwd` through the shell, its output shown; `env`, when given, is its whole environment. */
function shellRun(command, cwd, { env } = {}) {
  const child = spawnSync(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true, ...(env ? { env } : {}) });
  if (child.error) return { ok: false, error: `${command} could not start: ${child.error.message}` };
  return { ok: child.status === 0 };
}

/** A file only the toolkit's own commits carry. */
const TOOLKIT_MARK = 'plugins/devkit/.claude-plugin/plugin.json';

/** Whether `ref` is a toolkit commit. */
function isToolkit(top, ref, exec) {
  try {
    exec('git', ['cat-file', '-e', `${ref}:${TOOLKIT_MARK}`], { cwd: top });
    return true;
  } catch {
    return false;
  }
}

/** A version file's text with its first "version" set to `bare`, or null when it has none. */
function withVersion(text, bare) {
  const re = /("version"\s*:\s*")[^"]*(")/;
  return re.test(text) ? text.replace(re, `$1${bare}$2`) : null;
}

/**
 * The issues a ship names, sorted by what it does with each: `close` or
 * `open`. A release closes only an issue labelled `finished`; a patch, which
 * ships whole and never merges into develop to be marked, closes each it names.
 * One closed already is in neither; one GitHub cannot show is left as it is, a line in `problems`.
 * @param {string} repo
 * @param {number[]} issues
 * @param {'release' | 'patch'} way
 * @param {Exec} exec
 */
function closing(repo, issues, way, exec) {
  const sorted = { close: [], open: [], problems: [] };
  for (const n of issues) {
    try {
      const { title, state, labels } = JSON.parse(exec('gh', ['issue', 'view', String(n), '--repo', repo, '--json', 'title,state,labels']));
      if (state === 'CLOSED') continue;
      const finished = labels.some((l) => l.name === 'finished');
      sorted[finished || way === 'patch' ? 'close' : 'open'].push({ n, title, finished });
    } catch (err) {
      sorted.problems.push(`could not read #${n}, so it is left as it is: ${err.message.split('\n')[0]}`);
    }
  }
  return sorted;
}

/** Compare two versions by their numbers: negative, zero or positive. */
function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/**
 * Set the version in `tree`'s package.json (where it has a version) and in
 * the plugins/<name>/.claude-plugin/plugin.json files (and their
 * .codex-plugin/plugin.json beside them, Codex's manifest) that carry the
 * project's version, the highest among them: a plugin that keeps a lower
 * version of its own is left alone. Commit them in one sentence that reports
 * the issues the version ships, as every commit does. Nothing to set, nothing committed.
 */
function versionCommit(tree, version, exec) {
  const bare = version.replace(/^v/, '');
  const files = ['package.json'];
  const plugins = join(tree, 'plugins');
  if (existsSync(plugins)) {
    for (const name of readdirSync(plugins)) files.push(`plugins/${name}/.claude-plugin/plugin.json`, `plugins/${name}/.codex-plugin/plugin.json`);
  }
  const versionOf = (file) => {
    const at = join(tree, file);
    return existsSync(at) ? /"version"\s*:\s*"([^"]*)"/.exec(readFileSync(at, 'utf8'))?.[1] ?? null : null;
  };
  const pluginVersions = files.slice(1).map(versionOf).filter((v) => v !== null);
  const highest = pluginVersions.sort(compareVersions).pop() ?? null;
  const changed = [];
  for (const file of files) {
    const at = join(tree, file);
    if (!existsSync(at)) continue;
    if (file !== 'package.json' && compareVersions(versionOf(file) ?? '0', highest ?? '0') !== 0) continue;
    const text = readFileSync(at, 'utf8');
    const next = withVersion(text, bare);
    if (next !== null && next !== text) {
      writeFileSync(at, next);
      changed.push(file);
    }
  }
  if (!changed.length) return false;
  const issues = shipped(tree, {}, exec).issues;
  exec('git', ['add', '--', ...changed], { cwd: tree });
  exec('git', ['commit', '-q', '-m', `The version is ${bare}.${issues.length ? `\n\nReports: ${issues.map((n) => `#${n}`).join(', ')}` : ''}`], { cwd: tree });
  return true;
}

/**
 * Ship. The whole check must pass before either branch moves on origin.
 * A live check failure leaves the push in place without announcing a ship.
 * @param {string} projectDir any folder of the project
 * @param {string} dataDir
 * @param {{ branch?: string, kind?: 'release' | 'patch', version?: string, dryRun?: boolean, noCheck?: boolean, exec?: Exec, runCheck?: Runner, runShell?: Runner,
 * }} opts  version: the one Jason names
 * @returns {{ version: string, shipped: number[], closed: number[], open: number[], steps: string[], problems: string[] }}
 */
export function ship(projectDir, dataDir, { branch, kind, version: named, dryRun = false, noCheck = false, exec = run, runCheck = shellRun, runShell = shellRun } = {}) {
  const toolkitPush = asToolkitPush('ship.mjs');
  const top = mainTop(projectDir, exec);
  const { repo, branches: names } = projectSettings(top, exec, 'HEAD').settings;
  const git = (...args) => exec('git', args, { cwd: top });
  if (!names.develop) throw new Error('this project has no develop branch: make one on origin from main');
  const way = branch ? 'patch' : 'release';
  if (branch && [names.main, names.develop, names.production].includes(branch)) throw new Error(`--branch names a piece's branch, not ${branch}`);
  const versionKind = kind ?? way;

  git('fetch', '-q', '--tags', 'origin');
  // From origin's tags: a tag made here whose push failed is this ship's own, so a second run takes the same version.
  const originTags = git('ls-remote', '--tags', '--refs', 'origin').split(/\r?\n/).map((line) => line.split('refs/tags/')[1]).filter(Boolean);
  const version = named === undefined ? nextVersion(originTags, versionKind) : named.startsWith('v') ? named : `v${named}`;
  if (named !== undefined) {
    if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`${named} is not a version: name it as vX.Y.Z`);
    if (originTags.includes(version)) throw new Error(`${version} is already tagged on origin: name another version`);
  }
  const plan = ({ commands, branches }) => {
    const shipCommand = (way === 'patch' && commands.patch) || commands.ship;
    const deployBranch = (shipCommand && branches.production) || names.main;
    const steps = [
      way === 'release' ? `bring develop up to origin/${names.develop}` : `take origin/${branch} onto origin/${names.main}`,
      !commands.check ? 'no check: the project names none' : noCheck ? `skip the full check, ${commands.check} (--no-check)` : `run the full check, ${commands.check}, and stop on a failure`,
      `the version commit for ${version}, then ${names.main} pushed`,
      shipCommand ? `run ${shipCommand}` : 'no ship command: pushing main is the ship',
      ...(commands.live ? [`confirm the pushed commit on ${deployBranch} is live with ${commands.live}`] : []),
      ...(way === 'patch' ? [`its pull request closed, saying ${version}; ${names.main} merged back into ${names.develop} and pushed; ${branch} swept`] : []),
      `tag ${version} and push the tag`,
      `publish the GitHub release ${version} with its notes`,
      way === 'release' ? 'close the issues the shipped commits name that are labelled finished' : 'close the issues the patch names',
      `close the milestone ${version}`,
    ];
    return { shipCommand, liveCommand: commands.live, deployBranch, steps };
  };
  if (dryRun) {
    const source = settingsFrom(git('show', `origin/${branch || names.develop}:${SETTINGS_FILE}`));
    const { issues } = shipped(top, { to: `origin/${branch || names.develop}` }, exec);
    const { close, open, problems } = closing(repo, issues, way, exec);
    const list = (found) => found.map(({ n, title }) => `#${n} ${title}`);
    return { version, shipped: [], closed: close.map(({ n }) => n), open: open.map(({ n }) => n), steps: plan(source).steps, problems,
      closing: { close: list(close), open: list(open) } };
  }

  if (git('symbolic-ref', '--quiet', '--short', 'HEAD') !== names.main) {
    throw new Error(`the main checkout ${top} is not on ${names.main}: switch it back first`);
  }
  const problems = [];
  let tree;
  if (way === 'patch') {
    const remote = `origin/${branch}`;
    try {
      git('rev-parse', '--verify', '--quiet', `${remote}^{commit}`);
    } catch {
      throw new Error(`origin has no ${branch}: the piece pushes it when it hands over`);
    }
    tree = join(top, '.claude', 'worktrees', `patch-${randomUUID()}`);
    git('worktree', 'add', '-q', '--detach', tree, remote);
  } else {
    tree = develop(top, exec, names.develop).worktree;
  }

  // Keep the checked worktree until the deploy finishes. A dirty main checkout
  // cannot even be fast-forwarded safely when local edits overlap the version.
  const at = (...args) => exec('git', args, { cwd: tree });
  let sha;
  let steps;
  try {
    if (way === 'release') {
      if (at('status', '--porcelain')) throw new Error(`${tree} has uncommitted changes: commit them or put them back first`);
      at('fetch', '-q', 'origin');
      at('merge', '-q', '--ff-only', `origin/${names.develop}`);
    }
    try {
      at('merge-base', '--is-ancestor', `origin/${names.main}`, 'HEAD');
    } catch {
      if (branch) throw new Error(`${branch} is not on origin/${names.main}: a patch rebases on origin/${names.main} when it hands over`);
      throw new Error(`${names.main} cannot fast-forward to ${names.develop}: ${names.main} holds work ${names.develop} lacks. Tell Jason; never force. Nothing was pushed`);
    }
    // The last version this code holds, a tag on HEAD itself included: nothing past it is nothing to ship.
    let last = null;
    try { last = at('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', 'HEAD'); } catch { last = null; }
    if (last && at('rev-list', '--count', `${last}..HEAD`) === '0') throw new Error(`nothing has changed since ${last}, so ${version} would ship nothing: nothing was pushed`);
    const deployment = plan(readSettings(tree));
    const { check } = readSettings(tree).commands;
    if (check && !noCheck) {
      if (existsSync(join(tree, 'package-lock.json')) && !existsSync(join(tree, 'node_modules'))) {
        const install = runCheck('npm ci', tree);
        if (!install.ok) throw new Error(`npm ci failed${install.error ? ` (${install.error})` : ''}: nothing was pushed`);
      }
      const checked = runCheck(check, tree);
      if (!checked.ok) throw new Error(`the full check, ${check}, failed${checked.error ? ` (${checked.error})` : ''}: nothing was pushed`);
    }
    const { shipCommand, liveCommand, deployBranch } = deployment;
    steps = deployment.steps;
    versionCommit(tree, version, exec);
    sha = at('rev-parse', 'HEAD');
    const cwd = git('status', '--porcelain', '--untracked-files=normal') ? tree : top;
    if (cwd === top) {
      git('merge', '-q', '--ff-only', sha);
      if (git('rev-parse', 'HEAD') !== sha) throw new Error(`local ${names.main} is ahead of the checked commit: nothing was pushed`);
    }
    const push = (name) => exec('git', ['push', '-q', 'origin', `${sha}:refs/heads/${name}`], { cwd: tree, ...toolkitPush });
    if (way === 'release') push(names.develop);
    push(names.main);

    const stopped = 'nothing was tagged, published or closed';
    if (shipCommand) {
      const done = runShell(shipCommand, cwd, toolkitPush);
      if (!done.ok) throw new Error(`${names.main} is pushed, but ${shipCommand} failed${done.error ? ` (${done.error})` : ''}: ${stopped}`);
    }
    if (liveCommand) {
      const env = { ...process.env, DEVKIT_SHIP_SHA: sha, DEVKIT_SHIP_BRANCH: deployBranch };
      delete env.DEVKIT_PUSH;
      const live = runShell(liveCommand, cwd, { env });
      if (!live.ok) throw new Error(`${liveCommand} did not confirm ${sha} live on ${deployBranch}${live.error ? ` (${live.error})` : ''}: ${stopped}`);
    }
  } finally {
    if (way === 'patch') {
      try {
        // Only this invocation's throwaway tree, including any failed build's outputs.
        git('worktree', 'remove', '--force', tree);
      } catch (err) {
        problems.push(`could not remove the patch checkout at ${tree}: ${err.message.split('\n')[0]}`);
      }
    }
  }

  // A patch's pull request, a draft into main, is closed saying the version, before its branch is swept;
  // GitHub has marked it merged already where main holds its head.
  if (way === 'patch') {
    try {
      const open = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--head', branch, '--base', names.main, '--state', 'open', '--json', 'number']) || '[]');
      for (const { number } of open) exec('gh', ['pr', 'close', String(number), '--repo', repo, '--comment', `Shipped in ${version}.`]);
    } catch (err) {
      problems.push(`could not close ${branch}'s pull request: ${err.message.split('\n')[0]}`);
    }
  }

  if (way === 'patch') {
    try {
      const tree = develop(top, exec, names.develop).worktree;
      const dev = (...args) => exec('git', args, { cwd: tree });
      dev('fetch', '-q', 'origin');
      dev('merge', '-q', '--ff-only', `origin/${names.develop}`);
      dev('merge', '-q', '--no-edit', '-m', `${names.main} is merged back into ${names.develop} after ${version}.`, `origin/${names.main}`);
      exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${names.develop}`], { cwd: tree, ...toolkitPush });
    } catch (err) {
      problems.push(`could not merge ${names.main} back into ${names.develop}: ${err.message.split('\n')[0]}`);
    }
  }
  if (way === 'patch') problems.push(...sweepPiece(top, dataDir, branch, { exec, settingsRef: sha }).problems);

  // Origin has no such tag (the version comes from origin's tags), so one left here by a run that stopped is moved to this commit.
  git('tag', '-f', version, sha);
  exec('git', ['push', '-q', 'origin', version], { cwd: top, ...toolkitPush });

  const folder = mkdtempSync(join(tmpdir(), 'devkit notes '));
  try {
    const file = join(folder, 'notes.md');
    writeFileSync(file, notes(top, { version, repo }, exec));
    exec('gh', ['release', 'create', version, '--repo', repo, '--title', version, '--notes-file', file]);
  } catch (err) {
    problems.push(`could not publish the GitHub release: ${err.message.split('\n')[0]}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const issues = shipped(top, { to: version }, exec).issues;
  const sorted = closing(repo, issues, way, exec);
  problems.push(...sorted.problems);
  const closed = [];
  for (const { n, finished } of sorted.close) {
    try {
      exec('gh', ['issue', 'close', String(n), '--repo', repo, '--comment', `Shipped in ${version}.`]);
      closed.push(n);
      // The label goes too: an issue reopened later has work left until it is marked again.
      if (finished) exec('gh', ['issue', 'edit', String(n), '--repo', repo, '--remove-label', 'finished']);
    } catch (err) {
      problems.push(`could not ${closed.includes(n) ? 'take the finished label off' : 'close'} #${n}: ${err.message.split('\n')[0]}`);
    }
  }
  try {
    const list = exec('gh', ['api', `repos/${repo}/milestones`, '--jq', '.[] | [.number, .title] | @tsv', '--paginate']);
    const line = list.split(/\r?\n/).find((l) => l.split('\t')[1] === version);
    if (line) exec('gh', ['api', '-X', 'PATCH', `repos/${repo}/milestones/${line.split('\t')[0]}`, '-f', 'state=closed']);
  } catch (err) {
    problems.push(`could not close the milestone ${version}: ${err.message.split('\n')[0]}`);
  }
  if (isToolkit(top, sha, exec)) {
    try {
      if (git('rev-parse', 'HEAD') !== sha) {
        problems.push(`the toolkit's main checkout ${top} is not at ${version}: every session still loads the toolkit it holds; `
          + `commit or put back its changes, then fast-forward it to ${names.main}`);
      }
    } catch (err) {
      problems.push(`could not read where the toolkit's main checkout stands: ${err.message.split('\n')[0]}`);
    }
  }
  return { version, shipped: issues, closed, open: sorted.open.map(({ n }) => n), steps, problems };
}

function main(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--no-check') flags.noCheck = true;
    else if (['--branch', '--kind', '--version', '--cwd', '--data'].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  const done = ship(flags.cwd ?? process.cwd(), flags.data, { branch: flags.branch, kind: flags.kind, version: flags.version, dryRun: flags.dryRun, noCheck: flags.noCheck });
  if (flags.dryRun) {
    console.log(`Would ship ${done.version}:`);
    for (const step of done.steps) console.log(`  ${step}`);
    for (const [heading, found] of [['Closes', done.closing.close], ['Stays open, not labelled finished', done.closing.open]]) {
      if (found.length) console.log(`${heading}:\n${found.map((line) => `  ${line}`).join('\n')}`);
    }
    for (const problem of done.problems) console.error(problem);
    return;
  }
  const names = (numbers) => numbers.map((n) => `#${n}`).join(', ');
  console.log(`${done.version} is shipped. Closed: ${names(done.closed) || 'no issue'}.${done.open.length ? ` Still open, not labelled finished: ${names(done.open)}.` : ''}`);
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
