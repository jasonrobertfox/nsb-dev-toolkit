#!/usr/bin/env node
// The push guard: a PreToolUse hook on Bash and PowerShell. In a managed
// project only the session holding the release manager role may push the live
// and integration branches (main, develop and production), merge a pull
// request, or run the project's guarded commands and the toolkit's
// finish.mjs and ship.mjs. A project that works as Architect, builders and
// Integrator (`roles: "split"`, read as managed) has no release role: there
// no session pushes those branches or runs a raw `gh pr merge` or the
// project's guarded commands by hand, and any session runs finish.mjs (which
// merges its own pull request) and ship.mjs (which pushes main). Any agent
// meets the git pre-push hook (pre-push.mjs) as well.
// Usage (as a hook, the hook's JSON on stdin): node guard.mjs --data <dir>
// A deny writes the reason to stderr and exits 2. Any error exits 0: the
// guard never stops work by breaking.

import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { isMain } from '../scripts/lib/main.mjs';
import { projectSettings } from '../scripts/lib/project.mjs';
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
// Judging what was read
//
// - Each push, merge and guarded command is judged by the project of the
//   folder it runs in: the session's own, or the one a `cd`, `pushd`,
//   `Set-Location` or `Push-Location` before it, or its own `git -C`, names.
//   That folder's settings, role holder and branch decide; when the main
//   checkout's settings say managed, they decide for every worktree of the
//   repo, so a worktree made before adoption cannot push main; when both
//   copies say managed, the commands either guards are guarded. A popd or
//   Pop-Location goes back to the folder its pushd left. A folder that cannot
//   be told (a variable, a substitution, `cd -`, a popd with nothing pushed
//   or with an argument, or a cd inside a subshell, a substitution, handed
//   text, a command a pipe starts in either shell, or in bash a command
//   before a pipe, `|&` included, or sent to the background with `&`) is
//   judged as the session's own with its branch unknown, so a push there
//   with no refspec counts as every branch; from a folder that is not
//   managed, nothing is stopped (so a folder that comes down a PowerShell
//   pipe into Set-Location is an accepted gap). In PowerShell a Set-Location
//   before a pipe moves the session and is followed. An `&` in a
//   redirection (`2>&1`, `&>file`) is not a separator.
// - A `git checkout <b>` or `git switch <b>` (also with -b, -B, -c, -C)
//   earlier in the command sets the branch a later push with no refspec, in
//   the same project, is judged by. One whose branch cannot be told (`-`,
//   --detach, a variable) leaves it unknown: every branch. A plain
//   `git checkout <word>` may restore a file instead, so the push is judged
//   as a push of both that word and the branch before.
// - The guarded commands are `guard.commands` and the settings' ship, patch
//   and rollback commands, when set; `npm.cmd`, `npx.cmd`, `pnpm.cmd` and
//   `yarn.cmd` match as npm, npx, pnpm and yarn.
// - The toolkit's finish.mjs and ship.mjs, run with node by any path, are
//   guarded the same way: they push develop and main. They are judged by the
//   project their --cwd names, as a push is by git -C.
// - A settings file that exists but cannot be used stops a push of main,
//   master or production, or one with no refspec, for every session, saying
//   what to fix. A missing settings file allows everything.
//
// Known gaps, left as they are: brace expansion (`git push origin
// {main,feat/1-x}`); a git alias for push; `git --config-env`; `Start-Process
// git`; a `GIT_DIR=` prefix pointing git at another checkout; and with
// push.default=matching a bare push updates more than the current branch,
// which the guard does not see.

const SEPARATORS = ['&&', '||', ';', '|&', '|', '&'];
/** Separators after which, in bash, the next command runs in a pipeline. */
const PIPES = new Set(['|', '|&']);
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
 * A segment that runs apart from the outer command (in parentheses, a
 * substitution, or text handed to another shell) is marked `nested`: a cd
 * there does not move the commands after it.
 * @param {string} text
 * @param {Shell} shell
 * @param {boolean} [nested]  whether the whole text runs apart from the outer command
 * @returns {{ segments: (string[] & { nested?: boolean })[], sure: boolean, handedPush: boolean }}
 */
