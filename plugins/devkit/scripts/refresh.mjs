#!/usr/bin/env node
// Bring a project on the toolkit to the current form, as one pull request it
// merges itself: the toolkit's sections in CLAUDE.md and AGENTS.md (each file
// made, or given its section, where it lacks one), the settings without the
// keys the toolkit dropped and naming develop. Every project has a develop:
// where origin has none, it is made from origin/main first and pushed with
// DEVKIT_PUSH (lib/protected-push.mjs). Everything is read from origin's
// develop and worked out before anything changes. A section's lines an
// earlier template wrote (lib/section.mjs's PAST_LINES) are replaced by
// themselves; a line no template wrote, the project's own, stops it, named
// under its step in the whole plan, with nothing changed, until --drop lets
// it go.
// With something to change it files an issue in the project ("Bring the
// toolkit's sections to v<version>"), commits on chore/<n>-toolkit-sections
// in a fresh worktree off origin/develop, pushes it, opens the pull request
// into develop and merges it at once through GitHub, as finish.mjs does. It
// makes develop the repository's default branch on GitHub where it is not, so
// a worktree Claude Code makes is cut from it, and installs the push guard's
// git hook in this clone where it is missing. A project not on the toolkit
// yet is brought on the same way, given its name, repo, acronym and check:
// the settings file, written from the template, goes in the same pull request.
// It also says what the rules check (rules.mjs) names in the project's rules
// files, the tracked ones as they stand at origin's develop, counting without naming the lines inside a section it replaces; with
// --drop-rules the tracked lines go in the same pull request, and an
// untracked file (CLAUDE.local.md, a memory note) is never changed.
// The dry run lists the audit's deploy findings for a separate project issue.
// Usage: node refresh.mjs --pr --cwd <dir> [--drop] [--drop-rules] [--json]
//        node refresh.mjs --dry-run --cwd <dir> [--drop] [--drop-rules] [--json]
//        node refresh.mjs --pr|--dry-run --cwd <dir> --project "<name>" --repo <owner/name> --acronym <ACR> --check "<command>"
// Prints what it did or would do, with --json as one object (rollout.mjs reads
// it); named lines or a refusal exit 1.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { mainTop, mergeOnGitHub } from './finish.mjs';
import { hookStatus, install } from './git-hook.mjs';
import { setStatus } from './labels.mjs';
import { deployFindings } from './lib/deploy.mjs';
import { isMain } from './lib/main.mjs';
import { branchName } from './lib/names.mjs';
import { DEVELOP_REF, projectFile, projectSettings } from './lib/project.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { run } from './lib/run.mjs';
import { SECTION_END, earlierLines, extraLines, sectionFor, sectionOf, sectionSpan } from './lib/section.mjs';
import { findingLine, rulesCheck } from './rules.mjs';
import { DROPPED_SETTINGS, SETTINGS_FILE, SettingsError, settingsFrom } from './lib/settings.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

/** The develop branch every project has. */
const DEVELOP = 'develop';

/** The settings template a project is brought on with. */
const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'dev-toolkit.json');

/**
 * The settings file of a project brought onto the toolkit: the template with
 * the values given, `develop` named and the example dev server left out.
 * @param {{ project: string, repo: string, acronym: string, check: string }} values
 * @returns {string}
 * @throws {SettingsError} when the values do not make valid settings
 */
export function adoptedSettings({ project, repo, acronym, check }) {
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  const text = `${JSON.stringify({
    ...template, project, repo, acronym,
    branches: { ...template.branches, develop: DEVELOP, production: null },
    commands: { ...template.commands, check },
    devServer: null,
  }, null, 2)}\n`;
  settingsFrom(text);
  return text;
}

/** The toolkit's version, from its plugin manifest. */
export function toolkitVersion() {
  const manifest = join(dirname(fileURLToPath(import.meta.url)), '..', '.claude-plugin', 'plugin.json');
  return JSON.parse(readFileSync(manifest, 'utf8')).version;
}

/** `text` with its toolkit section replaced by `section`, in the file's own line endings. */
function withSection(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = text.indexOf('<!-- devkit:start -->');
  const endAt = text.indexOf(SECTION_END, start);
  const end = endAt === -1 ? text.length : endAt + SECTION_END.length;
  return text.slice(0, start) + section.trimEnd().replace(/\n/g, eol) + text.slice(end);
}

