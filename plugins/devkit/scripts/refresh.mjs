#!/usr/bin/env node
// Bring a project's CLAUDE.md section up to the toolkit's template, and, in a
// project whose roles are split, its AGENTS.md section too (each file made
// where there is none), the section any agent other than Claude reads; and,
// in a managed project naming none, name its develop branch in the settings
// (the release manager makes the branch with develop.mjs). A split project
// works on what it has: it is never given a develop. It never drops a line
// unnamed: while a section holds lines its template lacks (a project's own,
// or a rule the toolkit has since changed or let go), it names them and
// writes nothing, until --drop lets them go. The session holding the release
// role runs it on develop at the start of a release, and the sections ride
// with that release.
//
// With --move, the session holding the release role (the Architect, on its
// first run in a project that has not moved) moves the project to Architect,
// builders and Integrator in one step: roles "split" and the acronym in the
// settings, both sections, the push guard's git hook, itself recorded as the
// Architect, and one commit on develop (main where origin has no develop)
// that it pushes itself through the hook, as the role holder.
// Usage: node refresh.mjs --cwd <dir> [--dry-run] [--drop]
//        node refresh.mjs --move --as <id> --cwd <dir> --data <dir> [--dry-run] [--drop]
// Prints each change, or "nothing to change"; named lines or a refusal exit 1.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { hookStatus, install } from './git-hook.mjs';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { projectFile, projectSettings } from './lib/project.mjs';
import { asRoleHolder, requireReleaseRole } from './lib/release-role.mjs';
import { readArchitect, readRole, recordArchitect } from './lib/role.mjs';
import { SECTION_END, SECTION_START, extraLines, sectionFor, sectionOf } from './lib/section.mjs';
import { SETTINGS_FILE, SettingsError, settingsFrom } from './lib/settings.mjs';

/** `text` with its toolkit section replaced by `section`, in the file's own line endings. */
function withSection(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = text.indexOf(SECTION_START);
  const endAt = text.indexOf(SECTION_END, start);
  const end = endAt === -1 ? text.length : endAt + SECTION_END.length;
  return text.slice(0, start) + section.trimEnd().replace(/\n/g, eol) + text.slice(end);
}

/** `text` with `section` after its own text, a blank line between, in the file's own line endings. */
function withSectionAdded(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return `${text.trimEnd()}${eol}${eol}${section.trimEnd().replace(/\n/g, eol)}${eol}`;
}

/** The files that carry a toolkit section, with their template's name: CLAUDE.md always, AGENTS.md in a split project. */
const SECTIONS = [['CLAUDE.md', 'claude'], ['AGENTS.md', 'agents']];

/**
 * What bringing one file's section up would do: the change to name, the
 * file's next text, and the section's lines its template lacks. Null when
 * there is nothing to do. With `make` (a split project), a file with no
 * section, or none at all, gets one; without it, that is adopt's to write.
 * @param {string | null} text  the file as it stands, null when there is none
 */
function sectionChange(file, which, text, settings, { make, drop }) {
  const want = sectionFor(which, settings);
  if (text === null) return make ? { change: `${file}, made with the toolkit's section`, next: want, extra: [] } : null;
  const have = sectionOf(text);
  if (have === null) return make ? { change: `${file}'s section, added after the file's own text`, next: withSectionAdded(text, want), extra: [] } : null;
  if (have === want.trim()) return null;
  const extra = extraLines(text, settings, which).map((e) => ({ file, ...e }));
  const letGo = drop && extra.length ? `, letting go ${extra.length} line${extra.length === 1 ? '' : 's'}` : '';
  return { change: `${file}'s section, from the toolkit's template${letGo}`, next: withSection(text, want), extra };
}

/**
 * What bringing a project's sections up would do, each file read by `read`
 * (its text, or null where there is none): AGENTS.md's only with `make`, a
 * split project's.
 * @param {(file: string) => string | null} read
 */
