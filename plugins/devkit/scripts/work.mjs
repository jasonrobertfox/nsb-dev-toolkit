#!/usr/bin/env node
// The board of work in flight: who is working on what in this project.
// Usage: node work.mjs claim <branch> --session <id> [--title "<t>"] [--issues 12,13] [--paths <a> <b> …] --cwd <dir> --data <dir>
//        node work.mjs hand-over <branch> --cwd <dir> --data <dir>
//        node work.mjs drop <branch> --cwd <dir> --data <dir>
//        node work.mjs list [--json] --cwd <dir> --data <dir>
//        node work.mjs job <branch> start --agent <name> --task "<what>" [--log <file>] [--ref <id>] --cwd <dir> --data <dir>
//        node work.mjs job <branch> end [--ref <id>] [--result ok|failed] --cwd <dir> --data <dir>
// A job is work the session hands to another agent, such as Codex: it shows on
// the board, the start line and the dashboard while it runs.

import { resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { board, claim, cloneOf, drop, endJob, runningJobs, setState, startJob } from './lib/work.mjs';

const USAGE = 'usage: work.mjs claim|hand-over|drop <branch> | job <branch> start|end | list [--json], with --cwd <dir> --data <dir>';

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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');

/** An ISO time in local time as "17 Dec 14:02", or as it is when it is not a time. */
export function shortTime(iso) {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return String(iso);
  return `${t.getDate()} ${MONTHS[t.getMonth()]} ${p2(t.getHours())}:${p2(t.getMinutes())}`;
}

/** A running job as words: `codex job running: task 3 (since 17 Dec 14:02, log <file>)`. */
export function jobWords(job) {
  const log = job.log ? `, log ${job.log}` : '';
  return `${job.agent} job running: ${job.task} (since ${shortTime(job.since)}${log})`;
}

/** One line of `list`. */
export function rowLine(r) {
  const issues = r.issues.length ? r.issues.map((n) => `#${n}`).join(', ') : 'no issues';
  const area = r.paths.length ? r.paths.join(', ') : 'no area claimed';
  const files = `${r.files.length} file${r.files.length === 1 ? '' : 's'} changed`;
  const parts = [r.branch, STATE_WORDS[r.state], issues, area, files];
  if (r.overlapsWith.length) parts.push(`overlaps with ${r.overlapsWith.join(', ')}`);
  for (const job of runningJobs(r)) parts.push(jobWords(job));
  const ended = (r.jobs ?? []).length - runningJobs(r).length;
  if (ended) parts.push(`${ended} job${ended === 1 ? '' : 's'} done`);
  return parts.join('  ');
}

function main(argv) {
  const { words, flags } = parse(argv);
  const [command, branch] = words;
  const cwd = one(flags, 'cwd') ?? process.cwd();
  const data = one(flags, 'data', true);
  if (!['claim', 'hand-over', 'drop', 'list', 'job'].includes(command)) throw new Error(USAGE);

  if (command === 'list') {
    const rows = board(cwd, data);
    if (flags.json) console.log(JSON.stringify(rows, null, 2));
    else console.log(rows.length ? rows.map(rowLine).join('\n') : 'No work in flight.');
    return;
  }

  if (!branch) throw new Error(`${command} needs a branch`);
  const { repo } = readSettings(run('git', ['rev-parse', '--show-toplevel'], { cwd }));

  if (command === 'job') {
    const action = words[2];
    if (!['start', 'end'].includes(action)) throw new Error(USAGE);
    if (action === 'start') {
      const agent = one(flags, 'agent', true);
      const task = one(flags, 'task', true);
      const log = one(flags, 'log');
      const job = startJob(data, repo, branch, { agent, task, log: log ? resolve(cwd, log) : null, ref: one(flags, 'ref') ?? null });
      console.log(`${job.agent} job started on ${branch}: ${job.task}.`);
    } else {
      const result = one(flags, 'result') ?? 'ok';
      const job = endJob(data, repo, branch, { ref: one(flags, 'ref') ?? null, result });
      console.log(`${job.agent} job on ${branch} ended (${job.result}): ${job.task}.`);
    }
  } else if (command === 'claim') {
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
