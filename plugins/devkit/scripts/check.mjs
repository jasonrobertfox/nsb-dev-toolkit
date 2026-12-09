#!/usr/bin/env node
// Run the project's check once per state of the code: a pass or a failure on
// exactly this code is remembered, so nobody runs it again on unchanged code.
// Usage: node check.mjs --cwd <dir> --data <dir> [--again] [--status]

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';

/**
 * @typedef {{ codeId: string, command: string, ok: boolean, seconds: number, at: string }} Receipt
 * @typedef {{ ran: boolean, ok: boolean, seconds: number, at: string, codeId: string }} CheckResult
 */

const KEEP = 50;
const REPO = /^([^/\\\s.][^/\\\s]*)\/([^/\\\s.][^/\\\s]*)$/;

/** Run git with its own index file, leaving the real index alone. */
function gitOwnIndex(args, cwd, indexFile) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GIT_INDEX_FILE: indexFile },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }).trim();
  } catch (err) {
    const stderr = (err.stderr ?? '').toString().trim();
    throw new Error(`git ${args.join(' ')} failed: ${stderr || err.message}`);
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
  const top = run('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir });
  const indexFile = join(tmpdir(), `devkit-index-${randomUUID()}`);
  try {
    let hasHead = true;
    try {
      run('git', ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { cwd: top });
    } catch {
      hasHead = false;
    }
    if (hasHead) gitOwnIndex(['read-tree', 'HEAD'], top, indexFile);
    gitOwnIndex(['add', '-A'], top, indexFile);
    return gitOwnIndex(['write-tree'], top, indexFile);
  } finally {
    rmSync(indexFile, { force: true });
    rmSync(`${indexFile}.lock`, { force: true });
  }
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

/** Write the receipts whole, through a temp file and a rename, so a reader never sees half a file. */
function writeReceipts(file, receipts) {
  mkdirSync(join(file, '..'), { recursive: true });
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(receipts, null, 2)}\n`);
  try {
    renameSync(temp, file);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}

const sameCheck = (r, id, command) => r.codeId === id && r.command === command;

/**
 * Where this project's check stands: its command, this code's id, the receipt
 * file, and the receipt for this code and command (null when there is none).
 * @param {string} projectDir
 * @param {{ dataDir: string }} opts
 * @returns {{ command: string, codeId: string, file: string, receipt: Receipt | null }}
 */
export function lookup(projectDir, { dataDir }) {
  const { repo, commands } = readSettings(projectDir);
  const id = codeId(projectDir);
  const file = receiptFile(dataDir, repo);
  const receipt = readReceipts(file).findLast((r) => sameCheck(r, id, commands.check)) ?? null;
  return { command: commands.check, codeId: id, file, receipt };
}

/**
 * Run the project's check command unless it already ran on exactly this code;
 * `again` runs it anyway. Each run leaves a receipt, pass or fail; the last 50
 * are kept.
 * @param {string} projectDir
 * @param {{ dataDir: string, again?: boolean, runCommand: (command: string, cwd: string) => { ok: boolean } }} opts
 * @returns {CheckResult}
 */
export function check(projectDir, { dataDir, again = false, runCommand }) {
  const { command, codeId: id, file, receipt: found } = lookup(projectDir, { dataDir });
  if (found && !again) {
    return { ran: false, ok: found.ok === true, seconds: found.seconds, at: found.at, codeId: id };
  }

  const started = Date.now();
  const { ok } = runCommand(command, projectDir);
  /** @type {Receipt} */
  const receipt = {
    codeId: id,
    command,
    ok: ok === true,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    at: new Date(started).toISOString(),
  };
  const kept = readReceipts(file).filter((r) => !sameCheck(r, id, command));
  writeReceipts(file, [...kept, receipt].slice(-KEEP));
  return { ran: true, ok: receipt.ok, seconds: receipt.seconds, at: receipt.at, codeId: id };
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
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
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

  let status = 0;
  const result = check(dir, {
    dataDir,
    again: argv.includes('--again'),
    runCommand(command, at) {
      const child = spawnSync(command, { cwd: at, shell: true, stdio: 'inherit', windowsHide: true });
      status = child.status ?? 1;
      return { ok: status === 0 };
    },
  });

  if (result.ran) return result.ok ? 0 : status || 1;
  console.log(result.ok
    ? `Check already passed on this code at ${result.at} (${result.seconds}s): not run again.`
    : `Check already failed on this code at ${result.at}: not run again. Change the code, or pass --again.`);
  return result.ok ? 0 : 1;
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
