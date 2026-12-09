#!/usr/bin/env node
// The push guard: a PreToolUse hook on Bash and PowerShell. In a managed
// project only the session holding the release manager role may push the live
// branches (main and production), merge a pull request, or run the project's
// guarded commands.
// Usage (as a hook, the hook's JSON on stdin): node guard.mjs --data <dir>
// A deny writes the reason to stderr and exits 2. Any error exits 0: the
// guard never stops work by breaking.

import { isMain } from '../scripts/lib/main.mjs';
import { readRole } from '../scripts/lib/role.mjs';
import { run } from '../scripts/lib/run.mjs';
import { SettingsError, readSettings } from '../scripts/lib/settings.mjs';

/** @typedef {import('../scripts/lib/settings.mjs').Settings} Settings */
/** @typedef {import('../scripts/lib/role.mjs').Role} Role */
/** @typedef {'bash' | 'powershell'} Shell */

// Reading a command line
//
// The command is cut into segments at the shell's separators (&& || ; | &,
// newlines, parentheses, and braces that stand as a block of their own) and
// each segment into words, with quotes removed. A segment's command starts
// after any `VAR=value` words, a PowerShell assignment (`$out =`,
// `[string]$out =`, `$out +=`), and prefix programs (sudo, env, time, nohup,
// command, exec, nice, timeout, wsl, and shell words such as `do` and `then`).
// It pushes when that command is git (`git`, `git.exe`, or a path ending in
// either) and the first word after git's own options is `push`; it merges a
// pull request when it is gh and its first two words after gh's options are
// `pr merge`; and it runs a guarded command when its words begin with it.
//
// - Each shell quotes its own way. Bash: `\` escapes the next character
//   outside quotes and `$ \` " \` inside double quotes; backticks are command
//   substitutions. PowerShell: the backtick escapes the next character outside
//   single quotes; `\` is literal; `''` inside single quotes and `""` inside
//   double quotes stand for the quote itself.
// - Braces: in bash a `{` inside a word (`HEAD@{1}`, `${x}`) is part of the
//   word, and so is its `}`; otherwise a brace breaks a segment only when it
//   is a word of its own (`{ git push; }`, not `{}` or `{#}`). In PowerShell a
//   `{` stays in the word only after `@` or `$` (`@{`, `${`, `HEAD@{1}`);
//   anywhere else, `%{` and `ForEach-Object{` included, it opens a script
//   block and its `}` closes it. Braces never close a $(...).
// - Outside quotes, a `#` at the start of a word starts a comment that runs to
//   the end of its line.
// - Quoted text, and a PowerShell here-string (@'...'@, @"..."@), is one word
//   of data and never splits a segment, so `echo "git push"` holds no push.
// - A bash heredoc body (<<EOF, <<'EOF', <<"EOF", <<-EOF up to the closing
//   word) is data and is dropped, unless the heredoc feeds a shell
//   (`bash <<EOF`): then the body is read as commands. `<<<` is a here-string,
//   not a heredoc.
// - A command substitution, $(...) or bash's `...`, is read as a command in
//   its own right, also inside `${...}`. In the outer command it is one opaque
//   word; a push whose refspec holds one, or a `$` variable, counts as every
//   branch.
// - Text handed to another shell is read as a command in its own right, by
//   that shell's rules: `sh|bash|zsh -c "..."`, `eval ...` and
//   `cmd /c|/k|//c|//k ...` by bash's; `pwsh|powershell -Command|-c "..."`,
//   powershell's first plain word after its options (not after -File), `iex`
//   and `Invoke-Expression` by PowerShell's. Its pushes, merges and guarded
//   commands count.
// - xargs adds words of its own, so the command after its options is read as
//   a command start: a git push there counts as every branch.
// - A net under all of this: every later word of a segment is also tried as a
//   command start, so git push, gh pr merge or a guarded command anywhere in a
//   segment's words counts, unless the segment's program only prints or
//   searches text (echo, Write-Host, grep, Select-String, cat, ...; see
//   PRINTS_OR_SEARCHES). So an unknown wrapper (`winpty git push origin main`,
//   `npx gh pr merge 12`) stops by default: no list of wrappers can be
//   complete, and a missed wrapper would let a push through silently, while a
//   wrongly stopped command says why and what to do.
// - A command that cannot be read counts as pushing every branch when its text
//   holds both "git" and "push": unbalanced quotes, or an unclosed $(, `
//   or heredoc. So does handed text that cannot be read and holds the words
//   git and push. Erring toward stopping is right: the deny message tells the
//   session what to do instead.
//
// Known gaps, left as they are: brace expansion (`git push origin
// {main,feat/1-x}`); a git alias for push; `git --config-env`; `Start-Process
// git`; a `GIT_DIR=` prefix pointing git at another checkout; a hook run from
// a folder outside the project; and with push.default=matching a bare push
// updates more than the current branch, which the guard does not see.

