#!/usr/bin/env node
// Run the project's check once per state of the code: a pass or a failure on
// exactly this code is remembered, so nobody runs it again on unchanged code.
// Usage: node check.mjs --cwd <dir> --data <dir> [--again] [--status]
//
// Computing the code's id writes loose objects into the repository's object
// store (unreachable, pruned by git's own gc); refs, the real index and the
// working tree are untouched. Not in the id: a staged change of file mode
// only, and an ignored file force-added but not yet committed. A submodule or
// nested repository is seen only as a commit, so with one the check always runs.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';

/**
 * @typedef {{ codeId: string, command: string, ok: boolean, seconds: number, at: string }} Receipt
 * @typedef {{
 *   ran: boolean, ok: boolean, seconds: number, at: string, codeId: string,
 *   kept: boolean, note: string | null,
 * }} CheckResult
 *   `kept`: a receipt stands for this code (found or just written). `note`: why none was kept, or null.
 */

const KEEP = 50;
const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;
const NESTED = 'This project has a submodule or nested repository: the check always runs.';
const CHANGED = 'The code changed while the check ran: no receipt kept.';
const NEWER = 'A newer result for this code was already recorded: this run\'s result was not kept.';

/**
 * Run git with its own index file when one is given, leaving the real index
 * alone. Messages are in the C locale, so git's English text can be matched,
 * and the output buffer is large enough that a big repository's listing fits.
 */
function gitOwnIndex(args, cwd, indexFile) {
  const env = { ...process.env, LC_ALL: 'C', LANGUAGE: 'C' };
  if (indexFile) env.GIT_INDEX_FILE = indexFile;
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env,
      maxBuffer: 1024 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  } catch (err) {
    const stderr = (err.stderr ?? '').toString().trim();
    throw new Error(`git ${args.join(' ')} failed: ${stderr || err.message}`);
  }
}

/** The top of the git checkout holding `dir`, as a native path. */
function topOf(dir) {
  return resolve(run('git', ['rev-parse', '--show-toplevel'], { cwd: dir }));
}

/**
 * The code's tree id, built in a throwaway index, and whether the tree holds a
 * submodule or nested repository (whose files the id cannot see). `id` is null
 * when a nested repository has no commit, so no tree can be written. The
 * scan for nested repositories reads the whole tree, so it runs only when
 * `scan` is set; without it `nested` is false unless no tree could be written.
 * @param {string} top
 * @param {{ scan?: boolean }} [opts]
 * @returns {{ id: string | null, nested: boolean }}
 */
function codeState(top, { scan = false } = {}) {
  const indexFile = join(tmpdir(), `devkit-index-${randomUUID()}`);
  try {
    let hasHead = true;
    try {
      run('git', ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { cwd: top });
    } catch {
      hasHead = false;
    }
    if (hasHead) gitOwnIndex(['read-tree', 'HEAD'], top, indexFile);
    try {
      gitOwnIndex(['add', '-A'], top, indexFile);
    } catch (err) {
      if (/does not have a commit checked out/.test(err.message)) return { id: null, nested: true };
      throw err;
    }
    const id = gitOwnIndex(['write-tree'], top, indexFile);
    const nested = scan && /^160000 /m.test(gitOwnIndex(['ls-tree', '-r', id], top, null));
    return { id, nested };
  } finally {
    rmSync(indexFile, { force: true });
    rmSync(`${indexFile}.lock`, { force: true });
  }
}

/**
 * An id for the code exactly as it stands: every tracked file with its
 * uncommitted changes, and every untracked file that is not ignored. It is the
 * id of the tree `git add -A` would record, built in a throwaway index, so the
 * real index and the working tree are never touched. Two worktrees holding the
 * same files give the same id.
 * @param {string} projectDir
 * @returns {string}
 */
export function codeId(projectDir) {
  const { id } = codeState(topOf(projectDir));
  if (id === null) throw new Error('a nested repository with no commit leaves the code without an id');
  return id;
}

