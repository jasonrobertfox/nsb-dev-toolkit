#!/usr/bin/env node
// The session-start line: a SessionStart hook that tells a new session where
// its project stands against the toolkit: not adopted, basics, or managed and
// who holds the release manager role; whether it ships light or full; and the
// work in flight on the board.
// Usage (as a hook, the hook's JSON on stdin): node session-start.mjs --data <dir>
// What it prints goes into the session's context. It reads local git only,
// writes only the record of the toolkit version this session started on, and
// never calls the network. Any error prints nothing and exits 0.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseRef } from '../scripts/lib/base.mjs';
import { isMain } from '../scripts/lib/main.mjs';
import { projectFile, projectSettings } from '../scripts/lib/project.mjs';
import { readRole } from '../scripts/lib/role.mjs';
import { readWork } from '../scripts/lib/work.mjs';
import { behind } from '../scripts/lib/section.mjs';
import { startRecord } from '../scripts/lib/sessions.mjs';
import { run } from '../scripts/lib/run.mjs';
import { SETTINGS_FILE, SettingsError } from '../scripts/lib/settings.mjs';

/** @typedef {import('../scripts/lib/settings.mjs').Settings} Settings */
/** @typedef {import('../scripts/lib/role.mjs').Role} Role */

const ADOPT = '"bring this project up to standard"';
const REFRESH = '/devkit:refresh brings it up as a patch.';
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

/** Whether version `a` is older than `b`; false when either is not a version. */
function isOlder(a, b) {
  const pa = versionParts(a);
  const pb = versionParts(b);
  return Boolean(pa && pb) && compareParts(pa, pb) < 0;
}

/**
 * The work in flight, other than this session's own branch, as one line; '' when there is none.
 * @param {{ branch: string, paths: string[], state: string }[]} work
 * @param {string | null | undefined} branch  this session's branch
 */
function inFlightLine(work, branch) {
  const others = work.filter((w) => w.branch !== branch);
  if (others.length === 0) return '';
  const named = others.slice(0, IN_FLIGHT_SHOWN).map((w) => {
    if (w.state === 'handed-over') return `${w.branch} (handed over)`;
    return w.paths?.length ? `${w.branch} (${w.paths.join(', ')})` : w.branch;
  });
  if (others.length > IN_FLIGHT_SHOWN) named.push(`+${others.length - IN_FLIGHT_SHOWN} more`);
  return `In flight: ${named.join(', ')}`;
}

/**
 * What a new session is told about its project; '' means print nothing.
 * `settingsProblems` is set when the settings file exists but is invalid.
 * `openRelease` is what the next release holds, named only in a managed project: `develop, 3 commits
 * not on main yet` where it has develop on origin, else a branch such as `release/v0.47.0`.
 * `work` is the board of work in flight; `branch` is this session's own, which it leaves out.
 * `projectsNeed` is the lowest toolkit version a project's settings may name without being behind.
 * `sectionBehind` is whether the project's CLAUDE.md section differs from the toolkit's template.
 * @param {{ settings: Settings | null, role: Role | null, sessionId: string, projectsNeed: string,
 *   unmerged: number, isGitHubRepo: boolean, openRelease?: string | null, settingsProblems?: string[],
 *   work?: { branch: string, paths: string[], state: string }[], branch?: string | null, sectionBehind?: boolean }} input
 * @returns {string}
 */
export function startLine({ settings, role, sessionId, projectsNeed, unmerged, isGitHubRepo, openRelease, settingsProblems, work, branch, sectionBehind }) {
  if (!isGitHubRepo) return '';
  const lines = [];

  if (settingsProblems?.length) {
    lines.push(`devkit: ${SETTINGS_FILE} has problems: ${settingsProblems[0]}. Say ${ADOPT} to fix it.`);
  } else if (!settings) {
    lines.push(`devkit: this project is not on the toolkit. To adopt it, say ${ADOPT}.`);
  } else if (settings.level === 'basics') {
    lines.push(`devkit: ${settings.project} is at the basics level, ships ${settings.shipping}.`);
    if (unmerged >= 2) {
      lines.push(`${unmerged} worktrees hold work not on origin/${settings.branches.main}; to have one session ship it, say "start a release manager".`);
    }
  } else {
    const { main, develop } = settings.branches;
    const pushes = develop ? `${main} and ${develop}` : main;
    const pushing = develop ? `${main} or ${develop}` : main;
    const managed = `devkit: ${settings.project} is managed, ships ${settings.shipping}.`;
    if (role && role.sessionId === sessionId) {
      lines.push(`${managed} This session is the release manager ("${role.title}"): only it pushes ${pushes}.`);
    } else if (role) {
      lines.push(`${managed} The release manager is "${role.title}". This session never pushes ${pushes}; hand work over with /devkit:hand-over.`);
    } else {
      lines.push(`${managed} No session holds the release manager role; ask Jason which session ships before pushing ${pushing}.`);
    }
    if (openRelease) lines.push(`Open release: ${openRelease}`);
  }

  if (settings && isOlder(settings.toolkit, projectsNeed)) {
    lines.push(`The project is on toolkit ${settings.toolkit}, behind the toolkit, which needs ${projectsNeed}; ${REFRESH}`);
  } else if (settings && sectionBehind) {
    lines.push(`The project's CLAUDE.md section is behind the toolkit's; ${REFRESH}`);
  }
  const inFlight = settings ? inFlightLine(work ?? [], branch) : '';
  if (inFlight) lines.push(inFlight);
  lines.push(`Session id: ${sessionId || 'unknown'}`);
  return `${lines.join('\n')}\n`;
}