const SEPARATORS = ['&&', '||', ';', '|', '&'];
const SPACE = new Set([' ', '\t', '\r']);
/** Inside bash double quotes a backslash escapes only these; elsewhere it is kept. */
const ESCAPED_IN_DOUBLE = new Set(['$', '`', '"', '\\', '\n']);
/** Characters that end a heredoc's closing word. */
const ENDS_HEREDOC_WORD = /[\s;&|()<>]/;
/** Stands in for a command substitution inside a word. */
const OPAQUE = '\u0000';

/** The last part of a path, lower case, without `.exe`. */
const programName = (word) => word.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');

const isGit = (word) => programName(word) === 'git';

/** Shells: a heredoc that feeds one is read as commands. */
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish', 'cmd', 'powershell', 'pwsh', 'wsl']);

/**
 * Cut a command into segments of words. Substitutions and shell-fed heredocs
 * add their own segments. `sure` is false when some part could not be read.
 * @param {string} text
 * @param {Shell} shell
 * @returns {{ segments: string[][], sure: boolean }}
 */
function readCommand(text, shell) {
  const bash = shell !== 'powershell';
  const segments = [];
  let sure = true;
  /** Set when text handed to another shell cannot be read and holds the words git and push. */
  let handedPush = false;

  const readInner = (inner) => {
    const read = readCommand(inner, shell);
    segments.push(...read.segments);
    if (!read.sure) sure = false;
    if (read.handedPush) handedPush = true;
  };

  /** A segment that hands text to another shell to run: read that text too, by that shell's rules. */
  const readHandedText = (words) => {
    const handed = handedText(words);
    if (!handed) return;
    const read = readCommand(handed.text, handed.shell);
    segments.push(...read.segments);
    if (read.handedPush || (!read.sure && holdsGitPushWords(handed.text))) handedPush = true;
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
    /** Braces opened inside the current word, such as `HEAD@{1}` or `${x}`: their `}` is part of the word. */
    let wordBraces = 0;
    /** PowerShell script blocks open: their `}` breaks a segment. */
    let blocks = 0;
    /** @type {{ end: string, tabs: boolean, words: string[] }[]} heredocs whose bodies start at the next newline */
    const heredocs = [];

    const endWord = () => {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
      wordBraces = 0;
    };
    const endSegment = () => {
      endWord();
      if (words.length) {
        segments.push(words);
        readHandedText(words);
      }
      words = [];
    };
    /** Whether a bash brace at `i` is a word of its own: a group's `{` or `}`. */
    const standsAlone = (i) => i + 1 >= text.length || /[\s;&|()<>]/.test(text[i + 1]);

    /** A $(...) or bash `...` at `i`: read it, leave an opaque word. Returns its last index. */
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

    /** The escaped character after `i`, added to the word. Returns its index. */
    const escape = (i) => {
      if (i + 1 < text.length) word += text[i + 1];
      inWord = true;
      return i + 1;
    };

    let i = start;
    for (; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (quote === "'") {
        if (ch !== "'") word += ch;
        else if (!bash && next === "'") word += text[++i];
        else quote = null;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') {
          if (!bash && next === '"') word += text[++i];
          else quote = null;
        } else if (bash && ch === '\\' && ESCAPED_IN_DOUBLE.has(next)) word += text[++i];
        else if (!bash && ch === '`') i = escape(i);
        else if ((bash && ch === '`') || (ch === '$' && next === '(')) i = substitute(i);
        else word += ch;
        continue;
      }

      if (bash && ch === '\\') {
        if (next === '\n') i++;
        else i = escape(i);
      } else if (!bash && ch === '`') {
        if (next === '\n') i++;
        else if (next === '\r' && text[i + 2] === '\n') i += 2;
        else i = escape(i);
      } else if ((bash && ch === '`') || (ch === '$' && next === '(')) {
        i = substitute(i);
      } else if (ch === '{' && inWord && (bash || /[@$]$/.test(word))) {
        word += ch;
        wordBraces++;
      } else if (ch === '}' && wordBraces > 0) {
        word += ch;
        wordBraces--;
      } else if (ch === '{' && (!bash || standsAlone(i))) {
        endSegment();
        blocks++;
      } else if (ch === '}' && (bash ? standsAlone(i) && !inWord : blocks > 0)) {
        endSegment();
        blocks = Math.max(0, blocks - 1);
      } else if (ch === '#' && !inWord) {
        const newline = text.indexOf('\n', i);
        i = (newline === -1 ? text.length : newline) - 1;
      } else if (ch === "'" || ch === '"') {
        quote = ch;
        inWord = true;
      } else if (!bash && ch === '@' && (next === "'" || next === '"') && /^[ \t]*\r?\n/.test(text.slice(i + 2))) {
        i = hereString(i);
      } else if (bash && text.startsWith('<<<', i)) {
        endWord();
        i += 2;
      } else if (bash && ch === '<' && next === '<') {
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
  return { segments, sure, handedPush };
}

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

/** gh's own options that take the next word as their value. */
const GH_OPTIONS_WITH_VALUE = new Set(['-R', '--repo']);

/** xargs options that take the next word as their value. */
const XARGS_OPTIONS_WITH_VALUE = new Set(['-I', '-L', '-n', '-P', '-s', '-d', '-E', '-a']);

/**
 * Programs that run the command after them, with their options that take a
 * value and the number of their own words that follow those options.
 * @type {Record<string, { withValue: Set<string>, words: number }>}
 */
const PREFIXES = {
  sudo: { withValue: new Set(['-u', '-g', '-C', '-D', '-h', '-p', '-r', '-t', '-U']), words: 0 },
  env: { withValue: new Set(['-u', '-C', '-S']), words: 0 },
  time: { withValue: new Set(['-f', '-o']), words: 0 },
  nohup: { withValue: new Set(), words: 0 },
  command: { withValue: new Set(), words: 0 },
  exec: { withValue: new Set(['-a']), words: 0 },
  nice: { withValue: new Set(['-n']), words: 0 },
  timeout: { withValue: new Set(['-k', '-s']), words: 1 },
  wsl: { withValue: new Set(['-d', '--distribution', '-u', '--user', '--cd']), words: 0 },
  // shell words that come before a command
  ...Object.fromEntries(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!'].map((w) => [w, { withValue: new Set(), words: 0 }])),
};
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/** A PowerShell type such as `[string]`, and a variable that may follow one: `$out`, `[string]$out`. */
const TYPE = /^\[[^\]]+\]$/;
const VARIABLE = /^(\[[^\]]+\])*\$[\w:]+$/;
/** PowerShell's assignment operators. */
const ASSIGNMENT_OPERATOR = /^([-+*/%]|\?\?)?=$/;

/**
 * Where the command proper starts: after `VAR=value` words and prefix
 * programs such as `sudo`, `env` and `nohup`, with their options.
 * @param {string[]} words
 * @returns {number}
 */
function commandStart(words) {
  let i = 0;
  for (;;) {
    while (i < words.length && ASSIGNMENT.test(words[i])) i++;
    let variable = i;
    while (variable < words.length && TYPE.test(words[variable])) variable++;
    if (VARIABLE.test(words[variable] ?? '') && ASSIGNMENT_OPERATOR.test(words[variable + 1] ?? '')) {
      i = variable + 2;
      continue;
    }
    const prefix = i < words.length ? PREFIXES[programName(words[i])] : undefined;
    if (!prefix) return i;
    i++;
    while (i < words.length && words[i].startsWith('-')) i += prefix.withValue.has(words[i]) ? 2 : 1;
    i += prefix.words;
  }
}

/**
 * The commands a segment runs: the one at its start, and the one xargs runs.
 * @param {string[]} words
 * @returns {{ words: string[], viaXargs: boolean }[]}
 */
function commandsIn(words) {
  const command = words.slice(commandStart(words));
  const commands = [{ words: command, viaXargs: false }];
  if (command.length && programName(command[0]) === 'xargs') {
    let i = 1;
    while (i < command.length && command[i].startsWith('-')) i += XARGS_OPTIONS_WITH_VALUE.has(command[i]) ? 2 : 1;
    const inner = command.slice(i);
    commands.push({ words: inner.slice(commandStart(inner)), viaXargs: true });
  }
  return commands;
}

/** powershell options that take the next word as their value. */
const POWERSHELL_OPTIONS_WITH_VALUE = new Set(['-executionpolicy', '-ep', '-ex', '-windowstyle', '-w', '-outputformat',
  '-of', '-inputformat', '-if', '-configurationname', '-workingdirectory', '-wd', '-version', '-psconsolefile',
  '-settingsfile', '-custompipename']);

/**
 * powershell with no -Command runs its first plain word, and the words after
 * it, as a command. With -File or -EncodedCommand it runs no text we can read.
 * @param {string[]} rest  the words after powershell
 * @returns {string[] | null}
 */
function powershellPlainWords(rest) {
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i].toLowerCase();
    if (/^-(f|file|e|ec|encodedcommand)$/.test(word)) return null;
    if (!word.startsWith('-')) return rest.slice(i);
    if (POWERSHELL_OPTIONS_WITH_VALUE.has(word)) i++;
  }
  return null;
}

