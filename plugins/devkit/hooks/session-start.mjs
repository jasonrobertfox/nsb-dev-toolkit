#!/usr/bin/env node
// The session-start line: a SessionStart hook that tells a new session where
// its project stands: not adopted, or on the toolkit with its acronym, its
// Architect, that a work session merges its own pull request with finish.mjs
// while only ship.mjs pushes main, whether the push guard's git hook is in
// this clone, the open release and the work in flight on the board.
// Usage (hook JSON on stdin): node session-start.mjs --data <dir> | --codex
// What it prints goes into the session's context. It reads local git only
// and never calls the network; the one thing it writes is the session's
// record of the toolkit version it starts on (lib/sessions.mjs), which the
// toolkit-update notice reads. Where refresh would change the project (refresh.mjs's
// localChanges) it says once that the project is on the old toolkit rules;
// else, where this checkout's sections lag origin's develop's, that the
// toolkit's pages win until the project's next release.
// Any error prints nothing and exits 0.

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookStatus } from '../scripts/git-hook.mjs';
import { localChanges } from '../scripts/refresh.mjs';
import { isMain } from '../scripts/lib/main.mjs';
import { DEVELOP_REF, projectFile, projectSettings } from '../scripts/lib/project.mjs';
import { sectionOf } from '../scripts/lib/section.mjs';
import { startRecord } from '../scripts/lib/sessions.mjs';
import { readArchitect } from '../scripts/lib/role.mjs';
import { readWork, runningJobs } from '../scripts/lib/work.mjs';
import { run } from '../scripts/lib/run.mjs';
import { SETTINGS_FILE, SettingsError } from '../scripts/lib/settings.mjs';

/** @typedef {import('../scripts/lib/settings.mjs').Settings} Settings */
/** @typedef {import('../scripts/lib/role.mjs').Role} Role */

const ADOPT = '"bring this project up to standard"';
const IN_FLIGHT_SHOWN = 3;

/** `0.12.3` or `v0.12.3` as numbers; null when it is not such a version. */
function versionParts(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? '').trim());
  return match ? match.slice(1).map(Number) : null;
}