function readCommand(text, shell, nested = false) {
  const bash = shell !== 'powershell';
  const segments = [];
  let sure = true;
  /** Set when text handed to another shell cannot be read and holds the words git and push. */
  let handedPush = false;

  const readInner = (inner) => {
    const read = readCommand(inner, shell, true);
    segments.push(...read.segments);
    if (!read.sure) sure = false;
    if (read.handedPush) handedPush = true;
  };

  /** A segment that hands text to another shell to run: read that text too, by that shell's rules. */
  const readHandedText = (words) => {
    const handed = handedText(words);
    if (!handed) return;
    const read = readCommand(handed.text, handed.shell, true);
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
    /** The separator that ends the segment being read, and the one before it. */
    let endedBy = null;
    let startedBy = null;
    const endSegment = () => {
      endWord();
      if (words.length) {
        if (nested || inSubstitution || depth > 0) words.nested = true;
        // A command a pipe starts never moves the session, in either shell. In bash the command
        // before a pipe, and one sent to the background, run apart too; in PowerShell the
        // command before a pipe runs in the session, so a Set-Location there moves it.
        if (PIPES.has(startedBy) || (bash && (PIPES.has(endedBy) || endedBy === '&'))) words.apart = true;
        segments.push(words);
        readHandedText(words);
      }
      words = [];
      startedBy = endedBy;
      endedBy = null;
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
        endSegment();
        depth++;
      } else if (ch === ')') {
        endSegment();
        if (inSubstitution && depth === 0) break;
        depth = Math.max(0, depth - 1);
      } else {
        // An `&` in a redirection (`2>&1`, `&>file`, `&>>file`) sends nothing to the background: it is part of the word.
        const redirecting = ch === '&' && next !== '&' && (/[<>]/.test(text[i - 1] ?? '') || next === '>');
        const separator = redirecting ? undefined : SEPARATORS.find((s) => text.startsWith(s, i));
        if (separator) {
          endedBy = separator;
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
const CHANGES_FOLDER = new Set(['cd', 'pushd', 'popd', 'chdir', 'set-location', 'sl', 'push-location', 'pop-location']);
/** Set-Location options that name the folder, and one that takes a value of another kind. */
const LOCATION_PATH = new Set(['-path', '-literalpath', '-lp']);
const LOCATION_OPTIONS_WITH_VALUE = new Set(['-stackname']);

/** git's own options that take the next word as their value. */
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
/** git options that point it at a git folder or work tree the guard does not follow. */
const GIT_OPTIONS_UNFOLLOWED = /^(--git-dir|--work-tree)(=|$)/;

/** `git checkout` and `git switch` options that make a branch, named by the next word. */
const SWITCH_CREATES = new Set(['-b', '-B', '-c', '-C', '--create', '--force-create', '--orphan']);
/** `git switch` options that leave HEAD on no branch. */
const SWITCH_DETACHES = new Set(['--detach', '-d']);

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
 * The folder `dir` names, seen from `base`: a full path, or null when it
 * cannot be told (a variable, a substitution, `-`, or a relative path with
 * no known base). Git Bash's `/c/...` is `C:/...` on Windows.
 * @param {string | null} base  '' when the session's folder is not known
 * @param {string | undefined} dir
 * @returns {string | null}
 */
function folderOf(base, dir) {
  if (!dir || dir === '-' || /[$*?]/.test(dir) || dir.includes(OPAQUE)) return null;
  let path = dir;
  if (path === '~' || /^~[\\/]/.test(path)) path = join(homedir(), path.slice(1));
  else if (process.platform === 'win32' && /^\/[a-z](\/|$)/i.test(path)) path = `${path[1]}:/${path.slice(3)}`;
  if (isAbsolute(path)) return resolve(path);
  return base ? resolve(base, path) : null;
}

/**
 * The folder a cd, pushd or Set-Location moves to; null when it cannot be told.
 * @param {string | null} base
 * @param {string[]} command  words starting at the program
 * @returns {string | null}
 */
function movedTo(base, command) {
  if (['popd', 'pop-location'].includes(programName(command[0]))) return null;
  for (let i = 1; i < command.length; i++) {
    const word = command[i];
    const lower = word.toLowerCase();
    if (LOCATION_PATH.has(lower)) return folderOf(base, command[i + 1]);
    if (LOCATION_OPTIONS_WITH_VALUE.has(lower)) i++;
    else if (REDIRECTION.test(word)) {
      if (REDIRECTION_ALONE.test(word)) i++;
    } else if (word !== '-' && word.startsWith('-')) continue;
    else return folderOf(base, word);
  }
  return null; // a cd with no folder goes home in bash and nowhere in PowerShell: not told
}

/**
 * A git command's folder, its subcommand and the words after it; null when
 * the command is not git. `-C` moves the folder; `--git-dir` and
 * `--work-tree` make it unknown.
 * @param {string[]} command  words starting at the program
 * @param {string | null} folder  the folder the command runs in
 * @returns {{ folder: string | null, sub: string | undefined, args: string[] } | null}
 */
function gitIn(command, folder) {
  if (!command.length || !isGit(command[0])) return null;
  let at = folder;
  let i = 1;
  while (i < command.length && command[i].startsWith('-')) {
    if (command[i] === '-C') at = folderOf(at, command[i + 1]);
    else if (GIT_OPTIONS_UNFOLLOWED.test(command[i])) at = null;
    i += GIT_OPTIONS_WITH_VALUE.has(command[i]) ? 2 : 1;
  }
  return { folder: at, sub: command[i], args: command.slice(i + 1) };
}

/** A branch name as a switch gives it; '' when it cannot be told. */
const branchWord = (word) =>
  (!word || /[$*~^:]/.test(word) || word.includes('@{') || word.includes(OPAQUE) ? '' : word.replace(/^refs\/heads\//, ''));

/**
 * The branch a `git checkout` or `git switch` leaves checked out: its name
 * ('' when it cannot be told) and whether the word may instead be a file, or
 * undefined when the command switches no branch (another subcommand, or a
 * checkout of files). `git checkout <word>` with no create or track flag may
 * restore a file and leave the branch as it was.
 * @param {string | undefined} sub
 * @param {string[]} args
 * @returns {{ name: string, maybeFile: boolean } | undefined}
 */
function switchedTo(sub, args) {
  if (sub !== 'checkout' && sub !== 'switch') return undefined;
  const positionals = [];
  let track = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (REDIRECTION.test(arg)) {
      if (REDIRECTION_ALONE.test(arg)) i++;
    } else if (arg === '--') return undefined; // files follow: no branch is switched
    else if (SWITCH_CREATES.has(arg)) return { name: branchWord(args[i + 1]), maybeFile: false };
    else if (SWITCH_DETACHES.has(arg) || arg === '-') return { name: '', maybeFile: false };
    else if (arg === '-t' || arg === '--track' || arg.startsWith('--track=')) track = true;
    else if (!arg.startsWith('-')) positionals.push(arg);
  }
  if (positionals.length !== 1) return positionals.length && sub === 'switch' ? { name: '', maybeFile: false } : undefined;
  const name = branchWord(positionals[0]);
  return { name: track && name ? name.replace(/^[^/]+\//, '') : name, maybeFile: sub === 'checkout' && !track };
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

/** Script runners whose Windows `.cmd` file is the same program. */
const SCRIPT_RUNNERS = new Set(['npm', 'npx', 'pnpm', 'yarn']);
/** A program word as guarded commands compare it: `npm.cmd` is `npm`. */
const runner = (word) => {
  const name = programName(word ?? '').replace(/\.cmd$/, '');
  return SCRIPT_RUNNERS.has(name) ? name : word;
};

/**
 * Whether the command starts with the guarded command's words, one by one.
 * @param {string[]} command  words starting at the program
 * @param {string[]} guarded  like `npm run release`, as words
 * @returns {boolean}
 */
function startsWithCommand(command, guarded) {
  return guarded.length > 0 && guarded.every((word, i) => (i === 0 ? runner(command[0]) === runner(word) : command[i] === word));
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
 * The project a command runs in: its settings (null when it has none), what
 * is wrong with a settings file that cannot be used, its role holder, its
 * branch ('' when unknown) and its top folder. A cautious place is the
 * session's own, standing in for a folder that cannot be told.
 * `live`, when set, is every live or integration branch named in either copy of the settings.
 * @typedef {{ settings: Settings | null, problem?: string, role: Role | null, currentBranch: string,
 *   root?: string, cautious?: boolean, live?: string[] }} Place
 */

/**
 * Every command a read command runs, in order, with the folder it runs in: a
 * path, '' for the session's folder when that is not known, or null when it
 * cannot be told. A cd, pushd, Set-Location or Push-Location moves the
 * folder for the commands after it, and popd or Pop-Location goes back to
 * the folder its pushd left; one that runs apart (a subshell, a substitution,
 * handed text, or in bash a pipeline or the background) makes it unknown.
 * @param {{ segments: (string[] & { nested?: boolean, apart?: boolean })[] }} read
 * @param {string | undefined} cwd
 * @returns {{ words: string[], folder: string | null, viaXargs: boolean, net: boolean }[]}
 */
function walk({ segments }, cwd) {
  const runs = [];
  let folder = cwd ?? '';
  /** The folders pushd and Push-Location left, for popd and Pop-Location. */
  const stack = [];
  for (const words of segments) {
    for (const { words: command, viaXargs } of commandsIn(words)) {
      if (!command.length) continue;
      if (!viaXargs && CHANGES_FOLDER.has(programName(command[0]))) {
        const program = programName(command[0]);
        if (words.nested || words.apart) folder = null;
        // A popd with an argument (`-n`, `+1`, `-StackName x`) may not go back to the last folder: unknown.
        else if (program === 'popd' || program === 'pop-location') folder = stack.length && command.length === 1 ? stack.pop() : null;
        else {
          if (program === 'pushd' || program === 'push-location') stack.push(folder);
          folder = movedTo(folder, command);
        }
        continue;
      }
      runs.push({ words: command, folder, viaXargs, net: false });
    }
    for (const command of commandsAnywhere(words)) runs.push({ words: command, folder, viaXargs: false, net: true });
  }
  return runs;
}

/**
 * What a read command does, in order: each push with the place it updates and
 * the branches it updates, and each command it runs with its place. A
 * `git checkout` or `git switch` sets the branch a later push with no
 * refspec in the same place is judged by; one whose branch cannot be told
 * makes it unknown, which counts as every branch. A checkout whose word may
 * be a file leaves two possible branches, that word and the one before, and
 * the push is judged as a push of both.
 * @param {ReturnType<typeof readCommand>} read
 * @param {string | undefined} cwd
 * @param {(folder: string | null) => Place} placeOf
 */
function actions(read, cwd, placeOf) {
  const found = [];
  /** For each place, the branches it may be on after the switches so far. */
  const switched = new Map();
  const keyOf = (place, folder) => (place.cautious ? null : place.root ?? (folder === (cwd ?? '') ? '' : folder));
  const branchesAt = (place, key) => (place.problem || key === null ? [''] : switched.get(key) ?? [place.currentBranch]);
  for (const run of walk(read, cwd)) {
    const place = placeOf(run.folder);
    const git = gitIn(run.words, run.folder);
    if (git) {
      const at = git.folder === run.folder ? place : placeOf(git.folder);
      const key = keyOf(at, git.folder);
      const to = run.net || key === null ? undefined : switchedTo(git.sub, git.args);
      if (to !== undefined) switched.set(key, to.maybeFile ? [...new Set([to.name, ...branchesAt(at, key)])] : [to.name]);
      if (git.sub === 'push') {
        let targets = [];
        for (const branch of run.viaXargs ? [] : branchesAt(at, key)) {
          const named = targetsOfPush(git.args, branch);
          if (named === 'all') {
            targets = 'all';
            break;
          }
          targets.push(...named.filter((t) => !targets.includes(t)));
        }
        found.push({ kind: 'push', place: at, targets: run.viaXargs ? 'all' : targets });
      }
    }
    if (runsReleaseScript(run.words)) {
      // finish.mjs and ship.mjs act on the project their --cwd names, not the folder they run in: judged there.
      const at = run.words.indexOf('--cwd');
      const named = at === -1 ? run.folder : folderOf(run.folder, run.words[at + 1]);
      found.push({ kind: 'release', place: named === run.folder ? place : placeOf(named) });
    }
    found.push({ kind: 'run', place, words: run.words, net: run.net });
  }
  return found;
}

/** Whether a read command could not be read and might push. */
const unreadablePush = (read, command) => read.handedPush || (!read.sure && holdsGitPush(command));

/**
 * The branch names a `git push` in the command would update; `[]` when it
 * holds no push; 'all' when it pushes every branch or cannot be read. A push
 * after a cd, or with git -C, updates another checkout's branch: with no
 * refspec it counts as every branch.
 * @param {string} command
 * @param {string} currentBranch  the checkout's branch; '' when unknown
 * @param {{ shell?: Shell }} [options]  the shell that runs the command; bash by default
 * @returns {string[] | 'all'}
 */
export function pushTargets(command, currentBranch, { shell = 'bash' } = {}) {
  const read = readCommand(command, shell);
  if (unreadablePush(read, command)) return 'all';
  const here = { settings: null, role: null, currentBranch };
  const elsewhere = { ...here, currentBranch: '', cautious: true };
  const targets = [];
  for (const action of actions(read, undefined, (folder) => (folder === '' ? here : elsewhere))) {
    if (action.kind !== 'push') continue;
    if (action.targets === 'all') return 'all';
    targets.push(...action.targets);
  }
  return targets;
}

/** Names a push is stopped for when the settings file cannot be read, as a best guess at the live branches. */
const LIVE_NAMES = ['main', 'master', 'develop', 'production'];

/** The live and integration branches a settings file names: main, develop and production. */
const liveIn = (settings) => (settings ? [settings.branches.main, settings.branches.develop, settings.branches.production].filter(Boolean) : []);

/** Whether the session holds the place's release manager role. */
const holdsRole = (place, sessionId) => Boolean(place.role && sessionId && place.role.sessionId === sessionId);

/** Whether the place's project works as Architect, builders and Integrator: it has no release role. */
const isSplit = (place) => place.settings?.roles === 'split';

/**
 * Whether pushes, merges and guarded commands are stopped for this session in
 * this place: in a managed project for every session but the release manager;
 * in a split one, which has no release role, for every session.
 */
const guardedHere = (place, sessionId) => place.settings?.level === 'managed' && (isSplit(place) || !holdsRole(place, sessionId));

/** A list of names as text: `main`, `main or develop`, `main, develop or production`. */
const eitherOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);

/**
 * The reason a session is stopped in a place, for a push, a pull request
 * merge (`merge`) or one of the project's guarded commands (`command`).
 * @param {Place} place
 * @param {'push' | 'merge' | 'command'} [what]
 */
function refusal(place, what = 'push') {
  const { settings, role } = place;
  if (isSplit(place)) {
    const { project } = settings;
    if (what === 'merge') {
      return `In ${project} a pull request is merged with finish.mjs, on Jason's "merge it", never with gh pr merge: `
        + 'finish.mjs checks what the branch brings, then merges it through GitHub.';
    }
    if (what === 'command') return `In ${project} the project's guarded commands run inside ship.mjs, on Jason's yes, never by hand.`;
    return `${project} has no release role: no session pushes ${eitherOf(liveIn(settings))} by hand. `
      + 'A work session merges its own pull request with finish.mjs, on Jason\'s "merge it"; only ship.mjs pushes main. Push your own branch instead.';
  }
  return role
    ? `Only the release manager ships here: "${role.title}" has held the role since ${role.since}. `
      + 'Hand your branch over with /devkit:hand-over. If this session is the release manager, retake the role with /devkit:release-manager.'
    : `No session holds the release manager role for ${settings.project}. Ask Jason which session ships before pushing.`;
}

/**
 * Why a push to `targets` in a place is stopped, or null when it may go.
 * @param {Place} place
 * @param {string[] | 'all'} targets
 * @param {string} sessionId
 * @returns {string | null}
 */
function pushRefusal(place, targets, sessionId) {
  const hits = (names) => targets === 'all' || targets.some((target) => names.includes(target));
  if (place.problem) return hits(LIVE_NAMES) ? `fix .claude/dev-toolkit.json first: ${place.problem}` : null;
  if (!guardedHere(place, sessionId)) return null;
  return hits(place.live ?? liveIn(place.settings)) ? refusal(place) : null;
}

/**
 * A place's guarded commands, each as its steps' words: `guard.commands`,
 * and the ship, patch and rollback commands when set.
 * @param {Settings} settings
 * @returns {string[][][]}
 */
function guardedCommands(settings) {
  const { ship, patch, rollback } = settings.commands ?? {};
  return [...(settings.guard?.commands ?? []), ship, patch, rollback]
    .filter((text) => typeof text === 'string' && text.trim())
    .map((text) => readCommand(text, 'bash').segments.map((words) => commandsIn(words)[0].words).filter((words) => words.length))
    .filter((steps) => steps.length);
}

/** The toolkit's scripts only the release manager runs in a managed project; in a split one any session runs them. */
const RELEASE_SCRIPTS = new Set(['finish.mjs', 'ship.mjs']);

/**
 * Whether a command's words run `finish.mjs` or `ship.mjs` with node: the
 * program is node (any path, `.exe` or not) and any word after it names one
 * of them, by any path (an option of node's may take a value before the script).
 * @param {string[]} words
 * @returns {boolean}
 */
export function runsReleaseScript(words) {
  const name = (word) => word.split(/[\\/]/).pop().toLowerCase();
  if (!words.length || !['node', 'node.exe'].includes(name(words[0]))) return false;
  return words.slice(1).some((word) => RELEASE_SCRIPTS.has(name(word)));
}

/**
 * Whether a command runs one of the place's guarded commands. A guarded
 * command of several steps (`npm run build && npm run deploy`) matches when
 * its steps run one after the other.
 */
function runsGuarded(settings, action, structured) {
  return guardedCommands(settings).some((steps) => {
    if (steps.length === 1) return startsWithCommand(action.words, steps[0]);
    const k = structured.indexOf(action);
    return k !== -1 && steps.every((step, j) => k + j < structured.length && startsWithCommand(structured[k + j].words, step));
  });
}

/**
 * Whether the command may run. Each push, merge and guarded command is
 * judged by the project of the folder it runs in: the session's own, or one
 * named by `cd`, `pushd`, `Set-Location` or `git -C`, read through
 * `lookup`. A folder that cannot be told, or that `lookup` cannot read, is
 * judged as the session's own with its branch unknown. With no `lookup`,
 * every other folder is judged that way.
 * @param {{ command: string, sessionId: string, settings: Settings | null, role: Role | null,
 *   currentBranch: string, shell?: Shell, problem?: string, cwd?: string, here?: Place,
 *   lookup?: (folder: string) => Place | null }} input
 * @returns {{ allow: boolean, reason?: string }}
 */
export function decide({ command, sessionId, settings, role, currentBranch, shell = 'bash', problem, cwd, here: given, lookup }) {
  /** @type {Place} */
  const here = given ?? { settings: settings ?? null, problem, role: role ?? null, currentBranch: currentBranch ?? '' };
  if (!lookup && !here.problem && !guardedHere(here, sessionId)) return { allow: true };

  const cache = new Map();
  const placeOf = (folder) => {
    if (folder === (cwd ?? '')) return here;
    const cautious = { settings: here.settings, problem: here.problem, role: here.role, currentBranch: '', cautious: true, live: here.live };
    // A folder that cannot be told is judged by the session's own, so nothing changes in a project that is not
    // managed. An accepted gap: from an unadopted folder, `"<managed>" | Set-Location; git push origin main` passes.
    if (folder === null || folder === '' || !lookup) return cautious;
    if (!cache.has(folder)) {
      let place = null;
      try {
        place = lookup(folder);
      } catch {
        // a folder that cannot be read is judged as the session's own
      }
      cache.set(folder, place ?? cautious);
    }
    return cache.get(folder);
  };

  const read = readCommand(command, shell);
  const found = actions(read, cwd, placeOf);
  if (unreadablePush(read, command)) found.unshift({ kind: 'push', place: here, targets: 'all' });
  const structured = found.filter((action) => action.kind === 'run' && !action.net);
  for (const action of found) {
    if (action.kind === 'push') {
      const reason = pushRefusal(action.place, action.targets, sessionId);
      if (reason) return { allow: false, reason };
    } else if (action.kind === 'release') {
      // finish.mjs and ship.mjs run for any session in a split project: there is no release role.
      if (!isSplit(action.place) && guardedHere(action.place, sessionId)) return { allow: false, reason: refusal(action.place) };
    } else if (guardedHere(action.place, sessionId)) {
      if (mergesPullRequest(action.words)) return { allow: false, reason: refusal(action.place, 'merge') };
      if (runsGuarded(action.place.settings, action, structured)) return { allow: false, reason: refusal(action.place, 'command') };
    }
  }
  return { allow: true };
}

/**
 * A checkout's settings, or what is wrong with them; no settings when the file is missing.
 * @param {string} dir
 * @returns {{ settings: Settings | null, problem?: string }}
 */
function settingsAt(dir) {
  try {
    return { settings: readSettings(dir) };
  } catch (err) {
    if (!(err instanceof SettingsError)) throw err;
    return err.code === 'missing' ? { settings: null } : { settings: null, problem: err.problems.join('; ') };
  }
}

/**
 * The main checkout of the repo `root` is in, the first worktree
 * `git worktree list` names, read from git's own files so that no git
 * command runs: `root` itself when its `.git` is a folder; for a linked
 * worktree, the folder holding the common `.git` that its `.git` file and
 * `commondir` point to. Null when that cannot be read or the repo is bare.
 * @param {string} root
 * @returns {string | null}
 */
export function mainCheckoutOf(root) {
  try {
    const dotGit = join(root, '.git');
    if (statSync(dotGit).isDirectory()) return resolve(root);
    const gitDir = resolve(root, /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'))[1].trim());
    const common = resolve(gitDir, readFileSync(join(gitDir, 'commondir'), 'utf8').trim());
    return basename(common) === '.git' ? dirname(common) : null;
  } catch {
    return null;
  }
}

/**
 * The project the folder belongs to, read from disk: null when the folder is
 * not in a git checkout. Its settings are the main checkout's when those say
 * managed, else its own (either one broken gives the problem). The names a
 * push is stopped for are those of every copy, origin's develop's included
 * where the project's refresh has not reached main. Its branch is read only
 * when asked for.
 * @param {string} folder
 * @param {string} data
 * @returns {Place | null}
 */
function placeAt(folder, data) {
  let root;
  try {
    root = run('git', ['rev-parse', '--show-toplevel'], { cwd: folder });
  } catch {
    return null;
  }
  const own = settingsAt(root);
  // A worktree made before the project was adopted, or before it became
  // managed, has an old settings file or none: the main checkout's counts too.
  const mainDir = mainCheckoutOf(root);
  let main = { settings: null };
  if (mainDir && mainDir.toLowerCase() !== resolve(root).toLowerCase()) {
    try {
      main = settingsAt(mainDir);
    } catch {
      // the main checkout's settings cannot be read: judged as before
    }
  }
  const managed = (s) => s?.level === 'managed';
  let settings = managed(main.settings) ? main.settings : managed(own.settings) ? own.settings : own.settings ?? main.settings;
  if (managed(main.settings) && managed(own.settings)) {
    // Both managed: the main checkout's branches, and every command either copy guards.
    const { ship, patch, rollback } = own.settings.commands;
    const guarded = [...main.settings.guard.commands, ...own.settings.guard.commands, ship, patch, rollback].filter(Boolean);
    settings = { ...main.settings, guard: { commands: [...new Set(guarded)] } };
  }
  const problem = own.problem ?? main.problem;
  // Origin's develop's settings (lib/project.mjs), read for a project on the toolkit that is not split on disk:
  // a managed project whose refresh onto develop has not reached main yet (no copy on disk names develop, but
  // origin's develop's does), or a project moved over to split roles on develop, whose main lags until its next
  // release. A moved project is judged by that copy.
  const split = (s) => s?.roles === 'split';
  let ahead = null;
  if ((own.settings || main.settings) && !split(settings)) {
    try {
      const project = projectSettings(root);
      if (project.ref !== null) ahead = project.settings;
    } catch {
      // the folder's own settings cannot be read: judged by what is above
    }
  }
  if (split(ahead)) settings = ahead;
  // A worktree cut before its project named develop, or the other way round, stops every name any copy gives.
  const live = [...new Set([...liveIn(settings), ...liveIn(own.settings), ...liveIn(main.settings), ...liveIn(ahead)])];
  // A split project has no release role: its role file is not read.
  let role = null;
  try {
    role = settings && !split(settings) ? readRole(data, settings.repo) : null;
  } catch {
    // a role file that cannot be read: no holder
  }
  let branch;
  return {
    settings, problem, role, root: resolve(root), live,
    get currentBranch() {
      if (branch === undefined) {
        try {
          branch = run('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], { cwd: folder });
        } catch {
          branch = ''; // detached HEAD: the branch is unknown
        }
      }
      return branch;
    },
  };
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

  const lookup = (folder) => placeAt(folder, data);
  const verdict = decide({
    command, sessionId: String(input.session_id ?? ''), settings: null, role: null, currentBranch: '', shell,
    cwd: resolve(cwd), here: lookup(cwd) ?? { settings: null, role: null, currentBranch: '' }, lookup,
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
