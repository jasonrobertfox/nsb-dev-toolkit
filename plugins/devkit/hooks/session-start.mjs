#!/usr/bin/env node
// The session-start line: a SessionStart hook that tells a new session where
// its project stands against the toolkit: not adopted, basics, or managed and
// who holds the release manager role.
// Usage (as a hook, the hook's JSON on stdin): node session-start.mjs --data <dir>
// What it prints goes into the session's context. It reads local git only and
// never calls the network. Any error prints nothing and exits 0.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../scripts/lib/main.mjs';
import { readRole } from '../scripts/lib/role.mjs';
import { run } from '../scripts/lib/run.mjs';
import { SETTINGS_FILE, SettingsError, readSettings } from '../scripts/lib/settings.mjs';

/** @typedef {import('../scripts/lib/settings.mjs').Settings} Settings */
/** @typedef {import('../scripts/lib/role.mjs').Role} Role */

const ADOPT = '"bring this project up to standard"';

/** `0.12.3` or `v0.12.3` as numbers; null when it is not such a version. */
function versionParts(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? '').trim());
  return match ? match.slice(1).map(Number) : null;
}

/** Whether version `a` is older than `b`; false when either is not a version. */
function isOlder(a, b) {
  const pa = versionParts(a);
  const pb = versionParts(b);
  if (!pa || !pb) return false;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i];
  }
  return false;
}

/**
 * What a new session is told about its project; '' means print nothing.
 * `settingsProblems` is set when the settings file exists but is invalid.
 * @param {{ settings: Settings | null, role: Role | null, sessionId: string, toolkitVersion: string,
 *   unmerged: number, isGitHubRepo: boolean, settingsProblems?: string[] }} input
 * @returns {string}
 */
export function startLine({ settings, role, sessionId, toolkitVersion, unmerged, isGitHubRepo, settingsProblems }) {
  if (!isGitHubRepo) return '';
  const lines = [];

  if (settingsProblems?.length) {
    lines.push(`devkit: ${SETTINGS_FILE} has problems: ${settingsProblems[0]}. Say ${ADOPT} to fix it.`);
  } else if (!settings) {
    lines.push(`devkit: this project is not on the toolkit. To adopt it, say ${ADOPT}.`);
  } else if (settings.level === 'basics') {
    lines.push(`devkit: ${settings.project} is at the basics level.`);
    if (unmerged >= 2) {
      lines.push(`${unmerged} worktrees hold work not on origin/${settings.branches.main}; to have one session ship it, say "start a release manager".`);
    }
  } else {
    const main = settings.branches.main;
    const managed = `devkit: ${settings.project} is managed.`;
    if (role && role.sessionId === sessionId) {
      lines.push(`${managed} This session is the release manager ("${role.title}"): only it pushes ${main}.`);
    } else if (role) {
      lines.push(`${managed} The release manager is "${role.title}". This session never pushes ${main}; hand work over with /devkit:hand-over.`);
    } else {
      lines.push(`${managed} No session holds the release manager role; ask Jason which session ships before pushing ${main}.`);
    }
  }

  if (settings && isOlder(settings.toolkit, toolkitVersion)) {
    lines.push(`The project is on toolkit ${settings.toolkit}, behind the toolkit's ${toolkitVersion}; say ${ADOPT} to bring it up.`);
  }
  lines.push(`Session id: ${sessionId || 'unknown'}`);
  return `${lines.join('\n')}\n`;
}

/** The toolkit's own version, from the plugin's manifest next to this hook. */
function toolkitVersion() {
  const manifest = join(dirname(fileURLToPath(import.meta.url)), '..', '.claude-plugin', 'plugin.json');
  return String(JSON.parse(readFileSync(manifest, 'utf8')).version ?? '');
}

/** Whether origin points at GitHub. Local config only. */
function isGitHubRepo(cwd) {
  try {
    return /github\.com[:/]/i.test(run('git', ['remote', 'get-url', 'origin'], { cwd }));
  } catch {
    return false;
  }
}

/**
 * How many worktrees are on a branch with commits origin/<main> lacks,
 * counted from local refs only.
 */
function unmergedWorktrees(cwd, main) {
  const upstream = `refs/remotes/origin/${main}`;
  try {
    run('git', ['rev-parse', '--verify', '--quiet', upstream], { cwd });
  } catch {
    return 0;
  }
  const branches = run('git', ['worktree', 'list', '--porcelain'], { cwd })
    .split('\n')
    .filter((line) => line.startsWith('branch '))
    .map((line) => line.slice('branch '.length).trim());
  let count = 0;
  for (const branch of branches) {
    try {
      if (Number(run('git', ['rev-list', '--count', `${upstream}..${branch}`], { cwd })) > 0) count++;
    } catch {
      // a branch that cannot be compared does not count
    }
  }
  return count;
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
  const cwd = typeof input?.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const sessionId = String(input?.session_id ?? '');

  const project = run('git', ['rev-parse', '--show-toplevel'], { cwd });
  if (!isGitHubRepo(project)) return;

  let settings = null;
  let settingsProblems;
  try {
    settings = readSettings(project);
  } catch (err) {
    if (!(err instanceof SettingsError)) throw err;
    if (err.code === 'invalid') settingsProblems = err.problems;
  }

  const text = startLine({
    settings,
    role: settings?.level === 'managed' ? readRole(data, settings.repo) : null,
    sessionId,
    toolkitVersion: toolkitVersion(),
    unmerged: settings?.level === 'basics' ? unmergedWorktrees(project, settings.branches.main) : 0,
    isGitHubRepo: true,
    settingsProblems,
  });
  process.stdout.write(text);
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 0;
  });
}
