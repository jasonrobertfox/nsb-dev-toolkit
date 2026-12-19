#!/usr/bin/env node
// Status labels and the separate work type and area of each issue.
// Usage: node labels.mjs ensure --repo <owner/name>
//        node labels.mjs set <issue> <status> --repo <owner/name>
//        node labels.mjs classify <issue> "<work type>" "<area>" --repo <owner/name>

import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

const LABELS = [
  { name: 'planned', color: 'c5def5', description: "Taken into a release's planning; not started yet" },
  { name: 'building', color: 'fbca04', description: 'Being built on its branch' },
  { name: 'to-look', color: 'd93f0b', description: 'Waiting on Jason to look: a plan, a prototype or a screen' },
  { name: 'finished', color: '0e8a16', description: 'On develop and checked; ships with the next release' },
];

/** The four status labels, in the order a feature moves through them. */
export const STATUS_LABELS = Object.freeze(LABELS.map((label) => label.name));

/** The labels the toolkit no longer uses, each with the status its issues move to. */
export const RETIRED_LABELS = Object.freeze({ 'handed-over': 'building', 'in-release': 'finished' });

/** Every label a status replaces: the other statuses and the old ones. */
const othersThan = (status) => [...STATUS_LABELS, ...Object.keys(RETIRED_LABELS)].filter((label) => label !== status);

const listLabels = (repo, exec) => JSON.parse(exec('gh', ['label', 'list', '--repo', repo, '--json', 'name,description', '--limit', '1000']));

/** Work types describe outcomes, independently of branch kinds and status. */
export const WORK_TYPES = Object.freeze([
  'UX improvement', 'architecture', 'feature', 'bug', 'content', 'validation', 'maintenance', 'research',
]);

