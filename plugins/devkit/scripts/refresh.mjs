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
// Usage: node refresh.mjs --cwd <dir> [--dry-run] [--drop]
// Prints each change, or "nothing to change"; named lines or a refusal exit 1.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { projectFile, projectSettings } from './lib/project.mjs';
import { SECTION_END, SECTION_START, extraLines, sectionFor, sectionOf } from './lib/section.mjs';
import { SETTINGS_FILE, SettingsError } from './lib/settings.mjs';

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
  const sections = SECTIONS.filter(([, which]) => split || which === 'claude')
    .map(([file, which]) => [file, sectionChange(file, which, projectFile(projectDir, ref, file), after, { make: split, drop })])
    .filter(([, change]) => change !== null);
  const extra = sections.flatMap(([, change]) => change.extra);
  const changes = sections.map(([, change]) => change.change);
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

function main(argv) {
  const at = argv.indexOf('--cwd');
  const cwd = at === -1 ? process.cwd() : argv[at + 1];
  if (!cwd || cwd.startsWith('--')) throw new Error('--cwd needs a folder');
  const dry = argv.includes('--dry-run');
  const drop = argv.includes('--drop');
  const { changes, extra, ref } = refresh(cwd, { apply: !dry, drop });
  if (extra.length && !drop) {
    for (const file of new Set(extra.map((e) => e.file))) {
      console.log(`${file}'s section has lines the toolkit's template does not have; nothing written:`);
      for (const { line, text } of extra.filter((e) => e.file === file)) console.log(`  line ${line}: ${text}`);
    }
    console.log(`Move the project's own lines to just below ${SECTION_END}, then run again with --drop to let the rest go.`);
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
