// The things the toolkit retired, in one list: each one's name and a sign
// that can be checked on a line. The rules check (rules.mjs) names every line
// of a project's rules files that still speaks of one; the toolkit's own
// pages are held to the same list by its tests.

/** @typedef {{ name: string, pattern: RegExp }} Retired */

/** @type {readonly Retired[]} */
export const RETIRED = Object.freeze([
  { name: 'the Integrator', pattern: /\bIntegrator\b/ },
  { name: 'the release role', pattern: /(?<!\bno )\brelease role\b/i },
  { name: 'the release manager', pattern: /\brelease manager\b/i },
  { name: '--as', pattern: /(^|[\s`])--as\b/ },
  { name: 'refresh.mjs --move', pattern: /--move\b/ },
  { name: 'start-work.mjs --from', pattern: /start-work\.mjs[^\n]*--from\b/ },
  { name: 'the intent file', pattern: /\bintent files?\b/i },
  { name: 'the work brief', pattern: /\bwork briefs?\b/i },
  { name: 'the plan check', pattern: /\bplan check/i },
  { name: 'the hand-back check', pattern: /\bhand-?back\b/i },
  { name: 'the whole suite before a push or merge', pattern: /(?<!\bno )\b(full|whole) (test )?suite\b[^\n]*\b(before|push|merge)|\b(before|push|merge)\b[^\n]*(?<!\bno )\b(full|whole) (test )?suite\b/i },
  { name: 'roles: "split"', pattern: /\broles["']?\s*:\s*["']split\b/i },
  { name: 'DEVKIT_ROLE', pattern: /\bDEVKIT_ROLE\b/ },
  { name: 'the integrate checkout', pattern: /\.claude\/worktrees\/integrate\b/ },
  { name: 'moving a project over', pattern: /\b(moves?|moved|moving) over\b|\bhas not moved\b/i },
  { name: 'the old labels handed-over and in-release', pattern: /\bhanded-over\b|\bin-release\b/ },
  { name: 'the settings level and shipping', pattern: /"(level|shipping)"\s*:|\bmanaged project\b/i },
  { name: 'release branches', pattern: /\brelease\/v\d/ },
]);

/**
 * The retired things a line speaks of.
 * @param {string} line
 * @returns {Retired[]}
 */
export function retiredIn(line) {
  return RETIRED.filter(({ pattern }) => pattern.test(line));
}
