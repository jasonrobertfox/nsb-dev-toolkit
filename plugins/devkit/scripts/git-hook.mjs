#!/usr/bin/env node
// The push guard's git hook, for any agent: put it into a clone, say
// whether it is there and current, or take it out. The hook (hooks/pre-push.mjs,
// copied in as devkit-pre-push.mjs beside a small sh `pre-push` holding the
// data folder) stops a push to a live branch in a moved project unless it
// carries DEVKIT_PUSH, which only the toolkit's own scripts set.
// - The hooks folder is git's own: core.hooksPath where it is set, else the
//   common .git/hooks, which every worktree of the clone shares.
// - A pre-push the toolkit did not write is kept as pre-push.before-devkit
//   and runs after the guard, with the same arguments and ref lines.
// - A hooks folder inside the project's work tree (a committed folder such as
//   .husky) is refused: installing would change the project's own files.
// Usage: node git-hook.mjs install|status|remove --cwd <dir> --data <dir> [--json]

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {'installed' | 'out of date' | 'not installed' | 'another pre-push'} HookState */

/** The line that marks a pre-push as the toolkit's. */
export const MARKER = '# devkit: pre-push guard';
const HOOK = 'pre-push';
const COPY = 'devkit-pre-push.mjs';
const CHAINED = 'pre-push.before-devkit';
/** The hook's source in the toolkit, copied into the hooks folder. */
const SOURCE = fileURLToPath(new URL('../hooks/pre-push.mjs', import.meta.url));

/** Text in sh single quotes. */
const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;

