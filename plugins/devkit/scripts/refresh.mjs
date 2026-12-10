#!/usr/bin/env node
// Bring a project that is behind the toolkit up to it: its CLAUDE.md section,
// rewritten from the toolkit's template, and its settings' toolkit, set to this
// toolkit's version. Forward only. The session that ships for the project
// commits what it writes and ships it as a patch (/devkit:refresh).
// Usage: node refresh.mjs --cwd <dir> [--dry-run]
// Prints each change, or "nothing behind"; a refusal exits 1.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { isMain } from './lib/main.mjs';
import { SECTION_END, SECTION_START, behind, filledSection, olderVersion } from './lib/section.mjs';
import { SETTINGS_FILE, SettingsError, readSettings } from './lib/settings.mjs';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');

/** `text` with its toolkit section replaced by `section`, in the file's own line endings. */
function withSection(text, section) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = text.indexOf(SECTION_START);
  const endAt = text.indexOf(SECTION_END, start);
  const end = endAt === -1 ? text.length : endAt + SECTION_END.length;
  return text.slice(0, start) + section.trimEnd().replace(/\n/g, eol) + text.slice(end);
}

/**
 * The settings file's text with only its toolkit value changed, so the file
 * keeps its own layout; throws when that would change anything else.
 */
function withToolkit(text, version) {
  const next = text.replace(/("toolkit"\s*:\s*")[^"\\]*(")/, (all, before, after) => `${before}${version}${after}`);
  if (!isDeepStrictEqual(JSON.parse(next), { ...JSON.parse(text), toolkit: version })) {
    throw new Error(`${SETTINGS_FILE} could not be changed safely: set toolkit to ${version} by hand`);
  }
  return next;
}

/**
 * Bring the project up when it is behind (lib/section.mjs's `behind`), never
 * down: a project on a newer toolkit is left as it is. Every write is worked
 * out before any is made, so a refusal writes nothing.
 * @param {string} projectDir
 * @param {{ toolkitVersion: string, projectsNeed: string, apply: boolean }} opts
 * @returns {{ changes: string[] }}
 */
export function refresh(projectDir, { toolkitVersion, projectsNeed, apply }) {
  let settings;
  try {
    settings = readSettings(projectDir);
  } catch (err) {
    if (err instanceof SettingsError && err.code === 'missing') throw new Error(`${projectDir} is not on the toolkit: /devkit:adopt brings it on`);
    throw err;
  }
  if (olderVersion(toolkitVersion, settings.toolkit)) {
    return { changes: [`the project is on toolkit ${settings.toolkit}, newer than this toolkit's ${toolkitVersion}: nothing written`] };
  }
  const lag = behind(projectDir, settings, projectsNeed);
  const writes = [];
  const changes = [];
  if (lag.section) {
    const file = join(projectDir, 'CLAUDE.md');
    writes.push([file, withSection(readFileSync(file, 'utf8'), filledSection(settings))]);
    changes.push("CLAUDE.md's section, from the toolkit's template");
  }
  if ((lag.section || lag.version) && olderVersion(settings.toolkit, toolkitVersion)) {
    const file = join(projectDir, SETTINGS_FILE);
    writes.push([file, withToolkit(readFileSync(file, 'utf8'), toolkitVersion)]);
    changes.push(`${SETTINGS_FILE}'s toolkit, ${settings.toolkit} to ${toolkitVersion}`);
  }
  if (apply) for (const [file, text] of writes) writeFileSync(file, text);
  return { changes };
}

function main(argv) {
  const at = argv.indexOf('--cwd');
  const cwd = at === -1 ? process.cwd() : argv[at + 1];
  if (!cwd || cwd.startsWith('--')) throw new Error('--cwd needs a folder');
  const dry = argv.includes('--dry-run');
  const { version } = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'));
  const projectsNeed = String(JSON.parse(readFileSync(join(PLUGIN, 'config.json'), 'utf8')).projectsNeed ?? '');
  const { changes } = refresh(cwd, { toolkitVersion: version, projectsNeed, apply: !dry });
  if (changes.length === 0) console.log('nothing behind');
  for (const change of changes) console.log(change.startsWith('the project is on') ? change : `${dry ? 'would change' : 'changed'} ${change}`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