/** Shells that run the text after `-c`. */
const POSIX_SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

/**
 * The text a segment hands to another shell to run, and that shell's rules:
 * `bash -c "..."`, `eval ...`, `cmd /c ...` (bash rules); `pwsh -Command ...`,
 * `iex ...`, `Invoke-Expression ...` (PowerShell rules).
 * @param {string[]} words
 * @returns {{ text: string, shell: Shell } | null}
 */
function handedText(words) {
  const at = commandStart(words);
  if (at >= words.length) return null;
  const program = programName(words[at]);
  const rest = words.slice(at + 1);
  const after = (pattern) => {
    const flag = rest.findIndex((w) => pattern.test(w));
    return flag === -1 || flag + 1 >= rest.length ? null : rest.slice(flag + 1);
  };
  let handed = null;
  let shell = 'bash';
  if (POSIX_SHELLS.has(program)) {
    const text = after(/^-[A-Za-z]*c[A-Za-z]*$/);
    handed = text && text.slice(0, 1);
  } else if (program === 'eval') {
    handed = rest;
  } else if (program === 'cmd') {
    handed = after(/^\/\/?[ck]$/i);
  } else if (program === 'pwsh' || program === 'powershell') {
    handed = after(/^-(c|command)$/i) ?? powershellPlainWords(rest);
    shell = 'powershell';
  } else if (program === 'iex' || program === 'invoke-expression') {
    handed = rest.filter((w) => !/^-command$/i.test(w));
    shell = 'powershell';
  }
  return handed && handed.length ? { text: handed.join(' '), shell } : null;
}