/** The file holding a repo's receipts: `<dataDir>/checks/<owner>__<name>.json`. */
function receiptFile(dataDir, repo) {
  const match = REPO.exec(repo ?? '');
  if (!match) throw new Error(`the repo must be "owner/name", not "${repo}"`);
  return join(dataDir, 'checks', `${match[1]}__${match[2]}.json`);
}

/** The receipts on file; an unreadable or corrupt file counts as none. */
function readReceipts(file) {
  try {
    const list = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(list) ? list.filter((r) => r && typeof r === 'object') : [];
  } catch {
    return [];
  }
}

const sameCheck = (r, id, command) => r.codeId === id && r.command === command;

/**
 * Add a receipt to the file. The file is read again just before the write and
 * merged, the newest receipt per code id and command winning, so one session's
 * write does not bring back another's older verdict. Written whole through a
 * temp file and a rename, so a reader never sees half a file. Returns whether
 * this receipt is the one now on file (false when a newer one was already there).
 * @returns {boolean}
 */
function keepReceipt(file, receipt) {
  mkdirSync(dirname(file), { recursive: true });
  const current = readReceipts(file);
  const existing = current.find((r) => sameCheck(r, receipt.codeId, receipt.command));
  if (existing && String(existing.at) > receipt.at) return false;
  const merged = [...current.filter((r) => r !== existing), receipt];
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(merged.slice(-KEEP), null, 2)}\n`);
  try {
    renameSync(temp, file);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
  return true;
}

/**
 * Where this project's check stands: the checkout's top, its command, this
 * code's id, whether a nested repository hides files from the id, the receipt
 * file, and the receipt for this code and command (null when there is none,
 * and always null with a nested repository).
 * @param {string} projectDir
 * @param {{ dataDir: string }} opts
 */
export function lookup(projectDir, { dataDir }) {
  const top = topOf(projectDir);
  const { repo, commands } = readSettings(top);
  const { id, nested } = codeState(top, { scan: true });
  const file = receiptFile(dataDir, repo);
  const receipt = nested ? null : readReceipts(file).findLast((r) => sameCheck(r, id, commands.check)) ?? null;
  return { top, command: commands.check, codeId: id ?? '', nested, file, receipt };
}

/** Files a version commit may change: they say which version ships, not what the code does. */
const VERSION_FILE = /(^|\/)(package\.json|CHANGELOG\.md|\.claude-plugin\/plugin\.json)$/;

/**
 * Whether a passing receipt for the project's check command stands for
 * exactly the code of `commit`: a clean checkout's code id is its commit's tree.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {string} commit
 * @param {import('./lib/run.mjs').Exec} [exec]
 * @returns {boolean}
 */
export function passedOn(projectDir, dataDir, commit, exec = run) {
  const top = topOf(projectDir);
  const { repo, commands } = readSettings(top);
  const tree = exec('git', ['rev-parse', `${commit}^{tree}`], { cwd: top });
  return readReceipts(receiptFile(dataDir, repo)).some((r) => sameCheck(r, tree, commands.check) && r.ok === true);
}

/**
 * The commit whose check passed that `head` stands on: `head` itself, or,
 * walking back over commits that change only version files (`package.json`,
 * `CHANGELOG.md`, a `.claude-plugin/plugin.json`), the first that passed.
 * Null when none did.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {string} head
 * @param {import('./lib/run.mjs').Exec} [exec]
 * @returns {string | null}
 */
export function checkedBase(projectDir, dataDir, head, exec = run) {
  const top = topOf(projectDir);
  let commit = exec('git', ['rev-parse', `${head}^{commit}`], { cwd: top });
  for (;;) {
    if (passedOn(top, dataDir, commit, exec)) return commit;
    let parents;
    try {
      parents = exec('git', ['rev-list', '--parents', '-n', '1', commit], { cwd: top }).split(' ').slice(1);
    } catch {
      return null;
    }
    if (parents.length !== 1) return null;
    const changed = exec('git', ['diff', '--name-only', parents[0], commit], { cwd: top }).split(/\r?\n/).filter(Boolean);
    if (!changed.every((file) => VERSION_FILE.test(file))) return null;
    commit = parents[0];
  }
}

/**
 * Run the project's check command, at the top of the checkout, unless it
 * already ran on exactly this code; `again` runs it anyway. A run leaves a
 * receipt, pass or fail, only when the code is the same after the run as
 * before it and no nested repository hides files from the id. The last 50
 * receipts are kept. `runCommand` answers `{ ok }`, or `{ ok: false, error }`
 * when the command never ran to the end (no receipt then).
 * @param {string} projectDir
 * @param {{ dataDir: string, again?: boolean, runCommand: (command: string, cwd: string) => { ok: boolean, error?: string } }} opts
 * @returns {CheckResult}
 */
export function check(projectDir, { dataDir, again = false, runCommand }) {
  const { top, command, codeId: id, nested, file, receipt: found } = lookup(projectDir, { dataDir });
  if (found && !again) {
    return { ran: false, ok: found.ok === true, seconds: found.seconds, at: found.at, codeId: id, kept: true, note: null };
  }

  const started = Date.now();
  const outcome = runCommand(command, top);
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  const at = new Date(started).toISOString();
  if (outcome.error) return { ran: false, ok: false, seconds, at, codeId: id, kept: false, note: outcome.error };

  const result = { ran: true, ok: outcome.ok === true, seconds, at, codeId: id };
  if (nested) return { ...result, kept: false, note: NESTED };

  let after = null;
  try {
    after = codeState(top).id;
  } catch {
    // An id that cannot be read now counts as changed.
  }
  if (after !== id) return { ...result, kept: false, note: CHANGED };

  try {
    if (!keepReceipt(file, { codeId: id, command, ok: result.ok, seconds, at })) {
      return { ...result, kept: false, note: NEWER };
    }
  } catch (err) {
    return { ...result, kept: false, note: `Could not keep the receipt: ${err.message}` };
  }
  return { ...result, kept: true, note: null };
}

// The command line.

/** The value after `--name`, or undefined. */
function option(argv, name) {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

/** The top of the git checkout holding `dir`, or `dir` itself outside one. */
function projectDir(dir) {
  try {
    return topOf(dir);
  } catch {
    return dir;
  }
}

function main(argv) {
  const dataDir = option(argv, '--data');
  const cwd = option(argv, '--cwd');
  if (!dataDir || dataDir.startsWith('--')) throw new Error('--data needs the plugin\'s data folder');
  if (cwd !== undefined && (!cwd || cwd.startsWith('--'))) throw new Error('--cwd needs a folder');
  const dir = projectDir(cwd ?? process.cwd());

  const { commands } = readSettings(dir);
  if (!commands.check?.trim()) {
    console.log('This project has no check command.');
    return 0;
  }

  if (argv.includes('--status')) {
    const { receipt } = lookup(dir, { dataDir });
    console.log(!receipt ? 'not run' : receipt.ok ? 'passed' : 'failed');
    return 0;
  }

  let status = 1;
  const result = check(dir, {
    dataDir,
    again: argv.includes('--again'),
    runCommand(command, at) {
      const child = spawnSync(command, { cwd: at, shell: true, stdio: 'inherit', windowsHide: true });
      if (child.error) return { ok: false, error: `The check could not start: ${child.error.message}` };
      if (child.status === null) {
        return { ok: false, error: `The check was stopped by ${child.signal ?? 'a signal'} before it finished: no receipt kept.` };
      }
      status = child.status;
      return { ok: status === 0 };
    },
  });

  if (!result.ran && result.kept) {
    console.log(result.ok
      ? `Check already passed on this code at ${result.at} (${result.seconds}s): not run again. (Files git ignores are not counted; pass --again if one changed.)`
      : `Check already failed on this code at ${result.at}: not run again. Change the code, or pass --again.`);
    return result.ok ? 0 : 1;
  }
  if (result.note) console.log(result.note);
  if (!result.ran) return 1;
  return result.ok ? 0 : status || 1;
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
