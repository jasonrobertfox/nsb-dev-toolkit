#!/usr/bin/env node
// A branch, session or release name, printed on its own line.
// Usage: node names.mjs branch <feat|fix|chore> <issue> "<title>"
//        node names.mjs title <issue> "<title>"
//        node names.mjs release <vX.Y.Z>
//        node names.mjs manager <vX.Y.Z>
//        node names.mjs architect <vX.Y.Z> [--cwd <dir>]
//        node names.mjs builder <issue> "<topic>" [--cwd <dir>]
//        node names.mjs integrator <vX.Y.Z> [--cwd <dir>]
// The last three read the project's acronym from its settings at --cwd (default: here).

import { isMain } from './lib/main.mjs';
import {
  architectTitle, branchName, builderTitle, integratorTitle, managerTitle, releaseBranch, sessionTitle, slug,
} from './lib/names.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';

const KINDS = ['feat', 'fix', 'chore'];

/** The issue number in `text`, or an error saying it is not one. */
function issueNumber(text) {
  if (!/^[1-9]\d*$/.test(text ?? '')) throw new Error(`needs an issue number, not "${text ?? ''}"`);
  return Number(text);
}

/** `version` when it is like `v0.47.0`, or an error saying it is not. */
function versionOf(text) {
  if (!/^v\d+\.\d+\.\d+$/.test(text ?? '')) throw new Error(`needs a version like vX.Y.Z, not "${text ?? ''}"`);
  return text;
}

/** The top of the git checkout holding `dir`, or `dir` itself outside one. */
function projectDir(dir) {
  try {
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

/** The project's acronym, from its settings at `cwd`. */
function acronymAt(cwd) {
  return projectSettings(projectDir(cwd)).settings.acronym;
}

/** The name the arguments ask for. */
function nameFor(argv) {
  const at = argv.indexOf('--cwd');
  let cwd = '.';
  if (at !== -1) {
    cwd = argv[at + 1];
    if (!cwd || cwd.startsWith('--')) throw new Error('--cwd needs a folder');
  }
  const [command, ...args] = at === -1 ? argv : argv.filter((_, i) => i !== at && i !== at + 1);

  if (command === 'branch') {
    const [kind, issue, title] = args;
    if (!KINDS.includes(kind)) throw new Error(`branch needs a kind, feat, fix or chore, not "${kind ?? ''}"`);
    const number = issueNumber(issue);
    if (!slug(title ?? '')) throw new Error('branch needs a title with at least one letter or digit');
    return branchName(kind, number, title);
  }
  if (command === 'title') {
    const [issue, title] = args;
    const number = issueNumber(issue);
    if (!title?.trim()) throw new Error('title needs a title');
    return sessionTitle(number, title);
  }
  if (command === 'release') return releaseBranch(versionOf(args[0]));
  if (command === 'manager') return managerTitle(versionOf(args[0]));
  if (command === 'architect') {
    const version = versionOf(args[0]);
    return architectTitle(acronymAt(cwd), version);
  }
  if (command === 'integrator') {
    const version = versionOf(args[0]);
    return integratorTitle(acronymAt(cwd), version);
  }
  if (command === 'builder') {
    const [issue, topic] = args;
    const number = issueNumber(issue);
    if (!topic?.trim()) throw new Error('builder needs a topic');
    return builderTitle(acronymAt(cwd), number, topic);
  }
  throw new Error('usage: names.mjs branch|title|release|manager|architect|builder|integrator ...; '
    + 'the command must be branch, title, release or manager, or architect, builder or integrator');
}

if (isMain(import.meta.url)) {
  try {
    console.log(nameFor(process.argv.slice(2)));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
