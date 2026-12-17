#!/usr/bin/env node
// The ship, after Jason's yes, in one command. Three ways:
// - a managed release (no --branch): develop, brought up to origin's, goes into main;
// - a patch (--branch in a project with develop): the handed-over fix/ branch goes into main,
//   and main is merged back into develop, checked and pushed;
// - a basics ship (--branch in a project with no develop): the branch goes into main,
//   by fast-forward or by a merge commit that is checked first.
// The code that ships must have passed the whole check: a receipt that stands
// for it (or for the commit before a version commit that only changes
// package.json, CHANGELOG.md or a plugin.json) makes that free; else the check
// runs once, on exactly that code, and a failure stops it before anything is
// pushed. Then: the version commit, main pushed, the project's ship command
// (`commands.patch` for a patch where named), `commands.live` where named,
// the tag, the GitHub release with its notes, the shipped issues closed, and
// in a full project the milestone.
// With --as <id> (the release role holder's id) its pushes and the project's
// ship or patch command carry DEVKIT_ROLE=<id>, which the push guard's git hook
// asks for; the check and commands.live do not. In a moved project
// (`roles: "split"`) it refuses to ship for anyone but that holder; a dry run is not refused.
// Usage: node ship.mjs [--branch <b>] [--kind release|patch] [--dry-run] [--as <id>] --cwd <dir> --data <dir>

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, checkedBase } from './check.mjs';
import { develop } from './develop.mjs';
import { mainTop, sweepPiece } from './finish.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { asRoleHolder, requireReleaseRole } from './lib/release-role.mjs';
import { run } from './lib/run.mjs';
import { nextVersion } from './next-version.mjs';
import { notes, reportedIssues, shipped } from './release-notes.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {(command: string, cwd: string, opts?: { env?: NodeJS.ProcessEnv }) => { ok: boolean, error?: string }} Runner */

/** Run a command in `cwd` through the shell, its output shown; `env`, when given, is its whole environment. */
function shellRun(command, cwd, { env } = {}) {
  const child = spawnSync(command, { cwd, shell: true, stdio: 'inherit', windowsHide: true, ...(env ? { env } : {}) });
  if (child.error) return { ok: false, error: `${command} could not start: ${child.error.message}` };
  return { ok: child.status === 0 };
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
 * version of its own is left alone. Commit them in one sentence. Nothing to
 * set, nothing committed.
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
  exec('git', ['add', '--', ...changed], { cwd: tree });
  exec('git', ['commit', '-q', '-m', `The version is ${bare}.`], { cwd: tree });
  return true;
}

/**
 * Ship. Throws, with what to do, at a refusal or a failure; before main is
 * pushed nothing has moved on origin.
 * @param {string} projectDir any folder of the project
 * @param {string} dataDir
 * @param {{ branch?: string, kind?: 'release' | 'patch', dryRun?: boolean, as?: string, exec?: Exec, runCheck?: Runner, runShell?: Runner }} opts
 * @returns {{ version: string, shipped: number[], steps: string[], problems: string[] }}
 */
