// The issues a branch answers, for finish.mjs's after-steps: its board
// entry's, else the number in its name.

import { issueOfBranch } from './names.mjs';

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
