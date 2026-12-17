// The release role, as the scripts that merge and ship ask for it. In a
// project that works as Architect, builders and Integrator (`roles: "split"`)
// only the session holding the release role runs them, naming itself with
// --as <id>; their pushes then carry DEVKIT_ROLE=<id>, which the push guard's
// git hook asks for. A project that has not moved runs them as in 0.9.0.

import { readRole } from './role.mjs';

/** @typedef {import('./settings.mjs').Settings} Settings */

/**
 * The options a command that may push a live branch runs with: DEVKIT_ROLE
 * set to `as`, for the push guard's git hook, when `as` is given.
 * @param {string | undefined} as
 * @returns {{ env?: NodeJS.ProcessEnv }}
 */
export function asRoleHolder(as) {
  return as ? { env: { ...process.env, DEVKIT_ROLE: as } } : {};
}

/**
 * Throw, saying who holds the release role and what to do, unless the
 * project has not moved or `as` holds the role.
 * @param {Settings} settings
 * @param {string | undefined} dataDir
 * @param {string | undefined} as
 */
export function requireReleaseRole(settings, dataDir, as) {
  if (settings?.roles !== 'split') return;
  if (!dataDir) throw new Error(`${settings.project} works with an Integrator: --data is needed to read who holds the release role`);
  const role = readRole(dataDir, settings.repo);
  if (!as) {
    throw new Error(`${settings.project} works with an Integrator: run this with --as <id>, the id of the session holding the release role`
      + `${role ? ` ("${role.title}")` : ''}`);
  }
  if (!role) {
    throw new Error(`no session holds the release role for ${settings.project}: take it first with `
      + `role.mjs take <id> "<title>", then run this with --as <that id>`);
  }
  if (role.sessionId !== as) {
    throw new Error(`${as} does not hold the release role for ${settings.project}: "${role.title}" does. `
      + 'Only the holder merges and ships; hand your work over with /devkit:hand-over');
  }
}
