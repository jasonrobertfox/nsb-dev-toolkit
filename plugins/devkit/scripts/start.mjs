#!/usr/bin/env node
// A defined change's start, in the worktree the app made for its session:
// names the branch `<type>/<issue>-<few-words>`, prints the session's title
// `<acronym> #<issue> · <words>`, and puts the piece on the board, so the side
// panel shows it being built. Broad work on develop needs none of this.
// Usage: node start.mjs --issue <n> --title "<words>" [--type feat|fix|chore] [--session <id>] [--cwd <dir>] [--data <dir>]

import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { branchName } from './lib/names.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';
import { claim, cloneOf } from './lib/work.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

const TYPES = ['feat', 'fix', 'chore'];

/** The toolkit's data folder: --data, else DEVKIT_DATA, else the plugin's own. */
export const dataFolder = (given) => given || process.env.DEVKIT_DATA || join(homedir(), '.claude', 'plugins', 'data', 'devkit-nsb');

/**
 * Start a defined change in the worktree at `dir`.
 * @param {string} dir
 * @param {{ issue: number, title: string, type?: string, session?: string | null, data: string, exec?: Exec }} opts
 * @returns {{ branch: string, title: string }}
 */
export function start(dir, { issue, title, type = 'feat', session = null, data, exec = run }) {
  if (!Number.isInteger(issue) || issue < 1) throw new Error('needs --issue with the issue number');
  if (!title?.trim()) throw new Error('needs --title with a few words');
  if (!TYPES.includes(type)) throw new Error(`--type is feat, fix or chore, not "${type}"`);
  const git = (...args) => exec('git', args, { cwd: dir });
  const top = git('rev-parse', '--show-toplevel');
  const settings = readSettings(top);
  const branch = branchName(type, issue, title);
  const current = git('branch', '--show-current');
  if (current !== branch) git('branch', '-m', branch);
  claim(data, settings.repo, { branch, sessionId: session, title, issues: [issue], paths: [], clone: cloneOf(top), base: 'develop' });
  return { branch, title: `${settings.acronym} #${issue} · ${title.trim()}` };
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flag = (name) => { const i = argv.indexOf(`--${name}`); return i === -1 ? undefined : argv[i + 1]; };
  try {
    const done = start(resolve(flag('cwd') ?? '.'), {
      issue: Number(flag('issue')), title: flag('title') ?? '', type: flag('type') ?? 'feat',
      session: flag('session') ?? null, data: dataFolder(flag('data')),
    });
    console.log(`Branch: ${done.branch}\nTitle: ${done.title}`);
  } catch (err) {
    console.error(`start.mjs: ${err.message.split('\n')[0]}`);
    process.exitCode = 1;
  }
}