/** `text` with `section` after its own text, a blank line between, in the file's own line endings. */
function withSectionAdded(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return `${text.trimEnd()}${eol}${eol}${section.trimEnd().replace(/\n/g, eol)}${eol}`;
}

/** The files that carry a toolkit section, with their template's name. */
const SECTIONS = [['CLAUDE.md', 'claude'], ['AGENTS.md', 'agents']];

/** `n` and the noun, plural past one. */
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * What bringing one file's section up would do: the change to name, the
 * file's next text, and the section's lines no template wrote (the project's
 * own). Lines an earlier template wrote are replaced, counted in the change.
 * Null when there is nothing to do. A file with no section, or none at all,
 * gets one.
 * @param {string | null} text  the file as it stands, null when there is none
 */
function sectionChange(file, which, text, settings, drop) {
  const want = sectionFor(which, settings);
  if (text === null) return { change: `${file}, made with the toolkit's section`, next: want, extra: [] };
  const have = sectionOf(text);
  if (have === null) return { change: `${file}'s section, added after the file's own text`, next: withSectionAdded(text, want), extra: [] };
  if (have === want.trim()) return null;
  const extra = extraLines(text, settings, which).map((e) => ({ file, ...e }));
  const earlier = earlierLines(text, settings, which).length;
  const replacing = earlier ? `, replacing ${count(earlier, 'line')} of earlier toolkit text` : '';
  const letGo = drop && extra.length ? `, letting go ${count(extra.length, 'line')}` : '';
  return { change: `${file}'s section, from the toolkit's template${replacing}${letGo}`, next: withSection(text, want), extra };
}

/**
 * The settings file's text in the current form: the keys the toolkit dropped
 * taken out and `branches.develop` named, keeping the file's layout where it
 * can; where that would change anything else, written out whole, two spaces
 * deep. Returns the text and what changed.
 * @param {string} text
 * @returns {{ next: string, changes: string[] }}
 */