/**
 * The lowest toolkit version a project must be on, from the toolkit's
 * config.json: raised only when projects must act, not with every release.
 */
function projectsNeed() {
  const config = join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');
  return String(JSON.parse(readFileSync(config, 'utf8')).projectsNeed ?? '');
}

/** The toolkit's own version, from its plugin.json. */
function toolkitVersion() {
  const plugin = join(dirname(fileURLToPath(import.meta.url)), '..', '.claude-plugin', 'plugin.json');
  return String(JSON.parse(readFileSync(plugin, 'utf8')).version ?? '');
}

/**
 * Whether the project's CLAUDE.md section is behind; false when that cannot be
 * read. `ref` is where the settings were read (lib/project.mjs): the section
 * is compared from the same place.
 */
function sectionBehind(project, settings, ref) {
  try {
    const opts = ref === null ? {} : { claudeMd: projectFile(project, ref, 'CLAUDE.md') };
    return behind(project, settings, projectsNeed(), opts).section;
  } catch {
    return false;
  }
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
 * How many worktrees hold feature work: on a branch other than main, develop
 * or production that has commits the project's base (origin's develop where
 * it has one, else origin's main) lacks. Local refs only.
 * @param {string} cwd
 * @param {Settings['branches']} branches
 */
function unmergedWorktrees(cwd, branches) {
  const { main, develop, production } = branches;
  const live = [main, develop, production].filter(Boolean).map((name) => `refs/heads/${name}`);
  const upstream = baseRef((ref) => ref.startsWith('refs/remotes/') && refExists(cwd, ref), branches);
  if (!upstream) return 0;
  const checkedOut = run('git', ['worktree', 'list', '--porcelain'], { cwd })
    .split('\n')
    .filter((line) => line.startsWith('branch '))
    .map((line) => line.slice('branch '.length).trim())
    .filter((branch) => !live.includes(branch));
  let count = 0;
  for (const branch of checkedOut) {
    try {
      if (Number(run('git', ['rev-list', '--count', `${upstream}..${branch}`], { cwd })) > 0) count++;
    } catch {
      // a branch that cannot be compared does not count
    }
  }
  return count;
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

/** The role holder, or null when there is none or its file cannot be read. */
function roleOrNull(data, repo) {
  try {
    return readRole(data, repo);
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

async function main(argv) {
  const dataAt = argv.indexOf('--data');
  const data = dataAt === -1 ? undefined : argv[dataAt + 1];
  if (!data) return;

  const input = JSON.parse(await readStdin());
  // Input that is not a hook's own object says nothing, wherever it is run from.
  if (input === null || typeof input !== 'object') return;
  const cwd =typeof input?.cwd === 'string' && input.cwd ? input.cwd : process.cwd();
  const sessionId = String(input?.session_id ?? '');
  try {
    startRecord(data, sessionId, toolkitVersion()); // so the session is told once if the toolkit changes under it
  } catch {
    // the record never changes the start line
  }

  const [project, gitDir] = run('git', ['rev-parse', '--show-toplevel', '--absolute-git-dir'], { cwd }).split(/\r?\n/);
  if (!isGitHubRepo(project)) return;

  // The project's settings: origin's develop's copy where this folder's own name no develop and that one does.
  let settings = null;
  let ref = null;
  let settingsProblems;
  try {
    ({ settings, ref } = projectSettings(project));
  } catch (err) {
    if (!(err instanceof SettingsError)) throw err;
    if (err.code === 'invalid') settingsProblems = err.problems;
  }

  const managed = settings?.level === 'managed';
  const text = startLine({
    settings,
    role: managed ? roleOrNull(data, settings.repo) : null,
    sessionId,
    projectsNeed: projectsNeed(),
    unmerged: settings?.level === 'basics' ? unmergedWorktrees(project, settings.branches) : 0,
    isGitHubRepo: true,
    openRelease: managed ? openRelease(project, settings.branches) : null,
    settingsProblems,
    work: settings ? workOrNone(data, settings.repo) : [],
    branch: headBranch(gitDir),
    sectionBehind: settings ? sectionBehind(project, settings, ref) : false,
  });
  process.stdout.write(text);
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    process.exitCode = 0;
  });
}
