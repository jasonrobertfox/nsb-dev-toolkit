// A project's settings, however the checkout a script runs in stands. A
// project's refresh to the toolkit that brought develop may sit on develop
// and reach main only with the next release; until then main's settings name
// no develop, though the project has one. So where a folder's own settings
// name no develop and origin's develop holds a settings file that does, that
// copy is the project's. One answer for start-work, overlap,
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
 * Read the working copy by default or a committed revision for a ship.
 * When that copy does not name develop, use origin's develop if it does.
 * The returned ref identifies the source, with null for the working copy.
 * @param {string} dir a checkout's top folder
 * @param {Exec} [exec]
 * @param {string | null} [ref] read this revision instead of the working copy when local edits must stay out
 * @returns {{ settings: Settings, ref: string | null }}
 * @throws {SettingsError} the folder's own: `invalid` always, `missing` when origin's develop has no copy to use either
 */
export function projectSettings(dir, exec = run, ref = null) {
  let own = null;
  let missing = null;
  try {
    if (ref === null) own = readSettings(dir);
    else {
      const text = projectFile(dir, ref, SETTINGS_FILE, exec);
      if (text === null) throw new SettingsError('missing', [`no file at ${ref}:${SETTINGS_FILE}`]);
      own = settingsFrom(text);
    }
  } catch (err) {
    if (!(err instanceof SettingsError && err.code === 'missing')) throw err;
    missing = err;
  }
  if (own?.branches.develop) return { settings: own, ref };
  const there = onDevelop(dir, exec);
  if (there?.branches.develop === DEVELOP) return { settings: there, ref: DEVELOP_REF };
  if (own) return { settings: own, ref };
  throw missing;
}

/**
 * Where refresh reads a project's sections, settings and rules files, and the
 * audit with it: origin's develop wherever the checkout has it, since a
 * refresh lands there and reaches main only with the next release; else
 * `ref`, where the settings were read. Asks git only in a checkout's top folder.
 * @param {string} dir
 * @param {string | null} ref
 * @param {Exec} [exec]
 * @returns {string | null}
 */
export function refreshBase(dir, ref, exec = run) {
  if (!existsSync(join(dir, '.git'))) return ref;
  try {
    exec('git', ['rev-parse', '-q', '--verify', `${DEVELOP_REF}^{commit}`], { cwd: dir });
    return DEVELOP_REF;
  } catch {
    return ref; // no develop on origin yet, or git cannot answer
  }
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