/** Compare two parsed versions: negative when `a` is older. */
function compareParts(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * The work in flight, other than this session's own branch, as one line; '' when there is none.
 * @param {{ branch: string, paths: string[], state: string, jobs?: import('../scripts/lib/work.mjs').Job[] }[]} work
 * @param {string | null | undefined} branch  this session's branch
 */
function inFlightLine(work, branch) {
  const others = work.filter((w) => w.branch !== branch);
  if (others.length === 0) return '';
  const named = others.slice(0, IN_FLIGHT_SHOWN).map((w) => {
    const what = w.state === 'handed-over' ? ['handed over'] : w.paths?.length ? [w.paths.join(', ')] : [];
    const jobs = runningJobs(w);
    if (jobs.length === 1) what.push(`${jobs[0].agent} job running`);
    else if (jobs.length > 1) what.push(`${jobs.length} jobs running`);
    return what.length ? `${w.branch} (${what.join('; ')})` : w.branch;
  });
  if (others.length > IN_FLIGHT_SHOWN) named.push(`+${others.length - IN_FLIGHT_SHOWN} more`);
  return `In flight: ${named.join(', ')}`;
}

/**
 * The lines for a project on the toolkit.
 * @param {{ settings: Settings, architect?: Role | null, sessionId: string,
 *   hook?: { state: string, inWorkTree: boolean } | null, installCommand?: string }} input
 * @returns {string[]}
 */
function projectLines({ settings, architect, sessionId, hook, installCommand }) {
  const who = !architect
    ? 'No Architect is recorded.'
    : architect.sessionId === sessionId ? 'This session is the Architect.' : `The Architect is "${architect.title}".`;
  const lines = [
    `devkit: ${settings.project} (${settings.acronym}) is on the toolkit. ${who}`,
    'A work session merges its own pull request with finish.mjs; only ship.mjs pushes main.',
  ];
  if (hook?.inWorkTree && hook.state !== 'installed') {
    lines.push('The push guard\'s git hook cannot go in this clone: git\'s hooks folder is inside the project.');
  } else if (hook?.state === 'out of date') {
    lines.push(`The push guard's git hook in this clone is out of date: ${installCommand}`);
  } else if (hook && hook.state !== 'installed') {
    lines.push(`The push guard's git hook is not in this clone: ${installCommand}`);
  }
  return lines;
}

/**
 * What a new session is told about its project; '' means print nothing.
 * `settingsProblems` is set when the settings file exists but is invalid.
 * `openRelease` is what the next release holds: `develop, 3 commits not on main yet` where the
 * project has develop on origin, else a branch such as `release/v0.47.0`.
 * `work` is the board of work in flight; `branch` is this session's own, which it leaves out.
 * `architect` is the Architect's record, `hook` the git hook's state in this clone (null: say
 * nothing of it) and `installCommand` the command that installs it.
 * @param {{ settings: Settings | null, sessionId: string,
 *   isGitHubRepo: boolean, openRelease?: string | null, settingsProblems?: string[],
 *   work?: { branch: string, paths: string[], state: string }[], branch?: string | null,
 *   architect?: Role | null, hook?: { state: string, inWorkTree: boolean } | null, installCommand?: string, oldRules?: boolean,
 *   sectionsLag?: boolean }} input
 *   `oldRules`: refresh would change the project; `sectionsLag`: this checkout's sections differ from origin's develop's
 * @returns {string}
 */
export function startLine({ settings, sessionId, isGitHubRepo, openRelease, settingsProblems, work, branch,
  architect, hook, installCommand, oldRules = false, sectionsLag = false }) {
  if (!isGitHubRepo) return '';
  const lines = [];

  if (settingsProblems?.length) {
    lines.push(`devkit: ${SETTINGS_FILE} has problems: ${settingsProblems[0]}. Say ${ADOPT} to fix it.`);
  } else if (!settings) {
    lines.push(`devkit: this project is not on the toolkit. To adopt it, say ${ADOPT}.`);
  } else {
    lines.push(...projectLines({ settings, architect, sessionId, hook, installCommand }));
    if (oldRules) lines.push('This project is on the old toolkit rules: say refresh.');
    else if (sectionsLag) {
      lines.push("This checkout's toolkit sections lag origin/develop's until the project's next release: where they differ, the toolkit's pages win.");
    }
    if (openRelease) lines.push(`Open release: ${openRelease}`);
  }

  const inFlight = settings ? inFlightLine(work ?? [], branch) : '';
  if (inFlight) lines.push(inFlight);
  lines.push(`Session id: ${sessionId || 'unknown'}`);
  return `${lines.join('\n')}\n`;
}

/** Whether origin points at GitHub. Local config only. */
function isGitHubRepo(cwd) {
  try {
    return /github\.com[:/]/i.test(run('git', ['remote', 'get-url', 'origin'], { cwd }));
  } catch {
    return false;
  }
}

/** Whether a ref names a commit. Local refs only. */
function refExists(cwd, ref) {
  try {
    run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd });
    return true;
  } catch {
    return false;
  }
}

/**
 * The open release: in a project with develop on origin, `develop, N commits
 * not on main yet` (origin/<main>..origin/<develop>), or null when it holds
 * nothing main lacks; else the highest release branch. Local refs only.
 * @param {string} cwd
 * @param {Settings['branches']} branches
 * @returns {string | null}
 */
function openRelease(cwd, { main, develop }) {
  const [onMain, onDevelop] = [`refs/remotes/origin/${main}`, `refs/remotes/origin/${develop}`];
  if (!develop || !refExists(cwd, onDevelop)) return findOpenRelease(cwd);
  if (!refExists(cwd, onMain)) return null;
  const n = Number(run('git', ['rev-list', '--count', `${onMain}..${onDevelop}`], { cwd }));
  return n > 0 ? `${develop}, ${n} commit${n === 1 ? '' : 's'} not on ${main} yet` : null;
}

/**
 * The highest `release/vX.Y.Z` among local branches and origin's
 * remote-tracking ones, or null. Local refs only.
 * @returns {string | null}
 */
function findOpenRelease(cwd) {
  const refs = run('git', ['for-each-ref', '--format=%(refname)', 'refs/heads/release/', 'refs/remotes/origin/release/'], { cwd });
  let best = null;
  for (const ref of refs.split('\n')) {
    const match = /^refs\/(?:heads|remotes\/origin)\/(release\/(v\d+\.\d+\.\d+))$/.exec(ref.trim());
    if (!match) continue;
    const parts = versionParts(match[2]);
    if (!best || compareParts(parts, best.parts) > 0) best = { branch: match[1], parts };
  }
  return best?.branch ?? null;
}

