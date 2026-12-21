/**
 * The names every project uses for its branches and sessions.
 */


/**
 * A title as a few lower-case words joined by hyphens: a trailing `(#n)` is
 * dropped and every run of characters that are not letters or digits becomes
 * one hyphen.
 * @param {string} title
 * @param {number} [maxWords]
 * @returns {string}
 */
export function slug(title, maxWords = 5) {
  return title
    .toLowerCase()
    .replace(/\s*\(#\d+\)\s*$/, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, maxWords)
    .join('-');
}

/**
 * @param {'feat' | 'fix' | 'chore'} kind
 * @param {number} issue
 * @param {string} title
 * @returns {string} like `feat/143-work-in-hand-internal-landing`
 */
export function branchName(kind, issue, title) {
  return `${kind}/${issue}-${slug(title)}`;
}

/** Words left out of a project's acronym. */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'or']);

/**
 * A project's acronym when its settings name none: the first character of
 * each word of its name, the small words left out (all kept when there are
 * only small words), upper case.
 * @param {string} project
 * @returns {string} like `EP` for `Example Project`
 */
export function acronymOf(project) {
  const words = project.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const big = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()));
  return (big.length > 0 ? big : words).map((w) => [...w][0]).join('').toUpperCase();
}

/**
 * The issue number in a branch name such as `feat/143-work-in-hand` or
 * `claude/feat-143-work-in-hand-6fdd2c`, or null when it holds none.
 * @param {string} branch
 * @returns {number | null}
 */
export function issueOfBranch(branch) {
  const match = /(?:^|\/)(?:feat|fix|chore)[/-](\d+)(?:-|$)/.exec(branch);
  return match ? Number(match[1]) : null;
}
