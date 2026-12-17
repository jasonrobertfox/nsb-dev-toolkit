// The toolkit's sections of a project's CLAUDE.md and AGENTS.md, for the
// audit, new-project and refresh. The CLAUDE.md section is for cloud
// sessions, which have no plugin; the AGENTS.md section, in a project whose
// roles are split, for any other agent (Codex), which reads it every turn. A
// local Claude session reads the rules from the plugin, so a section that lags
// its template is brought up with the project's next release, never as a patch.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECTION_START = '<!-- devkit:start -->';
export const SECTION_END = '<!-- devkit:end -->';

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates');
/** The template of each section, by the file it goes in: `claude` for CLAUDE.md, `agents` for AGENTS.md. */
const TEMPLATE = { claude: join(TEMPLATES, 'claude-md-section.md'), agents: join(TEMPLATES, 'agents-md-section.md') };

/** The toolkit's own repo name: there the toolkit is the project's own `plugins/devkit`. */
const TOOLKIT_REPO = 'nsb-dev-toolkit';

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
  return filled(TEMPLATE.claude, settings);
}

/**
 * The toolkit's AGENTS.md section, filled as `filledSection` fills its own,
 * plus `{{toolkit}}`: where the toolkit's plugin folder is, from the
 * project's main checkout. The toolkit's clone is the `nsb-dev-toolkit`
 * folder beside the project; in the toolkit itself it is `plugins/devkit`.
 * No absolute path is written, so the file is the same on every computer.
 * @param {Parameters<typeof filledSection>[0] & { repo?: string }} settings
 * @returns {string}
 */
export function filledAgentsSection(settings) {
  return filled(TEMPLATE.agents, settings);
}

/** A section's template at `file`, filled for the project. */
function filled(file, settings) {
  const main = settings.branches?.main ?? 'main';
  const develop = settings.branches?.develop ?? null;
  const production = settings.branches?.production ?? 'production';
  const own = String(settings.repo ?? '').split('/').pop() === TOOLKIT_REPO;
  const text = unix(readFileSync(file, 'utf8'))
    .replaceAll('{{project}}', () => settings.project)
    .replaceAll('{{toolkit}}', () => (own ? 'plugins/devkit' : `../${TOOLKIT_REPO}/plugins/devkit`))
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

/** The section `which` names (`claude` or `agents`), filled for the project. */
export function sectionFor(which, settings) {
  if (!(which in TEMPLATE)) throw new Error(`no section ${which}`);
  return filled(TEMPLATE[which], settings);
}

/**
 * The lines of `text`'s section that the template, filled for the project,
 * does not have: a project's own line, or a rule the toolkit has since
 * changed or let go. Bounded as `sectionOf` bounds it; compared trimmed,
 * blank lines and the markers skipped. `line` counts from 1 in `text`.
 * @param {string} text  a whole CLAUDE.md
 * @param {Parameters<typeof filledSection>[0]} settings
 * @param {'claude' | 'agents'} [which]  the file's template: CLAUDE.md's, or AGENTS.md's
 * @returns {{ line: number, text: string }[]}
 */
export function extraLines(text, settings, which = 'claude') {
  const lines = unix(text).split('\n');
  const start = lines.findIndex((l) => l.includes(SECTION_START));
  if (start === -1) return [];
  const template = new Set(sectionFor(which, settings).split('\n').map((l) => l.trim()));
  const extra = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.includes(SECTION_END)) break;
    if (line !== '' && !template.has(line)) extra.push({ line: i + 1, text: line });
  }
  return extra;
}
