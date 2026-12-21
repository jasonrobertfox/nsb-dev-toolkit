// The toolkit's section of a project's CLAUDE.md and AGENTS.md: the template
// filled for the project, and the file with it put in place of the one there.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECTION_START = '<!-- devkit:start -->';
export const SECTION_END = '<!-- devkit:end -->';

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates');
/** Each section's template, by the file it goes in. */
const TEMPLATE = { 'CLAUDE.md': 'claude-md-section.md', 'AGENTS.md': 'agents-md-section.md' };
/** The toolkit's own repo name: there the toolkit is the project's own `plugins/devkit`. */
const TOOLKIT_REPO = 'nsb-dev-toolkit';

const unix = (text) => String(text).replace(/\r\n/g, '\n');

/**
 * The section for `file` (`CLAUDE.md` or `AGENTS.md`), filled for the project,
 * `\n` line endings, ending in one.
 * @param {'CLAUDE.md' | 'AGENTS.md'} file
 * @param {{ project: string, acronym?: string, repo?: string, commands?: { check?: string | null } }} settings
 * @returns {string}
 */
export function filledSection(file, settings) {
  const own = String(settings.repo ?? '').split('/').pop() === TOOLKIT_REPO;
  const text = unix(readFileSync(join(TEMPLATES, TEMPLATE[file]), 'utf8'))
    .replaceAll('{{project}}', () => settings.project)
    .replaceAll('{{acronym}}', () => settings.acronym ?? settings.project)
    .replaceAll('{{toolkit}}', () => (own ? 'plugins/devkit' : `../${TOOLKIT_REPO}/plugins/devkit`))
    .replaceAll('{{check}}', () => settings.commands?.check || 'the project\'s tests');
  return `${text.trimEnd()}\n`;
}

/**
 * `text` with `section` in place of the one between the markers, or added at
 * the end when it has none. Everything outside the markers is kept as it is.
 * @param {string} text  the file as it is ('' for a new one)
 * @param {string} section
 * @returns {string}
 */
export function withSection(text, section) {
  const lines = unix(text).split('\n');
  const start = lines.findIndex((l) => l.includes(SECTION_START));
  if (start === -1) return `${unix(text).trimEnd()}${text.trim() ? '\n\n' : ''}${section}`;
  const end = lines.findIndex((l, i) => i > start && l.includes(SECTION_END));
  const after = end === -1 ? [] : lines.slice(end + 1);
  return [...lines.slice(0, start), section.trimEnd(), ...after].join('\n');
}
