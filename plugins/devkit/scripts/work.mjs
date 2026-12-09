#!/usr/bin/env node
// The board of work in flight: who is working on what in this project.
// Usage: node work.mjs claim <branch> --session <id> [--title "<t>"] [--issues 12,13] [--paths <a> <b> …] --cwd <dir> --data <dir>
//        node work.mjs hand-over <branch> --cwd <dir> --data <dir>
//        node work.mjs drop <branch> --cwd <dir> --data <dir>
//        node work.mjs list [--json] --cwd <dir> --data <dir>

import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { board, claim, cloneOf, drop, setState } from './lib/work.mjs';

const USAGE = 'usage: work.mjs claim|hand-over|drop <branch> | list [--json], with --cwd <dir> --data <dir>';

/** Split the arguments into the plain words and each `--flag`'s values. */
function parse(argv) {
  const words = [];
  const flags = {};
  let current = null;
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      current = arg.slice(2);
      flags[current] = [];
    } else if (current) {
      flags[current].push(arg);
      if (current !== 'paths') current = null;
    } else {
      words.push(arg);
    }
  }
  return { words, flags };
}

/** A flag's one value; throws when it is required and missing. */
function one(flags, name, required) {
  const value = flags[name]?.[0];
  if (required && !value) throw new Error(`--${name} needs a value`);
  return value;
}

/** `12,13` as issue numbers. */
function issueList(text) {
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0 || !parts.every((s) => /^[1-9]\d*$/.test(s))) {
    throw new Error(`--issues must be issue numbers like 12,13, not "${text}"`);
  }
  return parts.map(Number);
}

const STATE_WORDS = { building: 'building', 'handed-over': 'handed over' };

/** One line of `list`. */
export function rowLine(r) {
  const issues = r.issues.length ? r.issues.map((n) => `#${n}`).join(', ') : 'no issues';
  const area = r.paths.length ? r.paths.join(', ') : 'no area claimed';
  const files = `${r.files.length} file${r.files.length === 1 ? '' : 's'} changed`;
  const parts = [r.branch, STATE_WORDS[r.state], issues, area, files];
  if (r.overlapsWith.length) parts.push(`overlaps with ${r.overlapsWith.join(', ')}`);
  return parts.join('  ');
}

function main(argv) {
  const { words, flags } = parse(argv);
  const [command, branch] = words;
  const cwd = one(flags, 'cwd') ?? process.cwd();
  const data = one(flags, 'data', true);
  if (!['claim', 'hand-over', 'drop', 'list'].includes(command)) throw new Error(USAGE);

  if (command === 'list') {
    const rows = board(cwd, data);
    if (flags.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(rows.length ? rows.map(rowLine).join('\n') : 'No work in flight.');
    return;
  }

  if (!branch) throw new Error(`${command} needs a branch`);
  const { repo } = readSettings(run('git', ['rev-parse', '--show-toplevel'], { cwd }));

  if (command === 'claim') {
    const sessionId = one(flags, 'session', true);
    const title = one(flags, 'title');
    const issues = flags.issues ? issueList(flags.issues[0] ?? '') : undefined;
    const paths = flags.paths && flags.paths.length ? flags.paths : undefined;
    const entry = claim(data, repo, { branch, sessionId, title, issues, paths, clone: cloneOf(cwd) });
    console.log(`${entry.branch} is on the board, building.`);
  } else if (command === 'hand-over') {
    setState(data, repo, branch, 'handed-over');
    console.log(`${branch} is handed over.`);
  } else {
    drop(data, repo, branch);
    console.log(`${branch} is off the board.`);
  }
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
