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
 * `full` when it is at most 60 characters, else cut at the last word that
 * fits, never into `keep` (cut hard at 60 when no word fits).
 * @param {string} full
 * @param {string} keep the start that is never cut into
 * @returns {string}
 */
function cutTitle(full, keep) {
  if (full.length <= SESSION_TITLE_MAX) return full;
  const cut = full.slice(0, SESSION_TITLE_MAX + 1);
  const lastSpace = cut.lastIndexOf(' ');
  const end = lastSpace > keep.trimEnd().length ? lastSpace : SESSION_TITLE_MAX;
  return cut.slice(0, end).trimEnd();
}

/**
 * @param {number} issue
 * @param {string} title
 * @returns {string} like `#143 Work in hand`, at most 60 characters
 */
export function sessionTitle(issue, title) {
  return cutTitle(`#${issue} ${title.trim()}`, `#${issue}`);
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
 * @param {string} acronym
 * @param {string} version like `v0.10.0`
 * @returns {string} like `ABC Architect · RC v0.10.0`
 */
export function architectTitle(acronym, version) {
  return `${acronym} Architect · RC ${version}`;
}

/**
 * @param {string} acronym
 * @param {number} issue
 * @param {string} topic
 * @returns {string} like `ABC Builder #12 · topic`, at most 60 characters
 */
export function builderTitle(acronym, issue, topic) {
  const role = `${acronym} Builder #${issue} · `;
  return cutTitle(`${role}${topic.trim()}`, role);
}

/**
 * @param {string} acronym
 * @param {string} version like `v0.10.0`
 * @returns {string} like `ABC Integrator · v0.10.0`
 */
export function integratorTitle(acronym, version) {
  return `${acronym} Integrator · ${version}`;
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
