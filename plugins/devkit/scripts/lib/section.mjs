// The toolkit's section of a project's CLAUDE.md, and what "behind" means: one
// answer for the audit, new-project, the session-start line and refresh.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECTION_START = '<!-- devkit:start -->';
export const SECTION_END = '<!-- devkit:end -->';

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates', 'claude-md-section.md');

const unix = (text) => text.replace(/\r\n/g, '\n');

/** Names as prose: `a`; `a` or `b`; `a`, `b` or `c`. */
function orList(names) {
  const quoted = names.map((n) => `\`${n}\``);
  return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1)}`;
}

/**
 * The toolkit's section, filled for the project, with `\n` line endings and
 * one at the end. `{{base}}` is the branch work is cut from (`develop` where
 * the project names one, else `main`); `{{live}}` the branches only the
 * session that ships pushes: main, develop where named, and production, named
 * even where the project has none, since the guard stops it anyway.
 * @param {{ project: string, commands: { check: string | null }, branches?: { main?: string, develop?: string | null, production?: string | null } }} settings
 * @returns {string}
 */
export function filledSection(settings) {
  const main = settings.branches?.main ?? 'main';
  const develop = settings.branches?.develop ?? null;
  const production = settings.branches?.production ?? 'production';
  const text = unix(readFileSync(TEMPLATE, 'utf8'))
    .replaceAll('{{project}}', () => settings.project)
    .replaceAll('{{check}}', () => settings.commands?.check ?? '')
    .replaceAll('{{base}}', () => develop ?? main)
    .replaceAll('{{live}}', () => orList([main, develop, production].filter(Boolean)));
  return `${text.trimEnd()}\n`;
}

/**
 * The section in `text`, from its start marker through its end marker (or to
 * the end when there is none), with `\n` line endings and trimmed; null when
 * there is no start marker.
 * @param {string} text
 * @returns {string | null}
 */
export function sectionOf(text) {
  const body = unix(text);
  const start = body.indexOf(SECTION_START);
  if (start === -1) return null;
  const end = body.indexOf(SECTION_END, start);
  return (end === -1 ? body.slice(start) : body.slice(start, end + SECTION_END.length)).trim();
}

/**
 * The lines of `text`'s section that the template, filled for the project,
 * does not have: a project's own line, or a rule the toolkit has since
 * changed or let go. Bounded as `sectionOf` bounds it; compared trimmed,
 * blank lines and the markers skipped. `line` counts from 1 in `text`.
 * @param {string} text  a whole CLAUDE.md
 * @param {Parameters<typeof filledSection>[0]} settings
 * @returns {{ line: number, text: string }[]}
 */
export function extraLines(text, settings) {
  const lines = unix(text).split('\n');
  const start = lines.findIndex((l) => l.includes(SECTION_START));
  if (start === -1) return [];
  const template = new Set(filledSection(settings).split('\n').map((l) => l.trim()));
  const extra = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.includes(SECTION_END)) break;
    if (line !== '' && !template.has(line)) extra.push({ line: i + 1, text: line });
  }
  return extra;
}

/** `0.12.3` or `v0.12.3` as numbers; null when it is not such a version. */
function versionParts(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? '').trim());
  return match ? match.slice(1).map(Number) : null;
}

/**
 * Whether version `a` is older than `b`; false when either is not an X.Y.Z version.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function olderVersion(a, b) {
  const [pa, pb] = [versionParts(a), versionParts(b)];
  if (!pa || !pb) return false;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i];
  return false;
}

/**
 * Where a project is behind the toolkit: its CLAUDE.md section differs from
 * the template filled for it, or its toolkit is older than what projects need.
 * A missing CLAUDE.md or section is not behind here: adopt adds it.
 * @param {string} projectDir
 * @param {{ project: string, toolkit: string, commands: { check: string | null } }} settings
 * @param {string} projectsNeed
 * @param {{ claudeMd?: string | null }} [opts]  `claudeMd`: the CLAUDE.md to compare, read where the settings were
 *   (lib/project.mjs's `projectFile`), null for none there; left out, the folder's own file is read.
 * @returns {{ section: boolean, version: boolean }}
 */
export function behind(projectDir, settings, projectsNeed, { claudeMd } = {}) {
  let have = null;
  if (claudeMd !== undefined) have = claudeMd === null ? null : sectionOf(claudeMd);
  else {
    try {
      have = sectionOf(readFileSync(join(projectDir, 'CLAUDE.md'), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  return {
    section: have !== null && have !== filledSection(settings).trim(),
    version: olderVersion(settings.toolkit, projectsNeed),
  };
}
