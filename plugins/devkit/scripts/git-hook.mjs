#!/usr/bin/env node
// The toolkit's git hooks, for any agent: put them into a clone, say whether
// they are there and current, or take them out.
// - pre-push (hooks/pre-push.mjs, copied in as devkit-pre-push.mjs beside a
//   small sh `pre-push` that runs it) stops a push to a live branch, or of a
//   piece's branch, in a project on the toolkit unless it carries
//   DEVKIT_PUSH, which only the toolkit's own scripts set.
// - commit-msg (hooks/commit-msg.mjs, copied in as devkit-commit-msg.mjs
//   beside its sh `commit-msg`) refuses a commit message out of the form: one
//   plain sentence, its own `Reports: #n`, no closing words. A merge passes.
// - The hooks folder is git's own: core.hooksPath where it is set, else the
//   common .git/hooks, which every worktree of the clone shares.
// - A hook of the same name the toolkit did not write is kept as
//   <name>.before-devkit and runs after the toolkit's, with the same input.
// - A hooks folder inside the project's work tree (a committed folder such as
//   .husky) is refused: installing would change the project's own files.
// Usage: node git-hook.mjs install|status|remove --cwd <dir> [--json]

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {'installed' | 'out of date' | 'not installed' | 'another pre-push'} HookState */

/** The line that marks a pre-push as the toolkit's. */
export const MARKER = '# devkit: pre-push guard';
/** The line that marks a commit-msg as the toolkit's. */
export const MESSAGE_MARKER = '# devkit: commit-msg check';

/** Text in sh single quotes. */
const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;

/** The lines that find node, or stop saying what the hook could not do without it. */
const findNode = (could) => [
  `DEVKIT_NODE=${quoted(process.execPath)}`,
  'hooks=$(dirname "$0")',
  'node=$(command -v node 2>/dev/null)',
  '[ -n "$node" ] || { [ -f "$DEVKIT_NODE" ] && node=$DEVKIT_NODE; }',
  'if [ -z "$node" ]; then',
  `  echo "devkit: node is not on the PATH, so ${could}: put Node on the PATH." >&2`,
  '  exit 1',
  'fi',
];

/**
 * The sh pre-push the toolkit writes: the guard, then the hook that was
 * there before, each given git's arguments and ref lines.
 * @returns {string}
 */
export function hookText() {
  return [
    '#!/bin/sh',
    MARKER,
    '# Written by the toolkit\'s git-hook.mjs; take it out with "git-hook.mjs remove".',
    '# A pre-push that was here before is kept as pre-push.before-devkit and runs after the guard.',
    'input=$(cat)',
    ...findNode('the push guard cannot judge this push'),
    'if [ -n "$input" ]; then printf \'%s\\n\' "$input"; fi | "$node" "$hooks/devkit-pre-push.mjs" "$@" || exit $?',
    'if [ -f "$hooks/pre-push.before-devkit" ]; then',
    '  if [ -n "$input" ]; then printf \'%s\\n\' "$input"; fi | "$hooks/pre-push.before-devkit" "$@" || exit $?',
    'fi',
    'exit 0',
    '',
  ].join('\n');
}

/**
 * The sh commit-msg the toolkit writes: the message check, then the hook that
 * was there before, each given the message file.
 * @returns {string}
 */
export function messageHookText() {
  return [
    '#!/bin/sh',
    MESSAGE_MARKER,
    '# Written by the toolkit\'s git-hook.mjs; take it out with "git-hook.mjs remove".',
    '# A commit-msg that was here before is kept as commit-msg.before-devkit and runs after the check.',
    ...findNode('the commit message cannot be checked'),
    '"$node" "$hooks/devkit-commit-msg.mjs" "$1" || exit $?',
    'if [ -f "$hooks/commit-msg.before-devkit" ]; then',
    '  "$hooks/commit-msg.before-devkit" "$@" || exit $?',
    'fi',
    'exit 0',
    '',
  ].join('\n');
}

/** The toolkit's hooks: each one's name, its copy of the source, its earlier hook's name, its source and its sh. */
const HOOKS = [
  { name: 'pre-push', marker: MARKER, copy: 'devkit-pre-push.mjs', source: fileURLToPath(new URL('../hooks/pre-push.mjs', import.meta.url)), text: hookText },
  { name: 'commit-msg', marker: MESSAGE_MARKER, copy: 'devkit-commit-msg.mjs', source: fileURLToPath(new URL('../hooks/commit-msg.mjs', import.meta.url)), text: messageHookText },
];
const chainedOf = (hook) => `${hook.name}.before-devkit`;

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

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** One hook's state in `folder`: installed, out of date, not installed, or another's. */
function stateOf(folder, hook) {
  const text = read(join(folder, hook.name));
  if (text === null) return 'not installed';
  if (!text.includes(hook.marker)) return 'another';
  return text === hook.text() && read(join(folder, hook.copy)) === readFileSync(hook.source, 'utf8') ? 'installed' : 'out of date';
}

