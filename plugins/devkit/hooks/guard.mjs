#!/usr/bin/env node
// The push guard: a PreToolUse hook on Bash and PowerShell. In a managed
// project only the session holding the release manager role may push the live
// branches (main and production) or run the project's guarded commands.
// Usage (as a hook, the hook's JSON on stdin): node guard.mjs --data <dir>
// A deny writes the reason to stderr and exits 2. Any error exits 0: the
// guard never stops work by breaking.

import { isMain } from '../scripts/lib/main.mjs';
import { readRole } from '../scripts/lib/role.mjs';
import { run } from '../scripts/lib/run.mjs';
import { SettingsError, readSettings } from '../scripts/lib/settings.mjs';

/** @typedef {import('../scripts/lib/settings.mjs').Settings} Settings */
/** @typedef {import('../scripts/lib/role.mjs').Role} Role */

// Reading a command line
//
// The command is cut into segments at the shell's separators (&& || ; | &,
// newlines and parentheses) and each segment into words, with quotes removed.
// Quoted text is one word and never splits a segment, so `echo "git push"`
// holds no push. A segment pushes when one of its words runs git (`git`,
// `git.exe`, or a path ending in either) and the first word after git's own
// options is `push`.
//
// A command that cannot be read with confidence counts as pushing every
// branch when it holds both "git" and "push": unbalanced quotes, `$(...)`,
// backticks, or a segment that hands text to another shell or to eval
// (`sh -c "..."`, `eval`, `Invoke-Expression`). Erring toward stopping is
// right: the deny message tells the session what to do instead.

const SEPARATORS = ['&&', '||', ';', '|', '&', '\n', '(', ')'];
const SPACE = new Set([' ', '\t', '\r']);
/** Inside double quotes a backslash escapes only these; elsewhere it is kept. */
const ESCAPED_IN_DOUBLE = new Set(['$', '`', '"', '\\', '\n']);

/**
 * @param {string} command
 * @returns {{ segments: string[][], sure: boolean }}
 */
function tokenize(command) {
  const segments = [];
  let words = [];
  let word = '';
  let inWord = false;
  let quote = null;
  let sure = true;

  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      else word += ch;
      continue;
    }
    if (ch === '`' || (ch === '$' && command[i + 1] === '(')) sure = false;
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === '\\' && ESCAPED_IN_DOUBLE.has(command[i + 1])) word += command[++i];
      else word += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      inWord = true;
      continue;
    }
    if (ch === '\\' && command[i + 1] === '\n') {
      i++;
      continue;
    }
    if (SPACE.has(ch)) {
      endWord();
      continue;
    }
    const separator = SEPARATORS.find((s) => command.startsWith(s, i));
    if (separator) {
      endSegment();
      i += separator.length - 1;
      continue;
    }
    word += ch;
    inWord = true;
  }
  if (quote) sure = false;
  endSegment();
  return { segments, sure };
}

/** The last part of a path, lower case, without `.exe`. */
const programName = (word) => word.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');

const isGit = (word) => programName(word) === 'git';

/** Words that hand their text to another shell to run. */
const RUNS_TEXT = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'cmd', 'powershell', 'pwsh', 'wsl',
  'eval', 'iex', 'invoke-expression']);

/** Words that change the folder later segments run in. */
const CHANGES_FOLDER = new Set(['cd', 'pushd', 'popd', 'chdir', 'set-location', 'sl']);

/** git's own options that take the next word as their value. */
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
/** git options that point it at another checkout. */
const GIT_OPTIONS_ELSEWHERE = /^(-C|--git-dir|--work-tree)(=|$)/;

/** `git push` options that take the next word as their value. */
const PUSH_OPTIONS_WITH_VALUE = new Set(['--repo', '-o', '--push-option', '--receive-pack', '--exec']);
/** `git push` options that push every branch. */
const PUSH_EVERYTHING = new Set(['--all', '--mirror', '--branches']);

/**
 * The arguments after `push` when the segment runs `git push`, else null.
 * `elsewhere` is true when git is pointed at another checkout.
 * @param {string[]} words
 * @returns {{ args: string[], elsewhere: boolean } | null}
 */
function gitPushIn(words) {
  for (let at = 0; at < words.length; at++) {
    if (!isGit(words[at])) continue;
    let i = at + 1;
    let elsewhere = false;
    while (i < words.length && words[i].startsWith('-')) {
      if (GIT_OPTIONS_ELSEWHERE.test(words[i])) elsewhere = true;
      i += GIT_OPTIONS_WITH_VALUE.has(words[i]) ? 2 : 1;
    }
    if (words[i] === 'push') return { args: words.slice(i + 1), elsewhere };
  }
  return null;
}

/**
 * The branch a refspec updates: `a:b` updates `b`, `a` updates `a`, `HEAD`
 * the current branch; a leading `+` and `refs/heads/` are dropped.
 * @returns {string | 'all'}
 */
