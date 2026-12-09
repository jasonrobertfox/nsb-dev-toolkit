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
// A segment pushes when one of its words runs git (`git`, `git.exe`, or a path
// ending in either) and the first word after git's own options is `push`.
//
// - Quoted text, and a PowerShell here-string (@'...'@, @"..."@), is one word
//   of data and never splits a segment, so `echo "git push"` holds no push.
// - A heredoc body (<<EOF, <<'EOF', <<"EOF", <<-EOF up to the closing word) is
//   data and is dropped, unless the heredoc feeds a shell (`bash <<EOF`): then
//   the body is read as commands.
// - A command substitution, $(...) or `...`, is read as a command in its own
//   right and its pushes count. In the outer command it is one opaque word; a
//   push whose refspec holds one, or a `$` variable, counts as every branch.
// - A command that cannot be read counts as pushing every branch when its text
//   holds both "git" and "push": unbalanced quotes, or an unclosed $(, `
//   or heredoc. So does a segment that hands text to something else to run
//   (`sh -c`, `pwsh -Command`, `cmd /c`, `eval`, `iex`, `xargs`, ...) when the
//   words it hands over hold both. Erring toward stopping is right: the deny
//   message tells the session what to do instead.
// - Left as they are: a bash backslash escape outside quotes (`ma\in`) is
//   kept literally, since PowerShell paths use backslashes; and with
//   push.default=matching a bare push updates more than the current branch,
//   which the guard does not see.

const SEPARATORS = ['&&', '||', ';', '|', '&'];
const SPACE = new Set([' ', '\t', '\r']);
/** Inside double quotes a backslash escapes only these; elsewhere it is kept. */
const ESCAPED_IN_DOUBLE = new Set(['$', '`', '"', '\\', '\n']);
/** Characters that end a heredoc's closing word. */
const ENDS_HEREDOC_WORD = /[\s;&|()<>]/;
/** Stands in for a command substitution inside a word. */
const OPAQUE = '\u0000';

/** The last part of a path, lower case, without `.exe`. */
const programName = (word) => word.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');

/** Shells: a heredoc that feeds one is read as commands. */
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'cmd', 'powershell', 'pwsh', 'wsl']);
/** Words that hand the words after them to something else to run. */
const RUNS_TEXT = new Set([...SHELLS, 'eval', 'iex', 'invoke-expression', 'xargs']);

/**
 * Cut a command into segments of words. Substitutions and shell-fed heredocs
 * add their own segments. `sure` is false when some part could not be read.
 * @param {string} text
 * @returns {{ segments: string[][], sure: boolean }}
 */