export function currentSettings(text) {
  const has = JSON.parse(text);
  const want = { ...has };
  const changes = [];
  const dropped = DROPPED_SETTINGS.filter((key) => key in has);
  for (const key of dropped) delete want[key];
  if (dropped.length) changes.push(`${SETTINGS_FILE}: ${dropped.join(', ')} taken out, as the toolkit no longer reads ${dropped.length === 1 ? 'it' : 'them'}`);
  if (!has.branches?.develop) {
    want.branches = { main: 'main', ...has.branches, develop: DEVELOP };
    changes.push(`${SETTINGS_FILE}'s branches.develop, set to ${DEVELOP}`);
  }
  if (!changes.length) return { next: text, changes };

  let next = text;
  for (const key of dropped) {
    // A scalar on a line of its own, with its comma; anything else falls to the whole rewrite.
    next = next.replace(new RegExp(`^[ \\t]*"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|[-\\w.]+|\\{\\s*\\}|\\[\\s*\\])\\s*,?[ \\t]*\\r?\\n`, 'm'), '');
  }
  if (!has.branches?.develop) {
    next = /"develop"\s*:\s*null/.test(next)
      ? next.replace(/("develop"\s*:\s*)null/, (all, before) => `${before}"${DEVELOP}"`)
      : next.replace(/("branches"\s*:\s*\{\s*"main"\s*:\s*"[^"\\]*")(\s*,?)/, (all, before, comma) => `${before}, "develop": "${DEVELOP}"${comma}`);
  }
  try {
    if (isDeepStrictEqual(JSON.parse(next), want)) return { next, changes };
  } catch {
    // the rewrite broke the file: written out whole below
  }
  return { next: `${JSON.stringify(want, null, 2)}\n`, changes };
}

/**
 * What bringing the project to the current form would write, read through
 * `read` (a file's text, or null where there is none). With `adopted`, the
 * settings of a project not on the toolkit yet, written where it has none.
 * @param {(file: string) => string | null} read
 * @param {boolean} drop
 * @param {string | null} adopted
 * @returns {{ settings: import('./lib/settings.mjs').Settings, writes: [string, string][], changes: string[],
 *   extra: { file: string, line: number, text: string }[], replaced: string[] }}
 */
function plan(read, drop, adopted) {
  const there = read(SETTINGS_FILE);
  if (there !== null && adopted !== null) throw new Error(`the project is already on the toolkit: refresh it without ${ADOPT_FLAGS}`);
  const text = there ?? adopted;
  if (text === null) throw new Error(`${SETTINGS_FILE} is not on origin's ${DEVELOP}: /devkit:adopt brings the project on first`);
  const settingsNow = currentSettings(text);
  const after = settingsFrom(settingsNow.next);
  const sections = SECTIONS.map(([file, which]) => [file, sectionChange(file, which, read(file), after, drop)]).filter(([, c]) => c !== null);
  const writes = sections.map(([file, c]) => [file, c.next]);
  const settingsChanges = there === null ? [`${SETTINGS_FILE}, written from the toolkit's template`] : settingsNow.changes;
  if (there === null || settingsNow.changes.length) writes.unshift([SETTINGS_FILE, settingsNow.next]);
  return {
    settings: after,
    writes,
    changes: [...settingsChanges, ...sections.map(([, c]) => c.change)],
    extra: sections.flatMap(([, c]) => c.extra),
    replaced: sections.map(([file]) => file),
  };
}

/** The flags that bring a project onto the toolkit, together. */
const ADOPT_FLAGS = '--project, --repo, --acronym and --check';

/**
 * What refresh would change in a checkout, from its local files only (no
 * fetch, no GitHub): its sections and settings against the templates, the
 * same plan refresh writes from; the git hooks; and the lines the rules check
 * names. None when the checkout is current. The session-start line reads it.
 * @param {string} dir a checkout's top folder
 * @param {{ home?: string, exec?: Exec }} [opts]
 * @returns {string[]}
 */
export function localChanges(dir, { home, exec = run } = {}) {
  const { ref } = projectSettings(dir, exec);
  // Where origin's develop is here, it is what refresh reads and writes: a main checkout on main lags it.
  let base = ref;
  try {
    exec('git', ['rev-parse', '-q', '--verify', `${DEVELOP_REF}^{commit}`], { cwd: dir });
    base = DEVELOP_REF;
  } catch {
    // no develop on origin yet: the folder's own files
  }
  const seen = plan((file) => projectFile(dir, base, file, exec), false, null);
  const hook = hookStatus(dir, exec);
  const rules = rulesCheck(dir, { home, ref: base, exec }).findings;
  return [
    ...seen.changes,
    ...(hook.state !== 'installed' && !hook.inWorkTree ? ['the git hooks'] : []),
    ...(rules.length ? [`${rules.length} line${rules.length === 1 ? '' : 's'} the rules check names`] : []),
  ];
}

/**
 * Bring the project to the current form. Without `apply` it only says what it
 * would do. Throws, with what to do, at a refusal.
 * @param {string} projectDir any folder of the project
 * @param {{ apply?: boolean, drop?: boolean, dropRules?: boolean, adopt?: { project: string, repo: string, acronym: string, check: string } | null,
 *   home?: string, exec?: Exec }} opts  adopt: the values that bring a project not on the toolkit yet onto it;
 *   dropRules: take the tracked lines the rules check names out in the pull request; home: the Claude home the memory notes are under
 * @returns {{ steps: string[], extra: { file: string, line: number, text: string }[], rules: object[], rulesInSections: number,
 *   deploy: ReturnType<typeof deployFindings>,
 *   pullRequest: { number: number, url: string } | null, issue: number | null, problems: string[] }}
 */
export function refresh(projectDir, { apply = false, drop = false, dropRules = false, adopt = null, home, exec = run } = {}) {
  const top = mainTop(projectDir, exec);
  let settings;
  let adopted = null;
  try {
    ({ settings } = projectSettings(top, exec));
  } catch (err) {
    if (!(err instanceof SettingsError && err.code === 'missing')) throw err;
    if (adopt === null) throw new Error(`${projectDir} is not on the toolkit: /devkit:adopt brings it on`);
    adopted = adoptedSettings(adopt);
    settings = settingsFrom(adopted);
  }
  if (adopt !== null && adopted === null) throw new Error(`the project is already on the toolkit: refresh it without ${ADOPT_FLAGS}`);
  const { repo, branches: names } = settings;
  const develop = names.develop ?? DEVELOP;
  const git = (cwd, ...args) => exec('git', args, { cwd });
  const has = (ref) => {
    try {
      git(top, 'rev-parse', '-q', '--verify', `${ref}^{commit}`);
      return true;
    } catch {
      return false;
    }
  };
  git(top, 'fetch', '-q', 'origin');
  const hasDevelop = has(`refs/remotes/origin/${develop}`);
  if (!hasDevelop && !has(`refs/remotes/origin/${names.main}`)) throw new Error(`origin has no ${names.main}: push it first`);
  const base = `refs/remotes/origin/${hasDevelop ? develop : names.main}`;
  const version = toolkitVersion();

  const seen = plan((file) => projectFile(top, base, file, exec), drop, adopted);
  const title = adopted === null ? `Bring the toolkit's sections to v${version}` : `Bring ${settings.project} onto the toolkit, v${version}`;
  const hook = hookStatus(top, exec);
  let isDefault;
  try {
    isDefault = exec('gh', ['repo', 'view', repo, '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name']).trim() === develop;
  } catch (err) {
    throw new Error(`could not read which branch is ${repo}'s default on GitHub: ${err.message.split('\n')[0]}`);
  }
  let rules = [];
  try {
    rules = rulesCheck(top, { home, ref: base, exec }).findings;
  } catch {
    // the rules files cannot be read: nothing named
  }
  // A line inside a section this replaces goes with the section: counted, not named.
  const spans = new Map(seen.replaced.flatMap((file) => {
    const text = rules.some((r) => r.file === file) ? projectFile(top, base, file, exec) : null;
    return text === null ? [] : [[file, sectionSpan(text)]];
  }));
  const inReplaced = (f) => {
    const span = spans.get(f.file);
    return span != null && f.line >= span.from && f.line <= span.to;
  };
  const rulesInSections = rules.filter(inReplaced).length;
  rules = rules.filter((f) => !inReplaced(f));
  /** The tracked lines to take out, by file, when asked. */
  const drops = new Map();
  if (dropRules) for (const f of rules.filter((r) => r.tracked)) drops.set(f.file, [...(drops.get(f.file) ?? []), f.text]);
  const writing = seen.writes.length > 0 || drops.size > 0;
  const steps = [];
  if (!hasDevelop) steps.push(`make ${develop} from origin/${names.main} and push it`);
  if (!isDefault) steps.push(`make ${develop} the default branch on GitHub, so a new worktree is cut from it`);
  steps.push(...seen.changes.map((c) => `change ${c}`));
  if (drops.size) {
    const n = [...drops.values()].flat().length;
    steps.push(`take out ${n} line${n === 1 ? '' : 's'} the rules check names, in ${[...drops.keys()].join(', ')}`);
  }
  if (writing) {
    steps.push(`file the issue "${title}", commit on chore/<n>-toolkit-sections, `
      + `open its pull request into ${develop} and merge it`);
  }
  if (hook.state !== 'installed' && !hook.inWorkTree) steps.push("install the push guard's git hook in this clone");
  const deploy = apply ? [] : deployFindings(top, { ref: base, settings: seen.settings, exec }).filter((f) => !f.ok);
  const result = { steps, extra: seen.extra, rules, rulesInSections, deploy, pullRequest: null, issue: null, problems: [] };
  if (!apply || (seen.extra.length && !drop)) return result;

  if (hook.state !== 'installed' && !hook.inWorkTree) {
    try {
      install(top, exec);
    } catch (err) {
      result.problems.push(`could not install the push guard's git hook: ${err.message.split('\n')[0]}`);
    }
  }
  if (!hasDevelop) {
    exec('git', ['push', '-q', 'origin', `refs/remotes/origin/${names.main}:refs/heads/${develop}`], { cwd: top, ...asToolkitPush('refresh.mjs') });
    git(top, 'fetch', '-q', 'origin');
  }
  if (!isDefault) {
    exec('gh', ['repo', 'edit', repo, '--default-branch', develop]);
    // This clone's origin/HEAD follows, so what reads it here sees develop too.
    git(top, 'remote', 'set-head', 'origin', develop);
  }
  if (!writing) return result;

  const issueUrl = exec('gh', ['issue', 'create', '--repo', repo, '--title', title, '--body',
    `The toolkit's sections in CLAUDE.md and AGENTS.md, and the settings, brought to the toolkit's v${version} by refresh.mjs.`]);
  const issue = Number(/\/issues\/(\d+)\s*$/.exec(issueUrl.trim())?.[1]);
  if (!Number.isInteger(issue) || issue < 1) throw new Error(`gh issue create gave no issue number: ${issueUrl.trim()}`);
  result.issue = issue;
  const branch = branchName('chore', issue, 'toolkit sections');
  const folder = mkdtempSync(join(tmpdir(), 'devkit refresh '));
  const tree = join(folder, 'w');
  git(top, 'worktree', 'add', '-q', '--no-track', '-b', branch, tree, `refs/remotes/origin/${develop}`);
  try {
    // Written from the files as they stand at origin's develop, now that it surely exists.
    const real = plan((file) => projectFile(tree, null, file, exec), drop, adopted);
    for (const [file, text] of real.writes) {
      mkdirSync(dirname(join(tree, file)), { recursive: true });
      writeFileSync(join(tree, file), text);
    }
    const dropped = [...drops].filter(([file, texts]) => {
      const text = projectFile(tree, null, file, exec);
      if (text === null) return false;
      const next = withoutLines(text, texts);
      if (next !== text) writeFileSync(join(tree, file), next);
      return next !== text;
    }).map(([file]) => file);
    git(tree, 'add', '--', ...new Set([...real.writes.map(([file]) => file), ...dropped]));
    const said = adopted === null ? `The toolkit's sections and settings are brought to v${version}.` : `${settings.project} is brought onto the toolkit's v${version}.`;
    git(tree, 'commit', '-q', '-m', `${said}\n\nReports: #${issue}`);
    exec('git', ['push', '-q', '-u', 'origin', branch], { cwd: tree, ...asToolkitPush('refresh.mjs') });
    const sha = git(tree, 'rev-parse', 'HEAD');
    const url = exec('gh', ['pr', 'create', '--repo', repo, '--base', develop, '--head', branch, '--title', title, '--body', `Reports: #${issue}`]).trim();
    const number = Number(/\/pull\/(\d+)$/.exec(url)?.[1]);
    if (!Number.isInteger(number) || number < 1) throw new Error(`gh pr create gave no pull request: ${url}`);
    result.pullRequest = { number, url };
    mergeOnGitHub(repo, { number, sha, title, issues: [issue] }, exec);
  } finally {
    try {
      git(top, 'worktree', 'remove', '--force', tree);
      git(top, 'branch', '-q', '-D', branch);
    } catch (err) {
      result.problems.push(`could not take away the worktree ${tree}: ${err.message.split('\n')[0]}`);
    }
    rmSync(folder, { recursive: true, force: true });
  }
  // Past the merge, nothing stops: each failure is a line in `problems`.
  try {
    setStatus(repo, issue, 'finished', exec);
  } catch (err) {
    result.problems.push(`could not label #${issue} finished: ${err.message.split('\n')[0]}`);
  }
  try {
    exec('git', ['push', '-q', 'origin', '--delete', branch], { cwd: top, ...asToolkitPush('refresh.mjs') });
  } catch (err) {
    result.problems.push(`could not delete ${branch} on GitHub: ${err.message.split('\n')[0]}`);
  }
  try {
    git(top, 'fetch', '-q', 'origin');
  } catch {
    // the next fetch brings it
  }
  return result;
}

/**
 * `text` without each line whose words are one of `lines`, and without the
 * blank line that would then double one before it.
 */
function withoutLines(text, lines) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (lines.includes(line.trim())) {
      out.dropped = true;
      continue;
    }
    if (out.dropped && line.trim() === '' && out.at(-1)?.trim() === '') {
      out.dropped = false;
      continue;
    }
    out.dropped = false;
    out.push(line);
  }
  return out.join(eol);
}

