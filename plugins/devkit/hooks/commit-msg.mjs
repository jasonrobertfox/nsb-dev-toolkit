#!/usr/bin/env node
// The commit message check for any agent: a git commit-msg hook. A commit
// message is one plain sentence on its first line, at most 100 characters,
// then a blank line, with its own line `Reports: #n` below, and none of
// GitHub's closing words. A merge commit passes. This is the one place the
// rule is written: the own-issue check (lib/own-issue.mjs), which hand-over.mjs
// and finish.mjs run on a branch's commits, reads it from here.
//
// It imports nothing from the toolkit: git-hook.mjs copies it into the
// repo's hooks folder beside the pre-push guard, so it keeps working when the
// toolkit's own folder moves with a new version.
// Usage (from the hooks folder's commit-msg): node devkit-commit-msg.mjs <message file>
// A refusal writes its reasons to stderr and exits 1.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The longest first line: one plain, short sentence. */
export const FIRST_LINE_MAX = 100;

/** GitHub's words that close an issue when the commit reaches the default branch. */
const CLOSING = /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b:?\s+#\d+/i;

/** Whether a commit message uses one of GitHub's closing words on an issue. */
export function closingWords(message) {
  return CLOSING.test(message);
}

/**
 * Every way a commit message leaves the form, one plain reason each; none when it keeps it.
 * @param {string} message
 * @returns {string[]}
 */
export function messageFaults(message) {
  const lines = String(message).replace(/\r\n/g, '\n').trim().split('\n');
  const first = lines[0].trim();
  const faults = [];
  if (!/^[^\s].*[^\s.]\.$/.test(first) || /^Reports:/.test(first)) faults.push('its first line is not one plain sentence ending in a full stop');
  else if (first.length > FIRST_LINE_MAX) faults.push(`its first line is ${first.length} characters, past ${FIRST_LINE_MAX}: say it shorter`);
  if (lines.length > 1 && lines[1].trim() !== '') faults.push('its sentence runs onto a second line: keep it to the first line, then a blank line');
  if (!lines.some((line) => /^Reports:.*#[1-9]\d*/.test(line))) faults.push('it has no line of its own Reports: #n');
  if (closingWords(message)) faults.push("it uses one of GitHub's closing words");
  return faults;
}

/** The message as git will keep it: comment lines and everything below the scissors line taken out. */
function asKept(text) {
  const lines = [];
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (/^# -+ >8 -+$/.test(line)) break;
    if (!line.startsWith('#')) lines.push(line);
  }
  return lines.join('\n');
}

/** Whether a merge is being committed: git keeps MERGE_HEAD until it is. */
function merging() {
  try {
    const file = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD'], { encoding: 'utf8', windowsHide: true }).trim();
    return existsSync(file);
  } catch {
    return false;
  }
}

function main() {
  if (merging()) return;
  const faults = messageFaults(asKept(readFileSync(process.argv[2], 'utf8')));
  if (!faults.length) return;
  process.stderr.write(`devkit: this commit message leaves the form: ${faults.join('; ')}.\n`
    + 'A commit message is one plain sentence saying what changed, then a blank line and its own line Reports: #n, never "fixes #n" or "closes #n".\n');
  process.exitCode = 1;
}

/** Whether this file is the script node was asked to run (as the copy in a hooks folder, under any name). */
function runAsScript() {
  if (!process.argv[1]) return false;
  const real = (path) => {
    try {
      return realpathSync.native(path);
    } catch {
      return resolve(path);
    }
  };
  return real(process.argv[1]).toLowerCase() === real(fileURLToPath(import.meta.url)).toLowerCase();
}

if (runAsScript()) {
  try {
    main();
  } catch (err) {
    // A check that cannot run lets the commit through, as the guard does: it guards against mistakes, not a lock.
    process.stderr.write(`devkit: the commit message check could not run: ${err.message}\n`);
  }
}
