// The own-issue check, shared by hand-over.mjs and finish.mjs: every commit a
// branch brings that is not a merge commit has at least one line of its own
// `Reports: #n`, uses none of GitHub's closing words, and reports only the
// issues the branch answers: its board entry's, else the number in its name.
// A merge commit (more than one parent), such as the base merged into a
// branch already pushed, is skipped: it is never the branch's own work.

import { reportedIssues } from '../release-notes.mjs';
import { issueOfBranch } from './names.mjs';

/** GitHub's words that close an issue when the commit reaches the default branch. */
const CLOSING = /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b:?\s+#\d+/i;

/** Whether a commit message uses one of GitHub's closing words on an issue. */
export function closingWords(message) {
  return CLOSING.test(message);
}

/**
 * The issues a branch answers: its board entry's, else the number in its name; none when neither names one.
 * @param {string} branch
 * @param {{ issues?: number[] } | null | undefined} entry  the branch's entry on the board
 * @returns {number[]}
 */
export function answeredIssues(branch, entry) {
  if (entry?.issues?.length) return [...entry.issues];
  const n = issueOfBranch(branch);
  return n === null ? [] : [n];
}

/** Issues as text: `#12`, `#12, #13`, or `none`. */
const named = (issues) => (issues.length ? issues.map((n) => `#${n}`).join(', ') : 'none');

/**
 * The commits of `range` that are not merge commits, oldest first, after the
 * check: throws, the message starting with `nothing`, naming each commit that
 * breaks a rule and how to fix it.
 * @param {(...args: string[]) => string} git  git in the branch's checkout
 * @param {string} range  such as `origin/develop..HEAD`
 * @param {number[]} answers  the issues the branch answers
 * @param {string} nothing  what was not done, such as `nothing was pushed`
 * @returns {{ sha: string, subject: string, body: string }[]}
 */
export function checkOwnIssues(git, range, answers, nothing) {
  const log = git('log', '--no-merges', '--reverse', '--format=%h%x1f%s%x1f%B%x1e', range);
  const commits = log.split('\x1e').map((c) => c.trim()).filter(Boolean).map((c) => {
    const [sha, subject, body] = c.split('\x1f');
    return { sha, subject, body: body ?? '' };
  });
  const bad = commits.flatMap((c) => {
    const why = [];
    const reported = reportedIssues(c.body);
    if (!reported.length) why.push('it has no line of its own Reports: #n');
    if (closingWords(c.body)) why.push("it uses one of GitHub's closing words");
    if (why.length) why.push('fix its message (git commit --amend for the last, a rebase for older ones)');
    const stray = reported.filter((n) => !answers.includes(n));
    if (stray.length) {
      why.push(`it reports ${named(stray)}, which this branch does not answer (it answers ${named(answers)}): move that work to its own branch`);
    }
    return why.length ? [`${c.sha} "${c.subject}": ${why.join('; ')}`] : [];
  });
  if (bad.length) throw new Error(`${nothing}: fix these commits, then run this again:\n  ${bad.join('\n  ')}`);
  return commits;
}
