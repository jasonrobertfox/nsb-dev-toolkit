#!/usr/bin/env node
// A branch, session or release name, printed on its own line.
// Usage: node names.mjs branch <feat|fix|chore> <issue> "<title>"
//        node names.mjs title <issue> "<title>"
//        node names.mjs release <vX.Y.Z>
//        node names.mjs manager <vX.Y.Z>

import { isMain } from './lib/main.mjs';
import { branchName, managerTitle, releaseBranch, sessionTitle, slug } from './lib/names.mjs';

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

/** The name the arguments ask for. */
function nameFor([command, ...args]) {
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
  throw new Error('usage: names.mjs branch|title|release|manager ...; the command must be branch, title, release or manager');
}

if (isMain(import.meta.url)) {
  try {
    console.log(nameFor(process.argv.slice(2)));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