function sectionsPlan(read, settings, { make, drop }) {
  const sections = SECTIONS.filter(([, which]) => make || which === 'claude')
    .map(([file, which]) => [file, sectionChange(file, which, read(file), settings, { make, drop })])
    .filter(([, change]) => change !== null);
  return { sections, extra: sections.flatMap(([, change]) => change.extra), changes: sections.map(([, change]) => change.change) };
}

/** The develop branch a managed project gets when its settings name none. */
const DEVELOP = 'develop';

/**
 * Said when origin's develop holds the project's settings and its section
 * lags the template: where the refresh runs instead, the release manager's
 * develop checkout under the main checkout (develop.mjs makes it).
 */
function lagsDevelop(projectDir) {
  let where = 'the develop checkout';
  try {
    const common = run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: projectDir });
    where = `the develop checkout, ${join(resolve(dirname(common)), '.claude', 'worktrees', 'develop')} (develop.mjs makes it)`;
  } catch {
    // no git to ask: named by its role only
  }
  return `this checkout lags origin/develop, which holds the project's settings: run the refresh in ${where}`;
}

/**
 * The settings file's text with `branches.develop` set to `develop`, keeping
 * the file's layout: a `null` is replaced, else the name goes in after
 * `branches.main`. Throws when that would change anything else.
 */
function withDevelop(text) {
  const next = /"develop"\s*:\s*null/.test(text)
    ? text.replace(/("develop"\s*:\s*)null/, (all, before) => `${before}"${DEVELOP}"`)
    : text.replace(/("branches"\s*:\s*\{\s*"main"\s*:\s*"[^"\\]*")(\s*,?)/, (all, before, comma) => `${before}, "develop": "${DEVELOP}"${comma}`);
  const want = JSON.parse(text);
  want.branches = { ...want.branches, develop: DEVELOP };
  let same = false;
  try {
    same = isDeepStrictEqual(JSON.parse(next), want);
  } catch {
    // the rewrite broke the file
  }
  if (!same) throw new Error(`${SETTINGS_FILE} could not be changed safely: set branches.develop to ${DEVELOP} by hand`);
  return next;
}

/**
 * What a refresh changes, and the lines of a section its template lacks
 * (`extra`, each with its `file`; lib/section.mjs's `extraLines`). While there
 * are such lines and `drop` is not set, nothing is written; with `drop`, they
 * go. Every write is worked out before any is made, so a refusal writes
 * nothing. In a split project AGENTS.md gets its section too, and either file
 * is made, or given its section, where it lacks one; elsewhere a missing
 * CLAUDE.md or section is adopt's to write, and AGENTS.md is left alone.
 *
 * Where the project's settings are origin's develop's (lib/project.mjs: this
 * folder's own name no develop, or do not say split, and that copy does),
 * the sections are read from there and `ref` names it; nothing is written
 * here, since the refresh then belongs in the develop checkout.
 * @param {string} projectDir
 * @param {{ apply: boolean, drop?: boolean }} opts
 * @returns {{ changes: string[], extra: { file: string, line: number, text: string }[], ref: string | null }}
 */
export function refresh(projectDir, { apply, drop = false }) {
  let settings;
  let ref;
  try {
    ({ settings, ref } = projectSettings(projectDir));
  } catch (err) {
    if (err instanceof SettingsError && err.code === 'missing') throw new Error(`${projectDir} is not on the toolkit: /devkit:adopt brings it on`);
    throw err;
  }
  const split = settings.roles === 'split';
  // A split project reads `level` as managed whatever it has, and works on what it has: develop is never named for it.
  const needsDevelop = !split && settings.level === 'managed' && !settings.branches.develop;
  const after = needsDevelop ? { ...settings, branches: { ...settings.branches, develop: DEVELOP } } : settings;
  // Each file compared is the one where the settings were read.
  const { sections, extra, changes } = sectionsPlan((file) => projectFile(projectDir, ref, file), after, { make: split, drop });
  if (needsDevelop) changes.push(`${SETTINGS_FILE}'s branches.develop, set to ${DEVELOP}`);

  if (ref !== null) {
    // This folder's files are not the project's: they lag develop, and are never written from here.
    if (apply && changes.length) throw new Error(lagsDevelop(projectDir));
    return { changes, extra, ref };
  }
  if (extra.length && !drop) return { changes, extra, ref };

  const writes = sections.map(([file, change]) => [join(projectDir, file), change.next]);
  if (needsDevelop) {
    const file = join(projectDir, SETTINGS_FILE);
    writes.push([file, withDevelop(readFileSync(file, 'utf8'))]);
  }
  if (apply) for (const [file, text] of writes) writeFileSync(file, text);
  return { changes, extra, ref };
}

/**
 * The settings file's text with `roles: "split"` and `acronym` set, keeping
 * the file's layout: a `roles` value is replaced, else both go in after
 * `project`, at its indent. Where that would change anything else, the
 * file is written out whole, two spaces deep.
 */
function withSplit(text, acronym) {
  const want = JSON.parse(text);
  want.roles = 'split';
  if (want.acronym === undefined) want.acronym = acronym;
  const has = JSON.parse(text);
  let next = text;
  if ('roles' in has) next = next.replace(/("roles"\s*:\s*)"[^"\\]*"/, (all, before) => `${before}"split"`);
  const add = [...('roles' in has ? [] : [['roles', 'split']]), ...('acronym' in has ? [] : [['acronym', acronym]])];
  if (add.length) {
    next = next.replace(/^([ \t]*)("project"\s*:\s*"(?:[^"\\]|\\.)*")(\s*,)?/m, (all, indent, pair, comma) => {
      const lines = add.map(([key, value]) => `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}`);
      return `${indent}${pair},\n${lines.join(',\n')}${comma ?? ''}`;
    });
  }
  try {
    if (isDeepStrictEqual(JSON.parse(next), want)) return next;
  } catch {
    // the rewrite broke the file: written out whole below
  }
  return `${JSON.stringify(want, null, 2)}\n`;
}

