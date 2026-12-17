// A project's settings, however the checkout a script runs in stands. A
// managed project's refresh to the toolkit that brought develop may sit on
// develop and reach main only with the next release; until then main's
// settings name no develop, though the project has one. So where a folder's
// own settings name no develop and origin's develop holds a settings file
// that does, that copy is the project's. Likewise a project moves over to
// split roles on develop, and main's settings lag until the next release:
// where origin's develop holds split settings and the folder's own are not
// split, that copy is the project's. One answer for start-work, overlap,
// the board, cleanup, the audit, refresh, the session-start line and the
// guard. Local refs only: nothing here fetches.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from './run.mjs';
import { SETTINGS_FILE, SettingsError, readSettings, settingsFrom } from './settings.mjs';

/** @typedef {import('./run.mjs').Exec} Exec */
/** @typedef {import('./settings.mjs').Settings} Settings */

/** The develop branch a refresh names: the only name tried. */
const DEVELOP = 'develop';

/** The one ref a project's settings are read from besides the folder itself. A local develop never is: its check may not have passed. */
export const DEVELOP_REF = `refs/remotes/origin/${DEVELOP}`;

/**
 * The settings origin's develop holds, when they read cleanly; else null.
 * Git is asked only in a checkout's top folder, so a plain folder never
 * reads the settings of a repo above it.
 * @param {string} dir
 * @param {Exec} exec
 * @returns {Settings | null}
 */
function onDevelop(dir, exec) {
  if (!existsSync(join(dir, '.git'))) return null;
  try {
    return settingsFrom(exec('git', ['show', `${DEVELOP_REF}:${SETTINGS_FILE}`], { cwd: dir }));
  } catch {
    return null; // no such ref, no file there, a file with problems, or git cannot answer
  }
}

/**
 * A project's settings and where they were read: origin's develop's copy,
 * with `ref` its ref, when it reads cleanly and either says `roles: "split"`
 * while the folder's own do not (or are missing), or names develop while the
 * folder's own name none (or are missing); else the folder's own, with `ref`
 * null. Git is not asked when the folder's own are split and name develop.
 * @param {string} dir a checkout's top folder
 * @param {Exec} [exec]
 * @returns {{ settings: Settings, ref: string | null }}
 * @throws {SettingsError} the folder's own: `invalid` always, `missing` when origin's develop has no copy to use either
 */
export function projectSettings(dir, exec = run) {
  let own = null;
  let missing = null;
  try {
    own = readSettings(dir);
  } catch (err) {
    if (!(err instanceof SettingsError && err.code === 'missing')) throw err;
    missing = err;
  }
  const ownSplit = own?.roles === 'split';
  const ownDevelop = Boolean(own?.branches.develop);
  if (ownSplit && ownDevelop) return { settings: own, ref: null };
  const there = onDevelop(dir, exec);
  const movedThere = there?.roles === 'split' && !ownSplit;
  const developThere = there?.branches.develop === DEVELOP && !ownDevelop;
  if (movedThere || developThere) return { settings: there, ref: DEVELOP_REF };
  if (own) return { settings: own, ref: null };
  throw missing;
}

/**
 * A file's text from where the settings were read: the folder when `ref` is
 * null, else that ref (as the runner gives it, trimmed). Null when it is not there.
 * @param {string} dir
 * @param {string | null} ref
 * @param {string} file a path from the project's top, forward slashes
 * @param {Exec} [exec]
 * @returns {string | null}
 */
export function projectFile(dir, ref, file, exec = run) {
  if (ref === null) {
    try {
      return readFileSync(join(dir, file), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }
  try {
    return exec('git', ['show', `${ref}:${file}`], { cwd: dir });
  } catch {
    return null;
  }
}
