#!/usr/bin/env node
// The ship, after Jason's yes, in one command. Two ways:
// - a release (no --branch): develop, brought up to origin's in the release
//   checkout (develop.mjs), goes into main;
// - a patch (--branch): the handed-over fix/ branch goes into main, its
//   draft pull request is closed saying the version, and main is merged back
//   into develop, checked and pushed.
// A project with no develop is refused: refresh.mjs --pr makes it.
// The code that ships must have passed the whole check: a receipt that stands
// for it (or for the commit before a version commit that only changes
// package.json, CHANGELOG.md or a plugin.json) makes that free; else the check
// runs once, on exactly that code, and a failure stops it before anything is
// pushed. Then: the version commit, main pushed, the project's ship command
// (`commands.patch` for a patch where named), `commands.live` where named,
// the tag, the GitHub release with its notes, the shipped issues closed, and
// the release's milestone closed.
// Shipping the toolkit itself (its commit carries plugins/devkit's
// rollout.mjs) then rolls the release out: refresh.mjs in every project on
// the toolkit, run from the shipped code, on the same yes; and it says when
// the toolkit's main checkout, which every session loads, is not at the
// shipped commit.
// Its pushes and the project's ship or patch command carry DEVKIT_PUSH
// (lib/protected-push.mjs), which the push guard's git hook asks for; the
// check and commands.live do not. Any session runs it, on Jason's yes.
// The version is the one Jason names (--version), else the next minor for a
// release and the next patch for a patch.
// Usage: node ship.mjs [--branch <b>] [--kind release|patch] [--version <vX.Y.Z>] [--dry-run] --cwd <dir> --data <dir>

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, checkedBase } from './check.mjs';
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

/** Where a toolkit commit keeps its rollout. */
const ROLLOUT = 'plugins/devkit/scripts/rollout.mjs';

/** Whether `ref` is a toolkit commit: one that carries the rollout. */
function isToolkit(top, ref, exec) {
  try {
    exec('git', ['cat-file', '-e', `${ref}:${ROLLOUT}`], { cwd: top });
    return true;
  } catch {
    return false;
  }
}

/**
 * The rollout of a shipped toolkit commit: its own rollout.mjs, run from a
 * throwaway checkout of that commit, refreshing every project on the
 * toolkit. Returns the report's lines.
 * @param {string} sha
 * @param {string} top the toolkit's main checkout
 * @param {Exec} [exec]
 * @returns {string[]}
 */
export function rolloutShipped(sha, top, exec = run) {
  const folder = mkdtempSync(join(tmpdir(), 'devkit rollout '));
  const tree = join(folder, 'w');
  exec('git', ['worktree', 'add', '-q', '--detach', tree, sha], { cwd: top });
  try {
    // Each project's refresh has its own limit in rollout.mjs; this bounds the whole.
    const child = spawnSync(process.execPath, [join(tree, ROLLOUT), '--pr'], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 60 * 60 * 1000 });
    const lines = `${child.stdout ?? ''}`.split(/\r?\n/).filter(Boolean);
    if (child.status !== 0) lines.push(`the rollout stopped: ${(child.error?.message ?? child.stderr ?? '').trim().split(/\r?\n/)[0]}`);
    return lines;
  } finally {
    try {
      exec('git', ['worktree', 'remove', '--force', tree], { cwd: top });
    } catch {
      // the folder goes below; git prunes the entry
    }
    rmSync(folder, { recursive: true, force: true });
  }
}