/** The worktree of `top`'s clone that has `branch` checked out, or null. */
function worktreeOn(top, branch, exec) {
  const blocks = exec('git', ['worktree', 'list', '--porcelain'], { cwd: top }).split(/\r?\n\r?\n/);
  const block = blocks.find((b) => b.split(/\r?\n/).includes(`branch refs/heads/${branch}`));
  return block ? block.split(/\r?\n/)[0].slice('worktree '.length).trim() : null;
}

/**
 * A checkout of `branch` at origin's tip to commit the move in: the worktree
 * that has it checked out, brought up by fast-forward, or a throwaway one in
 * the temp folder. Refuses a checkout with changes, and a local branch
 * holding commits origin lacks, before anything moves.
 * @returns {{ tree: string, done: () => void }}
 */
function checkoutFor(top, branch, exec) {
  const origin = `refs/remotes/origin/${branch}`;
  const git = (cwd, ...args) => exec('git', args, { cwd });
  const isAncestor = (a, b) => {
    try {
      git(top, 'merge-base', '--is-ancestor', a, b);
      return true;
    } catch {
      return false;
    }
  };
  const local = (() => {
    try {
      return git(top, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`);
    } catch {
      return null;
    }
  })();
  if (local !== null && !isAncestor(local, origin)) {
    throw new Error(`${branch} has commits origin/${branch} lacks: push or hand them over first, then move`);
  }
  const holder = worktreeOn(top, branch, exec);
  if (holder !== null) {
    if (git(holder, 'status', '--porcelain', '--untracked-files=no') !== '') {
      throw new Error(`${holder} has ${branch} checked out and has changes: commit or put them aside there, then move`);
    }
    return { tree: holder, ready: () => git(holder, 'merge', '-q', '--ff-only', origin), done: () => {} };
  }
  const tree = join(mkdtempSync(join(tmpdir(), 'devkit move ')), 'w');
  return {
    tree,
    ready: () => {
      if (local === null) git(top, 'worktree', 'add', '-q', '-b', branch, tree, origin);
      else {
        git(top, 'branch', '-f', branch, origin);
        git(top, 'worktree', 'add', '-q', tree, branch);
      }
    },
    done: () => {
      try {
        git(top, 'worktree', 'remove', '--force', tree);
      } finally {
        rmSync(dirname(tree), { recursive: true, force: true });
      }
    },
  };
}

/**
 * Move a project to Architect, builders and Integrator, as the session
 * holding its release role (`as`). Everything is read from origin's develop,
 * or main where origin has no develop, and worked out before anything
 * changes: a section holding lines its template lacks stops the move, named,
 * until `drop`. Then, with `apply`: the push guard's git hook is installed,
 * the settings and both sections are committed in one sentence on that
 * branch and pushed with DEVKIT_ROLE set to `as`, and `as` is recorded as
 * the Architect. The role stays with `as`, to drop. No checkout is switched.
 * @param {string} projectDir
 * @param {{ as?: string, data?: string, apply: boolean, drop?: boolean, exec?: import('./lib/run.mjs').Exec }} opts
 * @returns {{ steps: { would: string, did: string }[], extra: { file: string, line: number, text: string }[], branch: string, main: string, project: string }}
 */
export function move(projectDir, { as, data, apply, drop = false, exec = run }) {
  const top = exec('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir });
  let settings;
  try {
    ({ settings } = projectSettings(top, exec));
  } catch (err) {
    if (err instanceof SettingsError && err.code === 'missing') throw new Error(`${projectDir} is not on the toolkit: /devkit:adopt brings it on`);
    throw err;
  }
  // Moving is the release role's work, whatever the project says today.
  requireReleaseRole({ ...settings, roles: 'split' }, data, as);
  exec('git', ['fetch', '-q', 'origin'], { cwd: top });
  const has = (ref) => {
    try {
      exec('git', ['rev-parse', '-q', '--verify', ref], { cwd: top });
      return true;
    } catch {
      return false;
    }
  };
  const develop = settings.branches.develop ?? 'develop';
  const branch = has(`refs/remotes/origin/${develop}`) ? develop : settings.branches.main;
  if (!has(`refs/remotes/origin/${branch}`)) throw new Error(`origin has no ${branch} to move the project on: push it first`);
  const ref = `refs/remotes/origin/${branch}`;

  const plan = (read) => {
    const text = read(SETTINGS_FILE);
    if (text === null) throw new Error(`origin/${branch} has no ${SETTINGS_FILE}: /devkit:adopt brings the project on first`);
    const next = withSplit(text, settingsFrom(text).acronym);
    const after = settingsFrom(next);
    const sections = sectionsPlan(read, after, { make: true, drop });
    const writes = sections.sections.map(([file, change]) => [file, change.next]);
    const settingsChange = JSON.stringify(JSON.parse(next)) === JSON.stringify(JSON.parse(text)) ? null
      : `${SETTINGS_FILE}: roles "split", acronym ${JSON.stringify(after.acronym)}`;
    if (settingsChange) writes.unshift([SETTINGS_FILE, next]);
    return { ...sections, writes, settingsChange, after };
  };
  const seen = plan((file) => projectFile(top, ref, file, exec));
  const role = readRole(data, settings.repo);
  const hook = hookStatus(top, data, exec).state;
  const architect = readArchitect(data, settings.repo);
  const steps = [];
  for (const change of [seen.settingsChange, ...seen.changes].filter(Boolean)) steps.push({ would: `would change ${change}`, did: `changed ${change}` });
  if (hook !== 'installed') {
    const kept = hook === 'another pre-push' ? ', the pre-push already there kept and run after it' : '';
    steps.push({ would: `would install the push guard's git hook${kept}`, did: `installed the push guard's git hook${kept}` });
  }
  if (architect?.sessionId !== as) steps.push({ would: `would record the Architect: ${role.title}`, did: `recorded the Architect: ${role.title}` });
  if (seen.writes.length) {
    steps.push({ would: `would commit on ${branch} and push it to origin as ${as}`, did: `committed on ${branch} and pushed it to origin as ${as}` });
  }
  const result = { steps, extra: seen.extra, branch, main: settings.branches.main, project: settings.project };
  if (!apply || (seen.extra.length && !drop)) return result;

  if (seen.writes.length) {
    const checkout = checkoutFor(top, branch, exec);
    try {
      checkout.ready();
      if (hook !== 'installed') install(top, data, exec);
      const { tree } = checkout;
      // Written from the files as they stand in the checkout, which is at origin's tip.
      const real = plan((file) => projectFile(tree, null, file, exec));
      for (const [file, text] of real.writes) writeFileSync(join(tree, file), text);
      exec('git', ['add', '--', ...real.writes.map(([file]) => file)], { cwd: tree });
      exec('git', ['commit', '-q', '-m', `The project moves to an Architect, builders and an Integrator, as ${real.after.acronym}, with the toolkit's sections in CLAUDE.md and AGENTS.md.`], { cwd: tree });
      exec('git', ['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], { cwd: tree, ...asRoleHolder(as) });
      exec('git', ['fetch', '-q', 'origin'], { cwd: top });
    } finally {
      checkout.done();
    }
  } else if (hook !== 'installed') {
    install(top, data, exec);
  }
  if (architect?.sessionId !== as) recordArchitect(data, settings.repo, { sessionId: as, title: role.title, agent: role.agent });
  return result;
}

/** Print what a move did or would do; lines its sections hold that their templates lack exit 1. */
function mainMove(cwd, argv) {
  const value = (flag) => {
    const at = argv.indexOf(flag);
    if (at === -1) return undefined;
    const v = argv[at + 1];
    if (!v || v.startsWith('--')) throw new Error(`${flag} needs a value`);
    return v;
  };
  const dry = argv.includes('--dry-run');
  const drop = argv.includes('--drop');
  const { steps, extra, project, branch, main } = move(cwd, { as: value('--as'), data: value('--data'), apply: !dry, drop });
  if (extra.length && !drop) {
    printExtra(extra);
    process.exitCode = 1;
    return;
  }
  if (steps.length === 0) console.log(`nothing to move: ${project} has moved`);
  for (const step of steps) console.log(dry ? step.would : step.did);
  // A move on develop reaches main with the release; a checkout of main reads the rules on origin's develop till then.
  if (steps.length && branch !== main) {
    console.log(`The sections reach ${main} with the next release: until then, in a checkout whose AGENTS.md lacks the section, the rules are on origin/${branch}.`);
  }
}

/** The lines each section holds that its template lacks, and what to do. */
function printExtra(extra) {
  for (const file of new Set(extra.map((e) => e.file))) {
    console.log(`${file}'s section has lines the toolkit's template does not have; nothing written:`);
    for (const { line, text } of extra.filter((e) => e.file === file)) console.log(`  line ${line}: ${text}`);
  }
  console.log(`Move the project's own lines to just below ${SECTION_END}, then run again with --drop to let the rest go.`);
}

function main(argv) {
  const at = argv.indexOf('--cwd');
  const cwd = at === -1 ? process.cwd() : argv[at + 1];
  if (!cwd || cwd.startsWith('--')) throw new Error('--cwd needs a folder');
  if (argv.includes('--move')) return mainMove(cwd, argv);
  const dry = argv.includes('--dry-run');
  const drop = argv.includes('--drop');
  const { changes, extra, ref } = refresh(cwd, { apply: !dry, drop });
  if (extra.length && !drop) {
    printExtra(extra);
    if (ref !== null) console.log(lagsDevelop(cwd));
    process.exitCode = 1;
    return;
  }
  if (changes.length === 0) {
    console.log(ref === null ? "nothing to change: the section matches the toolkit's template" : 'nothing to change here: origin/develop holds the settings, and main gets them with the release');
  }
  for (const change of changes) console.log(`${dry ? 'would change' : 'changed'} ${change}`);
  if (ref !== null && changes.length) console.log(lagsDevelop(cwd));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