/**
 * Whether the hooks are in the clone and current: installed only when both
 * are; another pre-push names the push guard's place taken; out of date when
 * either is missing, older or another's commit-msg, which install chains.
 * @param {string} cwd
 * @param {Exec} [exec]
 * @returns {{ state: HookState, chained: boolean, folder: string, inWorkTree: boolean }}
 */
export function hookStatus(cwd, exec = run) {
  const { folder, inWorkTree } = hooksFolder(cwd, exec);
  const [push, message] = HOOKS.map((hook) => stateOf(folder, hook));
  const chained = HOOKS.some((hook) => existsSync(join(folder, chainedOf(hook))));
  let state;
  if (push === 'another') state = 'another pre-push';
  else if (push === 'installed' && message === 'installed') state = 'installed';
  else if (push === 'not installed' && message === 'not installed') state = 'not installed';
  else state = 'out of date';
  return { state, chained, folder, inWorkTree };
}

/**
 * Put the hooks into the clone, or bring them up to date. A hook of the same
 * name that is not the toolkit's is kept as <name>.before-devkit, run after it.
 * @param {string} cwd
 * @param {Exec} [exec]
 * @returns {{ folder: string, chained: boolean, was: HookState }}
 */
export function install(cwd, exec = run) {
  const { state, folder, inWorkTree } = hookStatus(cwd, exec);
  if (inWorkTree) {
    throw new Error(`git's hooks folder is inside the project (${folder}, set by core.hooksPath): `
      + 'the guard would change the project\'s own committed files there, so it is not installed. '
      + 'The Claude guard still stops a Claude session; a hooks folder outside the project would take the git hook.');
  }
  mkdirSync(folder, { recursive: true });
  for (const hook of HOOKS) {
    if (stateOf(folder, hook) !== 'another') continue;
    if (existsSync(join(folder, chainedOf(hook)))) {
      throw new Error(`${join(folder, hook.name)} is not the toolkit's and ${chainedOf(hook)} is already there: `
        + 'look at both and leave one of them as the earlier hook, then install again');
    }
  }
  for (const hook of HOOKS) {
    if (stateOf(folder, hook) === 'another') renameSync(join(folder, hook.name), join(folder, chainedOf(hook)));
    writeFileSync(join(folder, hook.copy), readFileSync(hook.source, 'utf8'));
    writeFileSync(join(folder, hook.name), hook.text(), { mode: 0o755 });
    chmodSync(join(folder, hook.name), 0o755);
  }
  return { folder, chained: HOOKS.some((hook) => existsSync(join(folder, chainedOf(hook)))), was: state };
}

/**
 * Take the toolkit's hooks out and put each earlier hook back. A hook that is
 * not the toolkit's is left alone.
 * @param {string} cwd
 * @param {Exec} [exec]
 * @returns {{ folder: string, removed: boolean, restored: boolean }}
 */
export function remove(cwd, exec = run) {
  const { folder } = hooksFolder(cwd, exec);
  let removed = false;
  let restored = false;
  for (const hook of HOOKS) {
    const text = read(join(folder, hook.name));
    if (text !== null && !text.includes(hook.marker)) continue;
    rmSync(join(folder, hook.name), { force: true });
    rmSync(join(folder, hook.copy), { force: true });
    removed ||= text !== null;
    if (existsSync(join(folder, chainedOf(hook)))) {
      renameSync(join(folder, chainedOf(hook)), join(folder, hook.name));
      restored = true;
    }
  }
  return { folder, removed, restored };
}

// The command line.

const USAGE = 'Usage: git-hook.mjs install|status|remove --cwd <dir> [--json]';

function parse(argv) {
  const flags = { words: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') flags.json = true;
    else if (arg === '--cwd') {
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
  installed: (s) => `The toolkit's git hooks (the push guard and the commit message check) are installed in ${s.folder}.`,
  'out of date': (s) => `The toolkit's git hooks in ${s.folder} are out of date or one is missing: run git-hook.mjs install again.`,
  'not installed': (s) => `The toolkit's git hooks are not installed (git's hooks folder: ${s.folder}).`,
  'another pre-push': (s) => `${s.folder} holds a pre-push that is not the toolkit's: the push guard's git hook is not installed.`,
};

function main(argv) {
  const flags = parse(argv);
  const [command] = flags.words;
  if (flags.words.length !== 1 || !['install', 'status', 'remove'].includes(command)) throw new Error(USAGE);
  const cwd = flags.cwd ?? process.cwd();
  let done;
  let lines;
  if (command === 'install') {
    done = install(cwd);
    lines = [`The toolkit's git hooks (the push guard and the commit message check) are installed in ${done.folder}.`];
    if (done.chained) lines.push('A hook that was there runs after the toolkit\'s, as <name>.before-devkit.');
  } else if (command === 'status') {
    done = hookStatus(cwd);
    lines = [SAID[done.state](done)];
    if (done.chained && done.state !== 'another pre-push') lines.push('An earlier hook runs after the toolkit\'s, as <name>.before-devkit.');
  } else {
    done = remove(cwd);
    lines = [done.removed ? `The toolkit's git hooks are removed from ${done.folder}.` : `There was no toolkit hook in ${done.folder} to remove.`];
    if (done.restored) lines.push('The earlier hook is back in its place.');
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