/**
 * The arguments after `push` when the command runs `git push`, else null.
 * `elsewhere` is true when git is pointed at another checkout.
 * @param {string[]} command  words starting at the program
 * @returns {{ args: string[], elsewhere: boolean } | null}
 */
function gitPushIn(command) {
  if (!command.length || !isGit(command[0])) return null;
  let i = 1;
  let elsewhere = false;
  while (i < command.length && command[i].startsWith('-')) {
    if (GIT_OPTIONS_ELSEWHERE.test(command[i])) elsewhere = true;
    i += GIT_OPTIONS_WITH_VALUE.has(command[i]) ? 2 : 1;
  }
  return command[i] === 'push' ? { args: command.slice(i + 1), elsewhere } : null;
}

/**
 * Whether the command runs `gh pr merge`.
 * @param {string[]} command  words starting at the program
 * @returns {boolean}
 */
function mergesPullRequest(command) {
  if (!command.length || programName(command[0]) !== 'gh') return false;
  const subcommand = [];
  for (let i = 1; i < command.length && subcommand.length < 2; i++) {
    if (!command[i].startsWith('-')) subcommand.push(command[i]);
    else if (GH_OPTIONS_WITH_VALUE.has(command[i])) i++;
  }
  return subcommand[0] === 'pr' && subcommand[1] === 'merge';
}

/**
 * Whether the command is the guarded command, word by word.
 * @param {string[]} command  words starting at the program
 * @param {string} guarded  like `npm run release`
 * @returns {boolean}
 */
