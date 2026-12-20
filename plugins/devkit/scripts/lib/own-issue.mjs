// The own-issue check, shared by hand-over.mjs and finish.mjs: every commit a
// branch brings that is not a merge commit keeps the commit message's form
// (hooks/commit-msg.mjs, the one place it is written: one plain sentence, its
// own `Reports: #n`, no closing words), and reports only the issues the
// branch answers: its board entry's, else the number in its name.
// A merge commit (more than one parent), such as the base merged into a
// branch already pushed, is skipped: it is never the branch's own work.
// What is pushed is done (#89): a pushed commit can only change by force,
// which the standard forbids, so only commits not yet pushed are checked.

import { closingWords, messageFaults } from '../../hooks/commit-msg.mjs';
import { reportedIssues } from '../release-notes.mjs';
import { issueOfBranch } from './names.mjs';

export { closingWords };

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
 * @param {{ pushed?: string | null }} [opts]  `pushed`: the branch's commit on origin; what it reaches is done, never checked
 * @returns {{ sha: string, subject: string, body: string }[]}
 */
export function checkOwnIssues(git, range, answers, nothing, { pushed = null } = {}) {
  const log = git('log', '--no-merges', '--reverse', '--format=%H%x1f%h%x1f%s%x1f%B%x1e', range);
  const listed = log.split('\x1e').map((c) => c.trim()).filter(Boolean).map((c) => {
    const [full, sha, subject, body] = c.split('\x1f');
    return { full, sha, subject, body: body ?? '' };
  });
  const fresh = pushed ? new Set(git('rev-list', range, '--not', pushed).split(/\r?\n/).filter(Boolean)) : null;
  const commits = listed.map(({ sha, subject, body }) => ({ sha, subject, body }));
  const bad = listed.filter((c) => !fresh || fresh.has(c.full)).flatMap((c) => {
    const why = messageFaults(c.body);
    const reported = reportedIssues(c.body);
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