function readCommand(text) {
  const segments = [];
  let sure = true;

  const readInner = (inner) => {
    const read = readCommand(inner);
    segments.push(...read.segments);
    if (!read.sure) sure = false;
  };

  /**
   * Read from `start`; inside a $(...) stop at its closing parenthesis.
   * @returns {number} the index of that parenthesis, or text.length
   */
  function parse(start, inSubstitution) {
    let words = [];
    let word = '';
    let inWord = false;
    let quote = null;
    let depth = 0;
    /** @type {{ end: string, tabs: boolean, words: string[] }[]} heredocs whose bodies start at the next newline */
    const heredocs = [];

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

    /** A $(...) or `...` at `i`: read it, leave an opaque word. Returns its last index. */
    const substitute = (i) => {
      word += OPAQUE;
      inWord = true;
      if (text[i] === '`') {
        let j = i + 1;
        while (j < text.length && text[j] !== '`') j += text[j] === '\\' ? 2 : 1;
        if (j >= text.length) {
          sure = false;
          return text.length;
        }
        readInner(text.slice(i + 1, j));
        return j;
      }
      const end = parse(i + 2, true);
      if (end >= text.length) sure = false;
      return end;
    };

    /** A `<<` at `i`: note the heredoc. Returns the index of its closing word's last character. */
    const startHeredoc = (i) => {
      endWord();
      let j = i + 2;
      const tabs = text[j] === '-';
      if (tabs) j++;
      while (text[j] === ' ' || text[j] === '\t') j++;
      let end = '';
      while (j < text.length && !ENDS_HEREDOC_WORD.test(text[j])) {
        if (text[j] === "'" || text[j] === '"') {
          const close = text.indexOf(text[j], j + 1);
          if (close === -1) {
            sure = false;
            return text.length;
          }
          end += text.slice(j + 1, close);
          j = close + 1;
        } else {
          end += text[j++];
        }
      }
      if (end) heredocs.push({ end, tabs, words });
      else sure = false;
      return j - 1;
    };

    /** The newline at `i` starts the noted heredocs' bodies. Returns the index the last body ends at. */
    const readHeredocBodies = (i) => {
      let at = i;
      for (const heredoc of heredocs) {
        const bodyStart = at + 1;
        let lineStart = bodyStart;
        for (;;) {
          let lineEnd = text.indexOf('\n', lineStart);
          if (lineEnd === -1) lineEnd = text.length;
          let line = text.slice(lineStart, lineEnd).replace(/\r$/, '');
          if (heredoc.tabs) line = line.replace(/^\t+/, '');
          if (line === heredoc.end) {
            if (heredoc.words.some((w) => SHELLS.has(programName(w)))) readInner(text.slice(bodyStart, lineStart));
            at = lineEnd;
            break;
          }
          if (lineEnd >= text.length) {
            sure = false;
            heredocs.length = 0;
            return text.length;
          }
          lineStart = lineEnd + 1;
        }
      }
      heredocs.length = 0;
      return at;
    };

    /** A PowerShell here-string at `i` (`@'` or `@"` ending its line): one word. Returns its last index. */
    const hereString = (i) => {
      const close = `\n${text[i + 1]}@`;
      const bodyStart = text.indexOf('\n', i) + 1;
      const end = text.indexOf(close, bodyStart - 1);
      if (end === -1) {
        sure = false;
        return text.length;
      }
      word += text.slice(bodyStart, end);
      inWord = true;
      return end + close.length - 1;
    };

    let i = start;
    for (; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (quote === "'") {
        if (ch === "'") quote = null;
        else word += ch;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') quote = null;
        else if (ch === '\\' && ESCAPED_IN_DOUBLE.has(next)) word += text[++i];
        else if (ch === '`' || (ch === '$' && next === '(')) i = substitute(i);
        else word += ch;
        continue;
      }
      if (ch === '`' || (ch === '$' && next === '(')) {
        i = substitute(i);
      } else if (ch === "'" || ch === '"') {
        quote = ch;
        inWord = true;
      } else if (ch === '@' && (next === "'" || next === '"') && /^[ \t]*\r?\n/.test(text.slice(i + 2))) {
        i = hereString(i);
      } else if (ch === '\\' && next === '\n') {
        i++;
      } else if (ch === '<' && next === '<' && text[i + 2] !== '<') {
        i = startHeredoc(i);
      } else if (ch === '\n') {
        i = readHeredocBodies(i);
        endSegment();
      } else if (SPACE.has(ch)) {
        endWord();
      } else if (ch === '(') {
        depth++;
        endSegment();
      } else if (ch === ')') {
        endSegment();
        if (inSubstitution && depth === 0) break;
        depth = Math.max(0, depth - 1);
      } else {
        const separator = SEPARATORS.find((s) => text.startsWith(s, i));
        if (separator) {
          endSegment();
          i += separator.length - 1;
        } else {
          word += ch;
          inWord = true;
        }
      }
    }
    if (quote || heredocs.length) sure = false;
    endSegment();
    return Math.min(i, text.length);
  }

  parse(0, false);
  return { segments, sure };
}

const isGit = (word) => programName(word) === 'git';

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
 * the current branch; a leading `+` and `refs/heads/` are dropped. A target
 * with a `*`, a `$` variable or a command substitution in it counts as every
 * branch.
 * @returns {string | 'all'}
 */
function refspecTarget(refspec, currentBranch) {
  const spec = refspec.replace(/^\+/, '');
  const colon = spec.indexOf(':');
  let target = colon === -1 ? spec : spec.slice(colon + 1) || spec.slice(0, colon);
  if (target === 'HEAD' || target === '@') return currentBranch || 'all';
  if (/[*$]/.test(target) || target.includes(OPAQUE)) return 'all';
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
  const { segments, sure } = readCommand(command);
  if (!sure && holdsGitPush(command)) return 'all';

  const targets = [];
  let moved = false;
  for (const words of segments) {
    const runner = words.findIndex((w) => RUNS_TEXT.has(programName(w)));
    if (runner !== -1 && holdsGitPush(words.slice(runner + 1).join(' '))) return 'all';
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