const workType = (value) => WORK_TYPES.find((t) => t.toLowerCase() === value.toLowerCase());
const validArea = (value) => value.length > 0 && !/[,"\r\n]/.test(value);
const keyOf = (name) => name.toLowerCase().replace(/^(type|area):\s*/, '$1:').trimEnd();
const classified = (labels) => labels.map((l) => l.name).filter((name) => /^(type|area):/i.test(name));

/** Read GitHub labels without guessing between conflicting assignments. */
export function classificationOf(labels = []) {
  const names = classified(labels);
  const classificationProblems = [];
  function one(kind, parse) {
    const matches = names.filter((name) => keyOf(name).startsWith(`${kind}:`));
    if (matches.length !== 1) {
      classificationProblems.push(matches.length ? `multiple ${kind} labels` : `missing ${kind}`);
      return null;
    }
    const value = parse(matches[0].slice(kind.length + 1).trim());
    if (!value) classificationProblems.push(`invalid ${kind}`);
    return value || null;
  }
  return { type: one('type', workType), area: one('area', (v) => validArea(v) && v), classificationProblems };
}

/**
 * Apply just the differences to an issue. Keep the repo's spelling, including
 * a space after the prefix. A repeat never creates, edits or comments.
 * @param {string} repo
 * @param {number} issue
 * @param {string} type
 * @param {string} area
 * @param {Exec} exec
 */
export function classifyIssue(repo, issue, type, area, exec = run) {
  const canonical = workType(type.trim());
  if (!canonical) throw new Error(`unknown work type: use ${WORK_TYPES.join(', ')}`);
  if (!validArea(area.trim())) throw new Error('give an area name without commas, quotes or line breaks');
  const { labels } = JSON.parse(exec('gh', ['issue', 'view', String(issue), '--repo', repo, '--json', 'labels']));
  const current = classified(labels);
  const desired = [`type:${canonical}`, `area:${area.trim()}`];
  const matches = (label) => (name) => keyOf(name) === keyOf(label);
  const keep = desired.map((label) => current.find(matches(label)));
  const remove = current.filter((name) => !keep.includes(name));
  // gh issue edit splits on commas. Never let a malformed old label remove an unrelated one.
  if (remove.some((name) => /[,"\r\n]/.test(name))) throw new Error(`#${issue} has a label unsafe to remove as a list`);
  const add = [];
  if (keep.includes(undefined)) {
    const existing = classified(listLabels(repo, exec));
    for (const [i, label] of desired.entries()) {
      if (keep[i]) continue;
      const found = existing.find(matches(label));
      if (!found) {
        exec('gh', ['label', 'create', label, '--repo', repo, '--color', i === 0 ? 'dcebf2' : 'e2d2ad',
          '--description', i === 0 ? 'Primary work type' : 'Project area']);
      }
      add.push(found ?? label);
    }
  }
  if (!add.length && !remove.length) return false;
  exec('gh', ['issue', 'edit', String(issue), '--repo', repo,
    ...(add.length ? ['--add-label', add.join(',')] : []), ...(remove.length ? ['--remove-label', remove.join(',')] : [])]);
  return true;
}

/**
 * Bring a repo's status labels to the standard's four: an old label's open
 * issues move to the status it became and the old label is deleted, except
 * that in-release is renamed to finished when finished does not exist yet, so
 * every issue carrying it keeps it. Then whichever of the four is missing is
 * created, and a status label whose description is out of date is brought up
 * to date. Other labels are left alone. Safe to run again: it then changes nothing.
 * @param {string} repo  owner/name
 * @param {Exec} exec
 * @returns {{ created: string[], moved: number[], removed: string[] }}
 */
export function ensureLabels(repo, exec) {
  const listed = listLabels(repo, exec);
  const existing = new Set(listed.map((label) => label.name));
  const moved = [];
  const removed = [];
  for (const [old, status] of Object.entries(RETIRED_LABELS)) {
    if (!existing.has(old)) continue;
    if (!existing.has(status)) {
      const { color, description } = LABELS.find((label) => label.name === status);
      exec('gh', ['label', 'edit', old, '--repo', repo, '--name', status, '--color', color, '--description', description]);
      existing.add(status);
    } else {
      const issues = JSON.parse(exec('gh', [
        'issue', 'list', '--label', old, '--repo', repo, '--state', 'open', '--json', 'number', '--limit', '1000',
      ]));
      for (const { number } of issues) {
        setStatus(repo, number, status, exec);
        moved.push(number);
      }
      exec('gh', ['label', 'delete', old, '--repo', repo, '--yes']);
    }
    existing.delete(old);
    removed.push(old);
  }
  // A status label made by an older toolkit says what the standard says now.
  for (const { name, description } of LABELS) {
    const have = listed.find((label) => label.name === name);
    if (have && typeof have.description === 'string' && have.description !== description) {
      exec('gh', ['label', 'edit', name, '--repo', repo, '--description', description]);
    }
  }
  const created = [];
  for (const { name, color, description } of LABELS) {
    if (existing.has(name)) continue;
    exec('gh', ['label', 'create', name, '--repo', repo, '--color', color, '--description', description]);
    created.push(name);
  }
  return { created, moved, removed };
}

/**
 * Give an issue one status: add that label and remove the other statuses
 * and the old labels, in one call.
 * @param {string} repo  owner/name
 * @param {number} issue
 * @param {string} status  one of STATUS_LABELS
 * @param {Exec} exec
 */
export function setStatus(repo, issue, status, exec) {
  if (!STATUS_LABELS.includes(status)) {
    throw new Error(`"${status}" is not a status; use one of ${STATUS_LABELS.join(', ')}`);
  }
  // gh refuses the whole edit when asked to remove a label the repo does not have (an old label once
  // ensure has deleted it, or a new one before ensure has run), so each such label is left out and it goes again.
  let others = othersThan(status);
  for (;;) {
    try {
      exec('gh', [
        'issue', 'edit', String(issue), '--repo', repo,
        '--add-label', status, ...(others.length ? ['--remove-label', others.join(',')] : []),
      ]);
      return;
    } catch (err) {
      const missing = /'([^']+)' not found/.exec(err.message)?.[1];
      if (!missing || !others.includes(missing)) throw err;
      others = others.filter((label) => label !== missing);
    }
  }
}

function main(argv) {
  const repoAt = argv.indexOf('--repo');
  const repo = repoAt === -1 ? undefined : argv[repoAt + 1];
  const rest = repoAt === -1 ? argv : argv.filter((_, i) => i !== repoAt && i !== repoAt + 1);
  const [command, ...args] = rest;

  if (!['ensure', 'set', 'classify'].includes(command)) {
    throw new Error('usage: labels.mjs ensure|set|classify ... --repo <owner/name>; use ensure or set for status, classify for type and area');
  }
  if (!repo || repo.startsWith('--')) throw new Error('--repo needs an owner/name');

  if (command === 'ensure') {
    const { created, moved, removed } = ensureLabels(repo, run);
    const said = [
      removed.length && `moved off: ${removed.join(', ')}`,
      moved.length && `issues moved: ${moved.map((n) => `#${n}`).join(', ')}`,
      created.length && `created: ${created.join(', ')}`,
    ].filter(Boolean);
    console.log(said.length ? said.join('; ') : 'the four status labels are as the standard says');
    return;
  }

  const [issueText, status] = args;
  if (!/^[1-9]\d*$/.test(issueText ?? '')) {
    throw new Error(`${command} needs an issue number, not "${issueText ?? ''}"`);
  }
  if (command === 'classify') {
    if (args.length !== 3) throw new Error('classify needs an issue number, work type and area name');
    const changed = classifyIssue(repo, Number(issueText), args[1], args[2]);
    console.log(`#${issueText} ${changed ? 'classified' : 'unchanged'}`);
    return;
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
