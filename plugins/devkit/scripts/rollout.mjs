#!/usr/bin/env node
// A toolkit release's rollout: refresh.mjs in every project on the toolkit
// under the projects folder (config.json's projectsRoot), one after another,
// so one yes to the release leaves each project's sections current. ship.mjs
// runs it after shipping the toolkit, from the shipped code; the Architect's
// ship line shows its dry run. Each project is its own child process running
// the given refresh.mjs, read through its --json: one that stops or fails
// stops nothing else. A project stops only on lines it wrote in a section
// (refresh's own rule), listed with how to keep or let them go; the lines the
// rules check names are counted for Jason and never changed here.
// Usage: node rollout.mjs --pr|--dry-run [--root <dir>]
// Prints the report; exits 1 only when it could not run at all.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectsUnder } from './dashboard.mjs';
import { isMain } from './lib/main.mjs';
import { SECTION_END } from './lib/section.mjs';

/** @typedef {(script: string, args: string[]) => { status: number | null, stdout: string, stderr: string }} NodeRunner */
/**
 * @typedef {{ name: string, folder: string, state: 'merged' | 'current' | 'would' | 'stopped' | 'failed',
 *   version?: string, steps: string[], extra: { file: string, line: number, text: string }[],
 *   rules: { file: string, line: number, tracked: boolean }[], pullRequest: { number: number, url: string } | null,
 *   problems: string[], error?: string }} Outcome
 */

const HERE = dirname(fileURLToPath(import.meta.url));
/** This toolkit's refresh.mjs: the shipped one when this file is the shipped one. */
const REFRESH = join(HERE, 'refresh.mjs');
const CONFIG = join(HERE, '..', 'config.json');

/** How long one project's refresh may take before it counts as failed. */
const PER_PROJECT_MS = 10 * 60 * 1000;

/** Run a node script, its output captured; one that runs past PER_PROJECT_MS is stopped. */
function nodeRun(script, args) {
  const child = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: PER_PROJECT_MS });
  return { status: child.status, stdout: child.stdout ?? '', stderr: child.error ? child.error.message : (child.stderr ?? '') };
}

/** The first line of `text` that says something. */
const firstLine = (text) => text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';

/**
 * Refresh every project on the toolkit under `root`.
 * @param {{ root: string, apply: boolean, refreshScript?: string, runNode?: NodeRunner, projects?: string[] }} opts
 * @returns {Outcome[]}
 */
export function rollout({ root, apply, refreshScript = REFRESH, runNode = nodeRun, projects = projectsUnder(root) }) {
  return projects.map((folder) => {
    const base = { name: basename(folder), folder, steps: [], extra: [], rules: [], pullRequest: null, problems: [] };
    const ran = runNode(refreshScript, [apply ? '--pr' : '--dry-run', '--json', '--cwd', folder]);
    let said;
    try {
      said = JSON.parse(firstLine(ran.stdout));
    } catch {
      return { ...base, state: 'failed', error: firstLine(ran.stderr) || firstLine(ran.stdout) || `refresh.mjs exited ${ran.status}` };
    }
    const state = said.stopped ? 'stopped' : !said.steps.length ? 'current' : said.pullRequest || said.applied ? 'merged' : 'would';
    return {
      ...base, state, version: said.version, steps: said.steps, extra: said.extra, rules: said.rules,
      pullRequest: said.pullRequest, problems: said.problems ?? [],
    };
  });
}

/** `n` and the noun, plural past one. */
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * The rollout as lines for Jason.
 * @param {Outcome[]} outcomes
 * @param {{ apply: boolean }} opts
 * @returns {string[]}
 */
export function report(outcomes, { apply }) {
  const version = outcomes.find((o) => o.version)?.version ?? '?';
  const lines = [`Toolkit v${version} ${apply ? 'rolled out' : 'would roll out'} to ${count(outcomes.length, 'project')}:`];
  for (const o of outcomes) {
    if (o.state === 'failed') lines.push(`  ${o.name}: failed: ${o.error}`);
    else if (o.state === 'current') lines.push(`  ${o.name}: already current`);
    else if (o.state === 'would') lines.push(`  ${o.name}: would ${o.steps.join('; ')}`);
    else if (o.state === 'merged') {
      lines.push(`  ${o.name}: ${o.pullRequest ? `sections brought up, pull request #${o.pullRequest.number} merged (${o.pullRequest.url})` : o.steps.join('; ')}`);
    } else {
      const one = o.extra.length === 1;
      lines.push(`  ${o.name}: ${apply ? 'stopped, nothing changed' : 'would stop'}: ${count(o.extra.length, 'line')} the project wrote`);
      for (const e of o.extra) lines.push(`      ${e.file} line ${e.line}: ${e.text}`);
      lines.push(`    to keep ${one ? 'it' : 'them'}, move ${one ? 'it' : 'them'} below ${SECTION_END}; to let ${one ? 'it' : 'them'} go, refresh.mjs --pr --drop there`);
    }
    for (const problem of o.problems) lines.push(`    ${problem}`);
  }
  const named = outcomes.filter((o) => o.rules.length);
  if (named.length) {
    lines.push('Lines the rules check names, left for Jason (refresh --dry-run in the project lists them):');
    for (const o of named) {
      const tracked = o.rules.filter((r) => r.tracked).map((r) => `${r.file} line ${r.line}`);
      const untracked = o.rules.length - tracked.length;
      const parts = [...tracked, ...(untracked ? [`${untracked} untracked: a memory note or local file`] : [])];
      lines.push(`  ${o.name}: ${o.rules.length} (${parts.join(', ')})`);
    }
  }
  return lines;
}

const USAGE = 'Usage: rollout.mjs --pr|--dry-run [--root <dir>]';

function main(argv) {
  const apply = argv.includes('--pr');
  if (apply === argv.includes('--dry-run')) throw new Error(USAGE);
  const at = argv.indexOf('--root');
  const root = at === -1 ? JSON.parse(readFileSync(CONFIG, 'utf8')).projectsRoot : argv[at + 1];
  if (!root || root.startsWith('--')) throw new Error(`--root needs a folder. ${USAGE}`);
  for (const line of report(rollout({ root, apply }), { apply })) console.log(line);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