export function ship(projectDir, dataDir, { branch, kind, dryRun = false, as, exec = run, runCheck = shellRun, runShell = shellRun } = {}) {
  const asHolder = asRoleHolder(as);
  const top = mainTop(projectDir, exec);
  const { settings } = projectSettings(top, exec);
  const { repo, shipping, branches: names, commands } = settings;
  if (!dryRun) requireReleaseRole(settings, dataDir, as);
  const git = (...args) => exec('git', args, { cwd: top });
  const way = branch ? (names.develop ? 'patch' : 'basics') : 'release';
  if (way === 'release' && !names.develop) throw new Error('a basics project ships a branch: give --branch <its branch>');
  if (branch && [names.main, names.develop, names.production].includes(branch)) throw new Error(`--branch names a piece's branch, not ${branch}`);
  const versionKind = kind ?? (way === 'patch' ? 'patch' : way === 'basics' && branch.startsWith('fix/') ? 'patch' : 'release');

  git('fetch', '-q', '--tags', 'origin');
  // From origin's tags: a tag made here whose push failed is this ship's own, so a second run takes the same version.
  const originTags = git('ls-remote', '--tags', '--refs', 'origin').split(/\r?\n/).map((line) => line.split('refs/tags/')[1]).filter(Boolean);
  const version = nextVersion(originTags, versionKind);
  const shipCommand = (way === 'patch' && commands.patch) || commands.ship;
  const steps = [
    way === 'release' ? `bring develop up to origin/${names.develop}, checked` : `take origin/${branch} onto origin/${names.main}, checked`,
    `the version commit for ${version}, then ${names.main} pushed`,
    ...(way === 'patch' ? [`${names.main} merged back into ${names.develop}, checked and pushed; ${branch} swept`] : []),
    shipCommand ? `run ${shipCommand}` : 'no ship command: pushing main is the ship',
    ...(commands.live ? [`see it live with ${commands.live}`] : []),
    `tag ${version} and push the tag`,
    `publish the GitHub release ${version} with its notes`,
    'close the issues the shipped commits name',
    ...(shipping === 'full' ? [`close the milestone ${version}`] : []),
  ];
  if (dryRun) return { version, shipped: [], steps, problems: [] };

  if (git('symbolic-ref', '--quiet', '--short', 'HEAD') !== names.main) {
    throw new Error(`the main checkout ${top} is not on ${names.main}: switch it back first`);
  }
  const checked = (tree, what) => {
    if (checkedBase(tree, dataDir, 'HEAD', exec)) return;
    const result = check(tree, { dataDir, runCommand: runCheck });
    if (!result.ok) throw new Error(`the whole check failed on ${what}${result.note ? ` (${result.note})` : ''}: nothing was pushed`);
  };
  const problems = [];

  if (way === 'release') {
    const tree = develop(top, { as, dataDir }, exec).worktree;
    const dev = (...args) => exec('git', args, { cwd: tree });
    if (dev('status', '--porcelain')) throw new Error(`${tree} has uncommitted changes: commit them or put them back first`);
    dev('fetch', '-q', 'origin');
    dev('merge', '-q', '--ff-only', `origin/${names.develop}`);
    try {
      dev('merge-base', '--is-ancestor', `origin/${names.main}`, 'HEAD');
    } catch {
      throw new Error(`${names.main} cannot fast-forward to ${names.develop}: ${names.main} holds work ${names.develop} lacks. Tell Jason; never force. Nothing was pushed`);
    }
    checked(tree, names.develop);
    versionCommit(tree, version, exec);
    exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${names.develop}`], { cwd: tree, ...asHolder });
    try {
      git('merge', '-q', '--ff-only', `origin/${names.develop}`);
    } catch (err) {
      throw new Error(`${names.main} cannot fast-forward to ${names.develop}: tell Jason; never force (${err.message.split('\n')[0]})`);
    }
  } else {
    const remote = `origin/${branch}`;
    try {
      git('rev-parse', '--verify', '--quiet', `${remote}^{commit}`);
    } catch {
      throw new Error(`origin has no ${branch}: the piece pushes it when it hands over`);
    }
    const folder = mkdtempSync(join(tmpdir(), 'devkit ship '));
    const tree = join(folder, 'w');
    git('worktree', 'add', '-q', '--detach', tree, way === 'patch' ? remote : `origin/${names.main}`);
    const tmp = (...args) => exec('git', args, { cwd: tree });
    try {
      if (way === 'patch') {
        try {
          tmp('merge-base', '--is-ancestor', `origin/${names.main}`, 'HEAD');
        } catch {
          throw new Error(`${branch} is not on origin/${names.main}: a patch rebases on origin/${names.main} when it hands over`);
        }
      } else {
        try {
          tmp('merge', '-q', '--ff-only', remote);
        } catch {
          const issues = reportedIssues(tmp('log', '--format=%B', `HEAD..${remote}`));
          const reports = issues.length ? `\n\nReports: ${issues.map((n) => `#${n}`).join(', ')}` : '';
          try {
            tmp('merge', '-q', '--no-ff', '-m', `The work on ${branch} is merged into ${names.main}.${reports}`, remote);
          } catch (err) {
            throw new Error(`${branch} does not merge cleanly into ${names.main}: rebase it on origin/${names.main} and hand it over again (${err.message.split('\n')[0]})`);
          }
        }
      }
      checked(tree, way === 'patch' ? branch : `${branch} merged into ${names.main}`);
      versionCommit(tree, version, exec);
      git('merge', '-q', '--ff-only', tmp('rev-parse', 'HEAD'));
    } finally {
      // A throwaway checkout this script made: forced, since a check may leave build files in it.
      try {
        git('worktree', 'remove', '--force', tree);
      } catch {
        // left for git's own prune
      }
      rmSync(folder, { recursive: true, force: true });
    }
  }
  exec('git', ['push', '-q', 'origin', names.main], { cwd: top, ...asHolder });

  if (way === 'patch') {
    try {
      const tree = develop(top, { as, dataDir }, exec).worktree;
      const dev = (...args) => exec('git', args, { cwd: tree });
      dev('fetch', '-q', 'origin');
      dev('merge', '-q', '--ff-only', `origin/${names.develop}`);
      dev('merge', '-q', '--no-edit', '-m', `${names.main} is merged back into ${names.develop} after ${version}.`, `origin/${names.main}`);
      const result = check(tree, { dataDir, runCommand: runCheck });
      if (result.ok) exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${names.develop}`], { cwd: tree, ...asHolder });
      else problems.push(`the whole check failed on ${names.develop} after the merge back: fix it there, commit, check and push ${names.develop}`);
    } catch (err) {
      problems.push(`could not merge ${names.main} back into ${names.develop}: ${err.message.split('\n')[0]}`);
    }
  }
  if (branch) problems.push(...sweepPiece(top, dataDir, branch, { exec }).problems);

  if (shipCommand) {
    const done = runShell(shipCommand, top, asHolder);
    if (!done.ok) throw new Error(`${names.main} is pushed, but ${shipCommand} failed${done.error ? ` (${done.error})` : ''}: fix it and run it again, then tag ${version}`);
  }
  if (commands.live) {
    const live = runShell(commands.live, top);
    if (!live.ok) throw new Error(`${commands.live} does not show this commit live: nothing is tagged. Find out why with Jason`);
  }
  // Origin has no such tag (the version comes from origin's tags), so one left here by a run that stopped is moved to this commit.
  git('tag', '-f', version);
  exec('git', ['push', '-q', 'origin', version], { cwd: top, ...asHolder });

  const folder = mkdtempSync(join(tmpdir(), 'devkit notes '));
  try {
    const file = join(folder, 'notes.md');
    writeFileSync(file, notes(top, { version }, exec));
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
  if (shipping === 'full') {
    try {
      const list = exec('gh', ['api', `repos/${repo}/milestones`, '--jq', '.[] | [.number, .title] | @tsv']);
      const line = list.split(/\r?\n/).find((l) => l.split('\t')[1] === version);
      if (line) exec('gh', ['api', '-X', 'PATCH', `repos/${repo}/milestones/${line.split('\t')[0]}`, '-f', 'state=closed']);
    } catch (err) {
      problems.push(`could not close the milestone ${version}: ${err.message.split('\n')[0]}`);
    }
  }
  return { version, shipped: issues, steps, problems };
}

function main(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (['--branch', '--kind', '--cwd', '--data', '--as'].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option`);
  }
  if (!flags.data) throw new Error("--data needs the plugin's data folder");
  const done = ship(flags.cwd ?? process.cwd(), flags.data, { branch: flags.branch, kind: flags.kind, dryRun: flags.dryRun, as: flags.as });
  if (flags.dryRun) {
    console.log(`Would ship ${done.version}:`);
    for (const step of done.steps) console.log(`  ${step}`);
    return;
  }
  console.log(`${done.version} is shipped. Closed: ${done.shipped.map((n) => `#${n}`).join(', ') || 'no issue named'}.`);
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