function startsWithCommand(command, guarded) {
  return guarded.trim().split(/\s+/).every((word, i) => command[i] === word);
}

/** Whether text holds the words git (or a path to it) and push. */
function holdsGitPushWords(text) {
  const tokens = text.split(/[\s;&|(){}'"`]+/);
  return tokens.some(isGit) && tokens.includes('push');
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

/** Programs that only print or search text: the net does not look inside their words. */
const PRINTS_OR_SEARCHES = new Set(['echo', 'printf', 'write-host', 'write-output', 'write-verbose', 'write-debug',
  'grep', 'egrep', 'fgrep', 'rg', 'findstr', 'select-string', 'cat', 'type', 'get-content', 'man', 'help']);

/**
 * The net under the structured reading: every later word of a segment as a
 * possible command start, so `winpty git push origin main` is read like
 * `git push origin main`. Nothing, when the segment's program only prints or
 * searches text.
 * @param {string[]} words
 * @returns {string[][]}
 */
function commandsAnywhere(words) {
  const start = commandStart(words);
  if (start < words.length && PRINTS_OR_SEARCHES.has(programName(words[start]))) return [];
  return words.slice(1).map((_, i) => words.slice(i + 1));
}

const holdsGitPush = (text) => /git/i.test(text) && /push/i.test(text);

/**
 * @param {{ segments: string[][], sure: boolean, handedPush: boolean }} read
 * @param {string} command
 * @param {string} currentBranch
 * @returns {string[] | 'all'}
 */
function targetsOfRead({ segments, sure, handedPush }, command, currentBranch) {
  if (handedPush || (!sure && holdsGitPush(command))) return 'all';

  const targets = [];
  let moved = false;
  for (const words of segments) {
    const runs = [...commandsIn(words), ...commandsAnywhere(words).map((run) => ({ words: run, viaXargs: false, net: true }))];
    for (const { words: run, viaXargs, net } of runs) {
      if (!net && run.length && CHANGES_FOLDER.has(run[0].toLowerCase())) moved = true;
      const push = gitPushIn(run);
      if (!push) continue;
      // xargs adds words of its own, so its push cannot be read.
      if (viaXargs) return 'all';
      // After a cd, or with git -C, a push with no refspec updates some other checkout's branch.
      const branch = moved || push.elsewhere ? '' : currentBranch;
      const found = targetsOfPush(push.args, branch);
      if (found === 'all') return 'all';
      targets.push(...found);
    }
  }
  return targets;
}

/**
 * The branch names a `git push` in the command would update; `[]` when it
 * holds no push; 'all' when it pushes every branch or cannot be read.
 * @param {string} command
 * @param {string} currentBranch  the checkout's branch; '' when unknown
 * @param {{ shell?: Shell }} [options]  the shell that runs the command; bash by default
 * @returns {string[] | 'all'}
 */
export function pushTargets(command, currentBranch, { shell = 'bash' } = {}) {
  return targetsOfRead(readCommand(command, shell), command, currentBranch);
}

/**
 * Whether the command may run.
 * @param {{ command: string, sessionId: string, settings: Settings | null, role: Role | null,
 *   currentBranch: string, shell?: Shell }} input
 * @returns {{ allow: boolean, reason?: string }}
 */
export function decide({ command, sessionId, settings, role, currentBranch, shell = 'bash' }) {
  if (!settings || settings.level === 'basics') return { allow: true };
  if (role && sessionId && role.sessionId === sessionId) return { allow: true };

  const read = readCommand(command, shell);
  const live = [settings.branches.main, settings.branches.production].filter(Boolean);
  const targets = targetsOfRead(read, command, currentBranch);
  const pushesLive = targets === 'all' || targets.some((target) => live.includes(target));
  const commands = read.segments.flatMap((words) => [...commandsIn(words).map((c) => c.words), ...commandsAnywhere(words)]);
  const merges = commands.some(mergesPullRequest);
  const runsGuarded = commands.some((run) => settings.guard.commands.some((guarded) => startsWithCommand(run, guarded)));
  if (!pushesLive && !merges && !runsGuarded) return { allow: true };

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
  const shell = input.tool_name === 'PowerShell' ? 'powershell' : 'bash';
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
    command, sessionId: String(input.session_id ?? ''), settings, role: readRole(data, settings.repo),
    currentBranch, shell,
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