/**
 * The whole plan, numbered, each section's own lines it would stop on under
 * that section's step.
 */
function printPlan(steps, stops, out) {
  steps.forEach((step, i) => {
    out(`  ${i + 1}. ${step}`);
    const file = stops.find((e) => step.startsWith(`change ${e.file}'s section`))?.file;
    const own = stops.filter((e) => e.file === file);
    if (!own.length) return;
    const one = own.length === 1;
    out(`     stops here: ${count(own.length, 'line')} the project wrote`);
    for (const { line, text } of own) out(`       line ${line}: ${text}`);
    out(`     to keep ${one ? 'it' : 'them'}, move ${one ? 'it' : 'them'} to just below ${SECTION_END}; `
      + `to let ${one ? 'it' : 'them'} go, run again with --drop`);
  });
}

const USAGE = 'Usage: refresh.mjs --pr|--dry-run --cwd <dir> [--drop] [--drop-rules] [--json] [--project "<name>" --repo <owner/name> --acronym <ACR> --check "<command>"]';
/** The values that bring a project onto the toolkit. */
const VALUES = ['--project', '--repo', '--acronym', '--check'];

/**
 * The command line, with what it prints going to `out` and `err`.
 * @param {string[]} argv
 * @param {{ exec?: Exec, out?: (line: string) => void, err?: (line: string) => void }} [io]
 * @returns {number} the exit code
 */