/** Whether `inner` is `outer` or inside it. */
function within(outer, inner) {
  const rel = relative(resolve(outer), resolve(inner));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Where git looks for the clone's hooks, and whether that is inside the
 * project's work tree (and not in its git folder).
 * @param {string} cwd
 * @param {Exec} exec
 * @returns {{ folder: string, inWorkTree: boolean }}
 */
export function hooksFolder(cwd, exec = run) {
  const [top, common, folder] = exec('git', ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--git-path', 'hooks'], { cwd })
    .split(/\r?\n/).map((line) => line.trim());
  return { folder, inWorkTree: within(top, folder) && !within(common, folder) };
}

/**
 * The sh pre-push the toolkit writes: the guard with the data folder, then
 * the hook that was there before, each given git's arguments and ref lines.
 * @param {string} data
 * @returns {string}
 */
export function hookText(data) {
  return [
    '#!/bin/sh',
    MARKER,
    '# Written by the toolkit\'s git-hook.mjs; take it out with "git-hook.mjs remove".',
    `# A pre-push that was here before is kept as ${CHAINED} and runs after the guard.`,
    `DEVKIT_DATA=${quoted(resolve(data))}`,
    `DEVKIT_NODE=${quoted(process.execPath)}`,
    'hooks=$(dirname "$0")',
    'input=$(cat)',
    'node=$(command -v node 2>/dev/null)',
    '[ -n "$node" ] || { [ -f "$DEVKIT_NODE" ] && node=$DEVKIT_NODE; }',
    'if [ -z "$node" ]; then',
    '  echo "devkit: node is not on the PATH, so the push guard cannot judge this push: put Node on the PATH." >&2',
    '  exit 1',
    'fi',
    `if [ -n "$input" ]; then printf '%s\\n' "$input"; fi | "$node" "$hooks/${COPY}" --data "$DEVKIT_DATA" "$@" || exit $?`,
    `if [ -f "$hooks/${CHAINED}" ]; then`,
    `  if [ -n "$input" ]; then printf '%s\\n' "$input"; fi | "$hooks/${CHAINED}" "$@" || exit $?`,
    'fi',
    'exit 0',
    '',
  ].join('\n');
}

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/**
 * Whether the hook is in the clone and current.
 * @param {string} cwd
 * @param {string} data
 * @param {Exec} [exec]
 * @returns {{ state: HookState, chained: boolean, folder: string, inWorkTree: boolean }}
 */
export function hookStatus(cwd, data, exec = run) {
  const { folder, inWorkTree } = hooksFolder(cwd, exec);
  const chained = existsSync(join(folder, CHAINED));
  const hook = read(join(folder, HOOK));
  let state;
  if (hook === null) state = 'not installed';
  else if (!hook.includes(MARKER)) state = 'another pre-push';
  else state = hook === hookText(data) && read(join(folder, COPY)) === readFileSync(SOURCE, 'utf8') ? 'installed' : 'out of date';
  return { state, chained, folder, inWorkTree };
}

/**
 * Put the hook into the clone, or bring it up to date. A pre-push that is not
 * the toolkit's is kept as pre-push.before-devkit, run after the guard.
 * @param {string} cwd
 * @param {string} data
 * @param {Exec} [exec]
 * @returns {{ folder: string, chained: boolean, was: HookState }}
 */
export function install(cwd, data, exec = run) {
  if (!data) throw new Error("--data needs the plugin's data folder: the hook reads the release role from it");
  const { state, folder, inWorkTree } = hookStatus(cwd, data, exec);
  if (inWorkTree) {
    throw new Error(`git's hooks folder is inside the project (${folder}, set by core.hooksPath): `
      + 'the guard would change the project\'s own committed files there, so it is not installed. '
      + 'The Claude guard still stops a Claude session; a hooks folder outside the project would take the git hook.');
  }
  mkdirSync(folder, { recursive: true });
  if (state === 'another pre-push') {
    if (existsSync(join(folder, CHAINED))) {
      throw new Error(`${join(folder, HOOK)} is not the toolkit's and ${CHAINED} is already there: `
        + 'look at both and leave one of them as the earlier hook, then install again');
    }
    renameSync(join(folder, HOOK), join(folder, CHAINED));
  }
  writeFileSync(join(folder, COPY), readFileSync(SOURCE, 'utf8'));
  writeFileSync(join(folder, HOOK), hookText(data), { mode: 0o755 });
  chmodSync(join(folder, HOOK), 0o755);
  return { folder, chained: existsSync(join(folder, CHAINED)), was: state };
}

/**
 * Take the toolkit's hook out and put the earlier pre-push back. A pre-push
 * that is not the toolkit's is left alone.
 * @param {string} cwd
 * @param {Exec} [exec]
 * @returns {{ folder: string, removed: boolean, restored: boolean }}
 */
export function remove(cwd, exec = run) {
  const { folder } = hooksFolder(cwd, exec);
  const hook = read(join(folder, HOOK));
  if (hook !== null && !hook.includes(MARKER)) return { folder, removed: false, restored: false };
  rmSync(join(folder, HOOK), { force: true });
  rmSync(join(folder, COPY), { force: true });
  const restored = existsSync(join(folder, CHAINED));
  if (restored) renameSync(join(folder, CHAINED), join(folder, HOOK));
  return { folder, removed: hook !== null, restored };
}

// The command line.

const USAGE = 'Usage: git-hook.mjs install|status|remove --cwd <dir> --data <dir> [--json]';

function parse(argv) {
  const flags = { words: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') flags.json = true;
    else if (arg === '--cwd' || arg === '--data') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value. ${USAGE}`);
      flags[arg.slice(2)] = value;
      i += 1;
    } else if (arg.startsWith('--')) throw new Error(`"${arg}" is not an option. ${USAGE}`);
    else flags.words.push(arg);
  }
  return flags;
}

const SAID = {
  installed: (s) => `The push guard's git hook is installed in ${s.folder}.`,
  'out of date': (s) => `The push guard's git hook in ${s.folder} is out of date: run git-hook.mjs install again.`,
  'not installed': (s) => `The push guard's git hook is not installed (git's hooks folder: ${s.folder}).`,
  'another pre-push': (s) => `${s.folder} holds a pre-push that is not the toolkit's: the push guard's git hook is not installed.`,
};

function main(argv) {
  const flags = parse(argv);
  const [command] = flags.words;
  if (flags.words.length !== 1 || !['install', 'status', 'remove'].includes(command)) throw new Error(USAGE);
  const cwd = flags.cwd ?? process.cwd();
  if (command !== 'remove' && !flags.data) throw new Error(`--data needs the plugin's data folder. ${USAGE}`);
  let done;
  let lines;
  if (command === 'install') {
    done = install(cwd, flags.data);
    lines = [`The push guard's git hook is installed in ${done.folder}.`];
    if (done.chained) lines.push(`The pre-push that was there runs after it, as ${CHAINED}.`);
  } else if (command === 'status') {
    done = hookStatus(cwd, flags.data);
    lines = [SAID[done.state](done)];
    if (done.chained && done.state !== 'another pre-push') lines.push(`The earlier pre-push runs after it, as ${CHAINED}.`);
  } else {
    done = remove(cwd);
    lines = [done.removed ? `The push guard's git hook is removed from ${done.folder}.` : `There was no toolkit hook in ${done.folder} to remove.`];
    if (done.restored) lines.push('The earlier pre-push is back in its place.');
  }
  console.log(flags.json ? JSON.stringify(done, null, 2) : lines.join('\n'));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
