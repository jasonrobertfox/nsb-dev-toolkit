// Read a shell script for the commands it runs: a workflow's run: block, a
// package script or commands.check. Never runs anything. Quotes, comments,
// redirections, here-documents and shell syntax are understood well enough
// that their words are never mistaken for commands.

/** Words that only steer the shell: they begin, join or end a command, never are one. */
const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'fi', 'do', 'done', 'while', 'until', 'esac', '!', '{', '}', 'time']);
/** Builtins and commands that only test, print, wait or steer: never work a deploy repeats. */
const SYNTAX = new Set(['[', '[[', 'test', 'true', 'false', ':', 'echo', 'printf', 'exit', 'return', 'break', 'continue',
  'cd', 'export', 'set', 'shift', 'local', 'read', 'sleep', 'wait', 'shopt', 'trap', 'unset']);
const ASSIGNMENT = /^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/s;

/** The end of a bracketed span opened just before `from`: `)` for `$(` and `(`, `}` for `${`. */
function closing(text, from, open, close) {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === "'" && open !== '{') i = Math.max(i, text.indexOf("'", i + 1));
    else if (c === '"') i = quoted(text, i + 1, () => {});
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return i;
  }
  return text.length;
}

/** Read a double-quoted string from `from`, passing each command substitution in it to `sub`. Returns the closing quote. */
function quoted(text, from, sub) {
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '"') return i;
    else if (c === '$' && text[i + 1] === '(' && text[i + 2] !== '(') {
      const end = closing(text, i + 2, '(', ')');
      sub(text.slice(i + 2, end));
      i = end;
    } else if (c === '`') {
      const end = text.indexOf('`', i + 1);
      sub(text.slice(i + 1, end < 0 ? text.length : end));
      i = end < 0 ? text.length : end;
    }
  }
  return text.length;
}

/**
 * The simple commands a shell script runs, in the order written: each one's
 * words with quotes removed, without leading assignments or redirections. A
 * command inside $(…) or backticks is listed too. Keywords, case patterns and
 * the builtins that only test, print or steer are left out. `alternative`
 * marks a command that runs only after `||`.
 * @param {string} text
 * @returns {{ words: string[], alternative: boolean }[]}
 */
export function shellCommands(text) {
  const out = [];
  let words = [];
  let word = null;
  let alternative = false;
  let redirect = false;
  let pattern = false;
  const heredocs = [];

  const endWord = () => {
    if (word === null) return;
    if (redirect) redirect = false;
    else words.push(word);
    word = null;
    // `case WORD in` ends there, after any keywords: what follows is a pattern.
    const at = words.findIndex((w) => !KEYWORDS.has(w));
    if (words[at] === 'case' && words.length === at + 3 && words[at + 2] === 'in') {
      words = [];
      pattern = true;
    }
  };
  const endCommand = () => {
    endWord();
    while (words.length && KEYWORDS.has(words[0])) words.shift();
    if (words[0] === 'for' || words[0] === 'select' || words[0] === 'case') words = [];
    while (words.length && ASSIGNMENT.test(words[0])) words.shift();
    if (words.length && !SYNTAX.has(words[0])) out.push({ words, alternative });
    words = [];
  };
  const sub = (inner) => {
    for (const c of shellCommands(inner)) out.push({ words: c.words, alternative: alternative || c.alternative });
  };
  const append = (s) => { word = (word ?? '') + s; };

  text = text.replace(/\\\r?\n/g, ' ');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (pattern && word === null && !words.length) {
      // Skip a case pattern up to its `)`; `esac` ends the case instead.
      if (/\s/.test(c)) continue;
      if (/^esac(?![\w-])/.test(text.slice(i))) { pattern = false; i += 3; continue; }
      i = closing(text, c === '(' ? i + 1 : i, '\0', ')');
      pattern = false;
      continue;
    }
    if (c === '\n') {
      endCommand();
      alternative = false;
      // A here-document's body is data, up to its delimiter line.
      while (heredocs.length) {
        const delimiter = heredocs.shift();
        const lines = text.slice(i + 1).split('\n');
        let skipped = 0;
        for (const line of lines) {
          skipped += line.length + 1;
          if (line.replace(/^\t+/, '').trimEnd() === delimiter) break;
        }
        i += skipped;
      }
      continue;
    }
    if (/\s/.test(c)) { endWord(); continue; }
    if (c === '#' && word === null) {
      const end = text.indexOf('\n', i);
      i = (end < 0 ? text.length : end) - 1;
      continue;
    }
    if (c === '\\') { append(next ?? ''); i++; continue; }
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      append(text.slice(i + 1, end < 0 ? text.length : end));
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === '"') {
      const end = quoted(text, i + 1, sub);
      append(text.slice(i + 1, end).replace(/\\(["\\$`])/g, '$1'));
      i = end;
      continue;
    }
    if (c === '$' && next === '(' && text[i + 2] !== '(') {
      const end = closing(text, i + 2, '(', ')');
      sub(text.slice(i + 2, end));
      append(text.slice(i, end + 1));
      i = end;
      continue;
    }
    if (c === '$' && (next === '{' || next === '(')) {
      const end = next === '{' ? closing(text, i + 2, '{', '}') : closing(text, i + 3, '(', ')') + 1;
      append(text.slice(i, end + 1));
      i = end;
      continue;
    }
    if (c === '`') {
      const end = text.indexOf('`', i + 1);
      sub(text.slice(i + 1, end < 0 ? text.length : end));
      i = end < 0 ? text.length : end;
      continue;
    }
    // Inside [[ ]], && and || belong to the test.
    if (words[0] === '[[' && !words.includes(']]') && (c === '&' || c === '|') && next === c) { endWord(); i++; continue; }
    // An arithmetic command, (( … )), runs nothing.
    if (c === '(' && next === '(' && word === null && !words.length) { i = closing(text, i + 2, '(', ')') + 1; continue; }
    if (c === '>' || c === '<') {
      if (word !== null && /^\d+$/.test(word)) word = null;
      endWord();
      if (c === '<' && next === '<' && text[i + 2] !== '<') {
        const here = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(text.slice(i));
        if (here) { heredocs.push(here[2]); i += here[0].length - 1; continue; }
      }
      while (text[i + 1] === '>' || text[i + 1] === '<' || text[i + 1] === '&' || text[i + 1] === '|') i++;
      if (/\d|-/.test(text[i + 1] ?? '') && text[i] === '&') { i++; continue; }
      redirect = true;
      continue;
    }
    if (c === ';' || c === '&' || c === '|' || c === '(' || c === ')') {
      if (c === '(' && word !== null) { append(c); continue; }
      endCommand();
      if (c === ';' && next === ';') { i++; pattern = true; alternative = false; continue; }
      if ((c === '&' || c === '|') && next === c) { alternative = alternative || c === '|'; i++; continue; }
      if (c === ';' || c === '&') alternative = false;
      continue;
    }
    append(c);
  }
  endCommand();
  return out;
}