function refspecTarget(refspec, currentBranch) {
  const spec = refspec.replace(/^\+/, '');
  const colon = spec.indexOf(':');
  let target = colon === -1 ? spec : spec.slice(colon + 1) || spec.slice(0, colon);
  if (target === 'HEAD' || target === '@') return currentBranch || 'all';
  if (target.includes('*')) return 'all';
  target = target.replace(/^refs\/heads\//, '');
  return target;
}

/** A redirection such as `2>`, `>out.txt`, `*>` or `<in`. */
const REDIRECTION = /^(\d+|&|\*)?[<>]/;
/** A redirection whose file is the next word. */
const REDIRECTION_ALONE = /^(\d+|&|\*)?[<>]+&?$/;

/**
 * @param {string[]} args  the words after `push`
 * @param {string} currentBranch  '' when unknown
 * @returns {string[] | 'all'}
 */
function targetsOfPush(args, currentBranch) {
  const positionals = [];
  let optionsEnded = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (REDIRECTION.test(arg)) {
      if (REDIRECTION_ALONE.test(arg)) i++;
    } else if (!optionsEnded && arg === '--') {
      optionsEnded = true;
    } else if (!optionsEnded && arg.startsWith('-')) {
      if (PUSH_EVERYTHING.has(arg)) return 'all';
      if (PUSH_OPTIONS_WITH_VALUE.has(arg)) i++;
    } else {
      positionals.push(arg);
    }
  }
  const refspecs = positionals.slice(1);
  if (refspecs.length === 0) return currentBranch ? [currentBranch] : 'all';
  const targets = [];
  for (const refspec of refspecs) {
    const target = refspecTarget(refspec, currentBranch);
    if (target === 'all') return 'all';
    targets.push(target);
  }
  return targets;
}

const holdsGitPush = (text) => /git/i.test(text) && /push/i.test(text);

/**
 * The branch names a `git push` in the command would update; `[]` when it
 * holds no push; 'all' when it pushes every branch or cannot be read.
 * @param {string} command
 * @param {string} currentBranch  the checkout's branch; '' when unknown
 * @returns {string[] | 'all'}
 */
export function pushTargets(command, currentBranch) {
  const { segments, sure } = tokenize(command);
  if (!sure && holdsGitPush(command)) return 'all';

  const targets = [];
  let moved = false;
  for (const words of segments) {
    if (words.some((w) => RUNS_TEXT.has(programName(w))) && holdsGitPush(words.join(' '))) return 'all';
    if (CHANGES_FOLDER.has(words[0].toLowerCase())) moved = true;
    const push = gitPushIn(words);
    if (!push) continue;
    // After a cd, or with git -C, a push with no refspec updates some other checkout's branch.
    const branch = moved || push.elsewhere ? '' : currentBranch;
    const found = targetsOfPush(push.args, branch);
    if (found === 'all') return 'all';
    targets.push(...found);
  }
  return targets;
}

/**
 * Whether the command may run.
 * @param {{ command: string, sessionId: string, settings: Settings | null, role: Role | null, currentBranch: string }} input
 * @returns {{ allow: boolean, reason?: string }}
 */
export function decide({ command, sessionId, settings, role, currentBranch }) {
  if (!settings || settings.level === 'basics') return { allow: true };
  if (role && sessionId && role.sessionId === sessionId) return { allow: true };

  const live = [settings.branches.main, settings.branches.production].filter(Boolean);
  const targets = pushTargets(command, currentBranch);
  const pushesLive = targets === 'all' || targets.some((target) => live.includes(target));
  const runsGuarded = settings.guard.commands.some((guarded) => command.includes(guarded));
  if (!pushesLive && !runsGuarded) return { allow: true };

  const reason = role
    ? `Only the release manager ships here: "${role.title}" has held the role since ${role.since}. `
      + 'Hand your branch over with /devkit:hand-over. If this session is the release manager, retake the role with /devkit:release-manager.'
    : `No session holds the release manager role for ${settings.project}. Ask Jason which session ships before pushing.`;
  return { allow: false, reason };
}

async function readStdin() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main(argv) {
  const dataAt = argv.indexOf('--data');
  const data = dataAt === -1 ? undefined : argv[dataAt + 1];
  if (!data) return;

  const input = JSON.parse(await readStdin());
  if (input?.tool_name !== 'Bash' && input?.tool_name !== 'PowerShell') return;
  const command = input.tool_input?.command;
  if (typeof command !== 'string') return;
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd();

  const project = run('git', ['rev-parse', '--show-toplevel'], { cwd });
  let settings;
  try {
    settings = readSettings(project);
  } catch (err) {
    if (err instanceof SettingsError && err.code === 'missing') return;
    throw err;
  }
  if (settings.level === 'basics') return;

  let currentBranch = '';
  try {
    currentBranch = run('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd });
  } catch {
    // detached HEAD: the branch is unknown
  }

  const verdict = decide({
    command, sessionId: String(input.session_id ?? ''), settings, role: readRole(data, settings.repo), currentBranch,
  });
  if (!verdict.allow) {
    process.stderr.write(`${verdict.reason}\n`);
    process.exitCode = 2;
  }
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 0;
  });
}
