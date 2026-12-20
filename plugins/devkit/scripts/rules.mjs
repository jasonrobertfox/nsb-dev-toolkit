#!/usr/bin/env node
// The rules check: every file a session loads as rules for the project, and
// each line in one that names a thing the toolkit retired (lib/retired.mjs)
// or, outside the toolkit's markers, restates a rule of the toolkit's
// sections. It changes nothing. The files: every CLAUDE.md in the repo (root
// and nested), AGENTS.md, CLAUDE.local.md, .claude/rules/**, the project's own
// .claude/skills/**/SKILL.md, and the project's Claude memory notes
// (<Claude home>/projects/<the main checkout's path, encoded>/memory/*.md).
// refresh.mjs --dry-run, the audit and the session-start line read it. Given
// a ref (origin's develop, where refresh writes), the tracked files are read
// as they stand there; untracked files and memory notes are read from disk.
// Usage: node rules.mjs check --cwd <dir> [--json]

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { retiredIn } from './lib/retired.mjs';
import { run } from './lib/run.mjs';
import { SECTION_END, SECTION_START } from './lib/section.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {{ file: string, path: string, line: number, why: string, text: string, tracked: boolean }} Finding */

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates');
/** Words too common to tell one rule from another. */
const COMMON = new Set(['the', 'and', 'for', 'with', 'its', 'are', 'any', 'that', 'this', 'you', 'your', 'one', 'own', 'each', 'into', 'only']);
/** How much of a line's words a section rule must hold for the line to restate it, and the fewest words a line needs. */
const SHARE = 0.7;
const FEWEST = 6;

/** A line's telling words: lower case, three letters or more, the common ones left out. */
const tokens = (text) => new Set(text.toLowerCase().replace(/\{\{\w+\}\}/g, ' ').split(/[^\p{L}\p{N}]+/u)
  .filter((w) => w.length >= 3 && !COMMON.has(w)));

/** The rule lines of both section templates: each `- ` line, with its words. */
function sectionRules() {
  return ['claude-md-section.md', 'agents-md-section.md'].flatMap((name) => readFileSync(join(TEMPLATES, name), 'utf8')
    .split(/\r?\n/).filter((l) => l.startsWith('- ')).map((l) => ({ text: l.slice(2).trim(), words: tokens(l) })));
}

/**
 * The folder Claude Code keeps a project's memory notes in: under the Claude
 * home, `projects/<path>/memory`, the path with every character that is not
 * a letter or a digit as `-`.
 * @param {string} projectDir the project's main checkout
 * @param {string} [home] the Claude home folder: CLAUDE_CONFIG_DIR, else ~/.claude
 */
export function memoryFolder(projectDir, home = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')) {
  return join(home, 'projects', resolve(projectDir).replace(/[^a-zA-Z0-9]/g, '-'), 'memory');
}

/** Whether a repo path is one a session loads as rules. */
function isRulesFile(path) {
  if (path.startsWith('.claude/worktrees/') || /(^|\/)node_modules\//.test(path)) return false;
  const name = path.split('/').pop();
  return name === 'CLAUDE.md' || path === 'AGENTS.md' || path === 'CLAUDE.local.md'
    || path.startsWith('.claude/rules/') || (path.startsWith('.claude/skills/') && name === 'SKILL.md');
}

/**
 * Every rules file of the project and the lines in them to look at.
 * @param {string} projectDir any folder of the project
 * @param {{ home?: string, ref?: string | null, exec?: Exec }} [opts]  ref: read the tracked files as they stand at it
 * @returns {{ files: string[], findings: Finding[] }}
 */
export function rulesCheck(projectDir, { home, ref = null, exec = run } = {}) {
  const git = (...args) => exec('git', args, { cwd: projectDir });
  const top = resolve(git('rev-parse', '--show-toplevel'));
  const main = dirname(resolve(top, git('rev-parse', '--path-format=absolute', '--git-common-dir')));
  const listed = (...args) => git('ls-files', '-z', ...args).split('\0').filter(Boolean);
  const tracked = new Set(ref === null ? listed() : git('ls-tree', '-r', '-z', '--name-only', ref).split('\0').filter(Boolean));
  const inRepo = [...new Set([...tracked, ...listed('--others', '--exclude-standard'), ...(existsSync(join(top, 'CLAUDE.local.md')) ? ['CLAUDE.local.md'] : [])])]
    .filter(isRulesFile).sort();
  const memory = memoryFolder(main, home);
  const notes = existsSync(memory) ? readdirSync(memory).filter((n) => n.endsWith('.md')).sort().map((n) => join(memory, n)) : [];
  const rules = sectionRules();
  const findings = [];
  const read = (file, path, isTracked) => {
    let inside = false;
    const text = isTracked && ref !== null ? git('show', `${ref}:${file}`) : readFileSync(path, 'utf8');
    text.split(/\r?\n/).forEach((raw, at) => {
      if (raw.includes(SECTION_START)) inside = true;
      const text = raw.trim();
      const found = { file, path, line: at + 1, text, tracked: isTracked };
      const gone = retiredIn(text);
      if (gone.length) findings.push({ ...found, why: `names ${gone.map((g) => g.name).join(' and ')}, which the toolkit retired` });
      else if (!inside) {
        const words = tokens(text);
        const rule = words.size >= FEWEST && rules.find((r) => [...words].filter((w) => r.words.has(w)).length / words.size >= SHARE);
        if (rule) {
          const start = rule.text.split(/\s+/).slice(0, 3).join(' ').replace(/[,.;:]+$/, '');
          findings.push({ ...found, why: `restates the toolkit's section rule "${start}…"` });
        }
      }
      if (raw.includes(SECTION_END)) inside = false;
    });
  };
  for (const file of inRepo) read(file, join(top, file), tracked.has(file));
  for (const path of notes) read(path, path, false);
  return { files: [...inRepo, ...notes], findings };
}

/** A finding as one line: `file:line: why: text`. */
export const findingLine = (f) => `${f.file}:${f.line}: ${f.why}: ${f.text}`;

const USAGE = 'Usage: rules.mjs check --cwd <dir> [--json]';

function main(argv) {
  if (argv[0] !== 'check') throw new Error(USAGE);
  const at = argv.indexOf('--cwd');
  const cwd = at === -1 ? process.cwd() : argv[at + 1];
  if (!cwd || cwd.startsWith('--')) throw new Error(`--cwd needs a folder. ${USAGE}`);
  const done = rulesCheck(cwd);
  if (argv.includes('--json')) console.log(JSON.stringify(done, null, 2));
  else if (!done.findings.length) console.log('The rules files name nothing retired and restate no section rule.');
  else for (const f of done.findings) console.log(findingLine(f));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