/** The board's entries, or none when its file cannot be read. */
function workOrNone(data, repo) {
  try {
    return readWork(data, repo);
  } catch {
    return [];
  }
}

/** The branch HEAD names in a git folder, read from its HEAD file; null when detached or unreadable. */
function headBranch(gitDir) {
  try {
    const match = /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(gitDir, 'HEAD'), 'utf8'));
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

/** The Architect's record, or null when there is none or its file cannot be read. */
function architectOrNull(data, repo) {
  try {
    return readArchitect(data, repo);
  } catch {
    return null;
  }
}

/** The git hook's state in this clone, or null when it cannot be read. Local files and git only. */
function hookOrNull(project) {
  try {
    const { state, inWorkTree } = hookStatus(project);
    return { state, inWorkTree };
  } catch {
    return null;
  }
}

async function readStdin() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

/** Whether refresh would change the project, from local files only; a failure to tell says nothing. */
function isOld(project) {
  try {
    return localChanges(project).length > 0;
  } catch {
    return false;
  }
}

/** Whether this checkout's toolkit sections differ from origin's develop's; false where there is no develop to compare. */
function lagsDevelop(project) {
  try {
    run('git', ['rev-parse', '-q', '--verify', `${DEVELOP_REF}^{commit}`], { cwd: project });
  } catch {
    return false;
  }
  return ['CLAUDE.md', 'AGENTS.md'].some((file) => {
    const there = projectFile(project, DEVELOP_REF, file);
    const here = projectFile(project, null, file);
    return there !== null && sectionOf(there) !== null && (here === null ? null : sectionOf(here)) !== sectionOf(there);
  });
}

/** The toolkit's version, from its plugin manifest. */
function toolkitVersion() {
  return JSON.parse(readFileSync(fileURLToPath(new URL('../.claude-plugin/plugin.json', import.meta.url)), 'utf8')).version;
}

async function main(argv) {
  // Codex supplies its own plugin data folder. Read the board named in AGENTS.md instead.
  const codex = argv.includes('--codex');
  const dataAt = argv.indexOf('--data');
  const data = codex
    ? process.env.DEVKIT_DATA || join(homedir(), '.claude', 'plugins', 'data', 'devkit-nsb')
    : dataAt === -1 ? undefined : argv[dataAt + 1];
  if (!data) return;

  const input = JSON.parse(await readStdin());
  // Input that is not a hook's own object says nothing, wherever it is run from.
  if (input === null || typeof input !== 'object') return;
  const cwd =typeof input?.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const id = String(input.session_id ?? '');
  const sessionId = codex && id && !id.startsWith('codex-') ? `codex-${id}` : id;
  const [project, gitDir] = run('git', ['rev-parse', '--show-toplevel', '--absolute-git-dir'], { cwd }).split(/\r?\n/);
  if (!isGitHubRepo(project)) return;

  // The project's settings: origin's develop's copy where this folder's own name no develop and that one does.
  let settings = null;
  let settingsProblems;
  try {
    ({ settings } = projectSettings(project));
  } catch (err) {
    if (!(err instanceof SettingsError)) throw err;
    if (err.code === 'invalid') settingsProblems = err.problems;
  }

  if (settings) {
    try {
      startRecord(data, sessionId, toolkitVersion());
    } catch {
      // no record: the notice then tells by the transcript's age
    }
  }
  const oldRules = settings ? isOld(project) : false;
  const gitHook = fileURLToPath(new URL('../scripts/git-hook.mjs', import.meta.url));
  const text = startLine({
    settings,
    sessionId,
    isGitHubRepo: true,
    openRelease: settings ? openRelease(project, settings.branches) : null,
    settingsProblems,
    work: settings ? workOrNone(data, settings.repo) : [],
    branch: headBranch(gitDir),
    architect: settings ? architectOrNull(data, settings.repo) : null,
    hook: settings ? hookOrNull(project) : null,
    installCommand: `node "${gitHook}" install --cwd .`,
    oldRules,
    sectionsLag: settings && !oldRules ? lagsDevelop(project) : false,
  });
  process.stdout.write(text);
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 0;
  });
}