/** A version file's text with its first "version" set to `bare`, or null when it has none. */
function withVersion(text, bare) {
  const re = /("version"\s*:\s*")[^"]*(")/;
  return re.test(text) ? text.replace(re, `$1${bare}$2`) : null;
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
  if (!issues.length) throw new Error(`nothing since the last version reports an issue, so ${version} would ship nothing: nothing was pushed`);
  exec('git', ['add', '--', ...changed], { cwd: tree });
  exec('git', ['commit', '-q', '-m', `The version is ${bare}.\n\nReports: ${issues.map((n) => `#${n}`).join(', ')}`], { cwd: tree });
  return true;
}

/**
 * Ship. The whole check must pass before either branch moves on origin.
 * A live check failure leaves the push in place without announcing a ship.
 * @param {string} projectDir any folder of the project
 * @param {string} dataDir
 * @param {{ branch?: string, kind?: 'release' | 'patch', version?: string, dryRun?: boolean, exec?: Exec, runCheck?: Runner, runShell?: Runner,
 *   rollout?: (sha: string, top: string) => string[] }} opts  version: the one Jason names; rollout: what rolls a shipped toolkit commit out
 * @returns {{ version: string, shipped: number[], steps: string[], problems: string[], rollout: string[] }}
 */
export function ship(projectDir, dataDir, { branch, kind, version: named, dryRun = false, exec = run, runCheck = shellRun, runShell = shellRun,
  rollout = (sha, top) => rolloutShipped(sha, top, exec) } = {}) {
  const toolkitPush = asToolkitPush('ship.mjs');
  const top = mainTop(projectDir, exec);
  const { repo, branches: names } = projectSettings(top, exec, 'HEAD').settings;
  const git = (...args) => exec('git', args, { cwd: top });
  if (!names.develop) throw new Error('this project has no develop branch: run refresh.mjs --pr, which makes it');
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
      way === 'release' ? `bring develop up to origin/${names.develop}, checked` : `take origin/${branch} onto origin/${names.main}, checked`,
      `the version commit for ${version}, then ${names.main} pushed`,
      shipCommand ? `run ${shipCommand}` : 'no ship command: pushing main is the ship',
      ...(commands.live ? [`confirm the pushed commit on ${deployBranch} is live with ${commands.live}`] : []),
      ...(way === 'patch' ? [`its pull request closed, saying ${version}; ${names.main} merged back into ${names.develop}, checked and pushed; ${branch} swept`] : []),
      `tag ${version} and push the tag`,
      `publish the GitHub release ${version} with its notes`,
      'close the issues the shipped commits name',
      `close the milestone ${version}`,
      ...(isToolkit(top, `origin/${branch || names.develop}`, exec) ? ['refresh every project on the toolkit from the shipped code (rollout.mjs), listing what stops'] : []),
    ];
    return { shipCommand, liveCommand: commands.live, deployBranch, steps };
  };
  if (dryRun) {
    const source = settingsFrom(git('show', `origin/${branch || names.develop}:${SETTINGS_FILE}`));
    return { version, shipped: [], steps: plan(source).steps, problems: [], rollout: [] };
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
    if (branch && (existsSync(join(tree, 'package-lock.json')) || existsSync(join(tree, 'npm-shrinkwrap.json')))) {
      const install = runShell('npm ci', tree);
      if (!install.ok) throw new Error(`npm ci failed on ${branch}${install.error ? ` (${install.error})` : ''}: nothing was pushed`);
    }
    if (!checkedBase(tree, dataDir, 'HEAD', exec)) {
      const result = check(tree, { dataDir, runCommand: runCheck });
      if (!result.ok) throw new Error(`the whole check failed on ${branch || names.develop}${result.note ? ` (${result.note})` : ''}: nothing was pushed`);
    }
    if (at('status', '--porcelain')) throw new Error(`${tree} has uncommitted changes after the check: nothing was pushed`);
    const deployment = plan(readSettings(tree));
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
      const result = check(tree, { dataDir, runCommand: runCheck });
      if (result.ok) exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${names.develop}`], { cwd: tree, ...toolkitPush });
      else problems.push(`the whole check failed on ${names.develop} after the merge back: fix it there, commit, check and push ${names.develop}`);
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
  for (const n of issues) {
    try {
      exec('gh', ['issue', 'close', String(n), '--repo', repo, '--comment', `Shipped in ${version}.`]);
    } catch (err) {
      problems.push(`could not close #${n}: ${err.message.split('\n')[0]}`);
    }
  }
  try {
    const list = exec('gh', ['api', `repos/${repo}/milestones`, '--jq', '.[] | [.number, .title] | @tsv', '--paginate']);
    const line = list.split(/\r?\n/).find((l) => l.split('\t')[1] === version);
    if (line) exec('gh', ['api', '-X', 'PATCH', `repos/${repo}/milestones/${line.split('\t')[0]}`, '-f', 'state=closed']);
  } catch (err) {
    problems.push(`could not close the milestone ${version}: ${err.message.split('\n')[0]}`);
  }
  let rolledOut = [];
  if (isToolkit(top, sha, exec)) {
    try {
      if (git('rev-parse', 'HEAD') !== sha) {
        problems.push(`the toolkit's main checkout ${top} is not at ${version}: every session still loads the toolkit it holds; `
          + `commit or put back its changes, then fast-forward it to ${names.main}`);
      }
    } catch (err) {
      problems.push(`could not read where the toolkit's main checkout stands: ${err.message.split('\n')[0]}`);
    }
    try {
      rolledOut = rollout(sha, top);
    } catch (err) {
      problems.push(`the rollout did not run: ${err.message.split('\n')[0]}`);
    }
  }
  return { version, shipped: issues, steps, problems, rollout: rolledOut };
}

function main(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (['--branch', '--kind', '--version', '--cwd', '--data'].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  const done = ship(flags.cwd ?? process.cwd(), flags.data, { branch: flags.branch, kind: flags.kind, version: flags.version, dryRun: flags.dryRun });
  if (flags.dryRun) {
    console.log(`Would ship ${done.version}:`);
    for (const step of done.steps) console.log(`  ${step}`);
    return;
  }
  console.log(`${done.version} is shipped. Closed: ${done.shipped.map((n) => `#${n}`).join(', ') || 'no issue named'}.`);
  for (const line of done.rollout) console.log(line);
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
