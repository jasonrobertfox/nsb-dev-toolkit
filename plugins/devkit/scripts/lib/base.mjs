// A project's base: the branch new work is cut from and work in progress is
// compared with. In a project that names a develop branch it is origin's
// develop, which moves only after the whole check has passed on it; else it is
// origin's main. One answer for start-work, overlap, the board, cleanup and
// the session-start line. The branches passed in are the project's settings'
// (lib/project.mjs), which are origin's develop's own copy while the project's
// refresh onto develop has not reached main.

/** @typedef {{ main: string, develop?: string | null }} Branches */

/**
 * The name of the branch work is cut from: `develop` where the project names one, else `main`.
 * @param {Branches} branches
 * @returns {string}
 */
export function baseName(branches) {
  return branches.develop ?? branches.main;
}

/**
 * The ref to compare work in progress with: origin's develop where the
 * project names one and origin has it, else origin's main, else the local
 * main; null when none exists. A local develop is never the base: it may hold
 * a merge whose check has not passed yet.
 * @param {(ref: string) => boolean} exists
 * @param {Branches} branches
 * @returns {string | null}
 */
export function baseRef(exists, branches) {
  const candidates = [
    ...(branches.develop ? [`refs/remotes/origin/${branches.develop}`] : []),
    `refs/remotes/origin/${branches.main}`,
    `refs/heads/${branches.main}`,
  ];
  return candidates.find((ref) => exists(ref)) ?? null;
}

/**
 * Every ref finished work counts as landed in: origin's develop (where named)
 * and origin's main, those that exist; with neither on origin, the local main
 * when it exists. A patch reaches main before it is merged back into develop.
 * @param {(ref: string) => boolean} exists
 * @param {Branches} branches
 * @returns {string[]}
 */
export function landedRefs(exists, branches) {
  const remote = [
    ...(branches.develop ? [`refs/remotes/origin/${branches.develop}`] : []),
    `refs/remotes/origin/${branches.main}`,
  ].filter((ref) => exists(ref));
  if (remote.length) return remote;
  return exists(`refs/heads/${branches.main}`) ? [`refs/heads/${branches.main}`] : [];
}