export function main(argv, { exec = run, out = console.log, err = console.error } = {}) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (['--pr', '--dry-run', '--drop', '--drop-rules', '--json'].includes(arg)) flags[arg.slice(2)] = true;
    else if (['--cwd', ...VALUES].includes(arg)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${arg} needs a value. ${USAGE}`);
      flags[arg.slice(2)] = v;
      i += 1;
    } else throw new Error(`"${arg}" is not an option. ${USAGE}`);
  }
  if (flags.pr === flags['dry-run']) throw new Error(`give --pr to open and merge the pull request, or --dry-run to see what it would do. ${USAGE}`);
  const given = VALUES.filter((flag) => flags[flag.slice(2)] !== undefined);
  if (given.length && given.length < VALUES.length) throw new Error(`${ADOPT_FLAGS} go together, to bring a project onto the toolkit. ${USAGE}`);
  const adopt = given.length ? { project: flags.project, repo: flags.repo, acronym: flags.acronym, check: flags.check } : null;
  const done = refresh(flags.cwd ?? process.cwd(), { apply: flags.pr, drop: flags.drop, dropRules: flags['drop-rules'], adopt, exec });
  const stops = flags.drop ? [] : done.extra;
  if (flags.json) {
    const applied = Boolean(flags.pr) && !stops.length;
    out(JSON.stringify({ version: toolkitVersion(), ...done, stopped: stops.length > 0, applied }));
    return stops.length ? 1 : 0;
  }
  const rules = () => {
    if (!done.rules.length) return;
    out('The rules check names these lines:');
    for (const f of done.rules) out(`  ${findingLine(f)}${f.tracked ? '' : " (not tracked: change it by hand on Jason's yes)"}`);
    if (done.rulesInSections) out(`  and ${done.rulesInSections} inside the toolkit's sections, which the new sections replace`);
  };
  /** What follows the plan: the rules check's lines, then the deploy findings for a separate issue. */
  const notes = () => {
    rules();
    if (!done.deploy.length) return;
    out('Deploy findings belong in a separate project issue.');
    for (const { found, change } of done.deploy) out(`  ${found} — ${change}`);
  };
  if (!done.steps.length) {
    if (!done.deploy.length) out("nothing to change: the project matches the toolkit's current form");
    notes();
    return 0;
  }
  if (flags['dry-run'] || stops.length) {
    out(flags['dry-run'] ? 'Would:' : 'Nothing changed. It would:');
    printPlan(done.steps, stops, out);
    notes();
    return stops.length ? 1 : 0;
  }
  for (const step of done.steps) out(`done: ${step}`);
  if (done.pullRequest) out(`Pull request #${done.pullRequest.number} is merged into develop, for #${done.issue}: ${done.pullRequest.url}`);
  notes();
  for (const problem of done.problems) err(problem);
  return 0;
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
