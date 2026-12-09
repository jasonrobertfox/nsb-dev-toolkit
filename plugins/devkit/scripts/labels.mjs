#!/usr/bin/env node
// The five status labels on a repo's issues.
// Usage: node labels.mjs ensure --repo <owner/name>
//        node labels.mjs set <issue> <status> --repo <owner/name>

import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

const LABELS = [
  { name: 'planned', color: 'c5def5', description: 'Planned: not started yet' },
  { name: 'building', color: 'fbca04', description: 'Being built on a branch' },
  { name: 'to-look', color: 'd93f0b', description: 'Built and waiting for a look' },
  { name: 'handed-over', color: '5319e7', description: 'Handed over for the next release' },
  { name: 'in-release', color: '0e8a16', description: 'Merged into the next release, not shipped yet' },
];

/** The five status labels, in the order a feature moves through them. */
export const STATUS_LABELS = Object.freeze(LABELS.map((label) => label.name));

/**
 * Create whichever of the five status labels the repo lacks. Other labels
 * are left alone.
 * @param {string} repo  owner/name
 * @param {Exec} exec
 * @returns {{ created: string[] }}
 */
export function ensureLabels(repo, exec) {
  const existing = new Set(
    JSON.parse(exec('gh', ['label', 'list', '--repo', repo, '--json', 'name', '--limit', '1000']))
      .map((label) => label.name),
  );
  const created = [];
  for (const { name, color, description } of LABELS) {
    if (existing.has(name)) continue;
    exec('gh', ['label', 'create', name, '--repo', repo, '--color', color, '--description', description]);
    created.push(name);
  }
  return { created };
}

/**
 * Give an issue one status: add that label and remove the other four, in one call.
 * @param {string} repo  owner/name
 * @param {number} issue
 * @param {string} status  one of STATUS_LABELS
 * @param {Exec} exec
 */
export function setStatus(repo, issue, status, exec) {
  if (!STATUS_LABELS.includes(status)) {
    throw new Error(`"${status}" is not a status; use one of ${STATUS_LABELS.join(', ')}`);
  }
  const others = STATUS_LABELS.filter((label) => label !== status);
  exec('gh', [
    'issue', 'edit', String(issue), '--repo', repo,
    '--add-label', status, '--remove-label', others.join(','),
  ]);
}

function main(argv) {
  const repoAt = argv.indexOf('--repo');
  const repo = repoAt === -1 ? undefined : argv[repoAt + 1];
  const rest = repoAt === -1 ? argv : argv.filter((_, i) => i !== repoAt && i !== repoAt + 1);
  const [command, ...args] = rest;

  if (command !== 'ensure' && command !== 'set') {
    throw new Error('usage: labels.mjs ensure|set ... --repo <owner/name>; the command must be ensure or set');
  }
  if (!repo || repo.startsWith('--')) throw new Error('--repo needs an owner/name');

  if (command === 'ensure') {
    const { created } = ensureLabels(repo, run);
    console.log(created.length ? `created: ${created.join(', ')}` : 'all five status labels exist');
    return;
  }

  const [issueText, status] = args;
  if (!/^[1-9]\d*$/.test(issueText ?? '')) {
    throw new Error(`set needs an issue number, not "${issueText ?? ''}"`);
  }
  setStatus(repo, Number(issueText), status, run);
  console.log(`#${issueText} is now ${status}`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
