/**
 * The names every project uses for its branches, sessions and releases.
 */

const SESSION_TITLE_MAX = 60;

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

/**
 * @param {number} issue
 * @param {string} title
 * @returns {string} like `#143 Work in hand`, at most 60 characters
 */
export function sessionTitle(issue, title) {
  const full = `#${issue} ${title.trim()}`;
  if (full.length <= SESSION_TITLE_MAX) return full;
  const cut = full.slice(0, SESSION_TITLE_MAX + 1);
  const lastSpace = cut.lastIndexOf(' ');
  const end = lastSpace > `#${issue}`.length ? lastSpace : SESSION_TITLE_MAX;
  return cut.slice(0, end).trimEnd();
}

/**
 * @param {string} version like `v0.47.0`
 * @returns {string} like `release/v0.47.0`
 */
export function releaseBranch(version) {
  return `release/${version}`;
}

/**
 * @param {string} version like `v0.47.0`
 * @returns {string} like `Release manager (v0.47.0)`
 */
export function managerTitle(version) {
  return `Release manager (${version})`;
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
