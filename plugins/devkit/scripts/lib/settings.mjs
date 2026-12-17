import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { acronymOf } from './names.mjs';

/** Where a project keeps its toolkit settings, relative to the project folder. */
export const SETTINGS_FILE = '.claude/dev-toolkit.json';

/**
 * @typedef {{
 *   project: string,
 *   repo: string,
 *   level: 'basics' | 'managed',
 *   shipping: 'light' | 'full',
 *   keepEfforts: string[],
 *   branches: { main: string, develop: string | null, production: string | null },
 *   commands: { check: string, ship: string | null, patch: string | null, rollback: string | null, live: string | null },
 *   guard: { commands: string[] },
 *   devServer: { command: string, oneAtATime: boolean } | null,
 *   preview: string | null,
 *   roles: 'release-manager' | 'split',
 *   acronym: string,
 *   builders: number,
 *   liveFolder: { path: string } | null,
 * }} Settings
 */

/** Thrown by readSettings. `code` is 'missing' or 'invalid'; `problems` says what is wrong. */
export class SettingsError extends Error {
  /**
   * @param {'missing' | 'invalid'} code
   * @param {string[]} problems
   */
  constructor(code, problems) {
    super(`${SETTINGS_FILE} is ${code}: ${problems.join('; ')}`);
    this.name = 'SettingsError';
    this.code = code;
    this.problems = problems;
  }
}

const LEVELS = ['basics', 'managed'];
/** How a project's sessions are organised: one release manager (today), or an Architect, builders and an Integrator. */
const ROLES = ['release-manager', 'split'];
const DEFAULT_BUILDERS = 3;
const WEIGHTS = ['light', 'full'];
/** The commands a project that ships `full` must name. */
const FULL_COMMANDS = ['ship', 'rollback'];
const REPO = /^[^/\s]+\/[^/\s]+$/;
/** Where `develop` already deploys by itself, a staging site: an http or https address. */
const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;
const OPTIONAL_COMMANDS = ['ship', 'patch', 'rollback', 'live'];

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.every(isText);

/**
 * Check a parsed settings file. Returns one line per problem; empty when valid.
 * @param {unknown} obj
 * @returns {string[]}
 */
export function validateSettings(obj) {
  if (!isObject(obj)) return ['the settings must be a JSON object'];
  const problems = [];

  // A `toolkit` left in a project's file from before 0.8.0 is read past, as is any setting the toolkit drops.
  if (!isText(obj.project)) problems.push('project is required and must be text');
  if (!isText(obj.repo)) problems.push('repo is required and must be text: "owner/name"');
  else if (!REPO.test(obj.repo)) problems.push(`repo must be "owner/name", not "${obj.repo}"`);
  if (obj.roles !== undefined && !ROLES.includes(obj.roles)) problems.push('roles must be "release-manager" or "split"');
  // A split project reads as managed and ships with its milestone: level and shipping are read past.
  const split = obj.roles === 'split';
  if (!split && !LEVELS.includes(obj.level)) problems.push('level is required and must be "basics" or "managed"');
  if (!split && obj.shipping !== undefined && !WEIGHTS.includes(obj.shipping)) {
    problems.push('shipping must be "light" or "full"');
  }
  if (obj.acronym !== undefined && !isText(obj.acronym)) problems.push('acronym must be text');
  if (obj.builders !== undefined && !(Number.isInteger(obj.builders) && obj.builders >= 1)) {
    problems.push('builders must be a whole number, 1 or more');
  }
  if (obj.liveFolder != null && !(isObject(obj.liveFolder) && isText(obj.liveFolder.path))) {
    problems.push('liveFolder must be null or { "path": "<folder>" }');
  }

  const { commands } = obj;
  if (commands !== undefined && !isObject(commands)) {
    problems.push('commands must be an object');
  } else {
    if (!isText(commands?.check)) problems.push('commands.check is required and must be text');
    for (const name of OPTIONAL_COMMANDS) {
      const v = commands?.[name];
      if (v != null && !isText(v)) problems.push(`commands.${name} must be text or null`);
    }
    if (!split && obj.shipping === 'full') {
      for (const name of FULL_COMMANDS) {
        if (commands?.[name] == null) problems.push(`commands.${name} is required when shipping is "full"`);
      }
    }
  }

  if (obj.keepEfforts !== undefined && !isTextList(obj.keepEfforts)) {
    problems.push('keepEfforts must be a list of text');
  }

  const { branches } = obj;
  if (branches !== undefined) {
    if (!isObject(branches)) problems.push('branches must be an object');
    else {
      if (branches.main !== undefined && !isText(branches.main)) problems.push('branches.main must be text');
      if (branches.production != null && !isText(branches.production)) {
        problems.push('branches.production must be text or null');
      }
      if (branches.develop != null && !isText(branches.develop)) {
        problems.push('branches.develop must be text or null');
      } else if (branches.develop != null && [branches.main ?? 'main', branches.production].includes(branches.develop)) {
        problems.push('branches.develop must differ from main and production');
      }
    }
  }

  const { guard } = obj;
  if (guard !== undefined) {
    if (!isObject(guard)) problems.push('guard must be an object');
    else if (guard.commands !== undefined && !isTextList(guard.commands)) {
      problems.push('guard.commands must be a list of text');
    }
  }

  const { devServer } = obj;
  if (devServer != null) {
    if (!isObject(devServer)) problems.push('devServer must be an object or null');
    else {
      if (!isText(devServer.command)) problems.push('devServer.command is required and must be text');
      if (typeof devServer.oneAtATime !== 'boolean') problems.push('devServer.oneAtATime must be true or false');
    }
  }

  if (obj.preview != null && !(typeof obj.preview === 'string' && ADDRESS.test(obj.preview))) {
    problems.push('preview must be an http or https address, or null');
  }

  return problems;
}

/**
 * Read, check and complete a project's settings file.
 * @param {string} projectDir
 * @returns {Settings}
 * @throws {SettingsError}
 */
export function readSettings(projectDir) {
  const file = join(projectDir, SETTINGS_FILE);
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') throw new SettingsError('missing', [`no file at ${file}`]);
    throw err;
  }
  return settingsFrom(text);
}

/**
 * Check and complete a settings file's text, read from a file or from git.
 * @param {string} text
 * @returns {Settings}
 * @throws {SettingsError}
 */
export function settingsFrom(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (err) {
    throw new SettingsError('invalid', [`not valid JSON: ${err.message}`]);
  }

  const problems = validateSettings(obj);
  if (problems.length > 0) throw new SettingsError('invalid', problems);

  const split = obj.roles === 'split';
  return {
    project: obj.project,
    repo: obj.repo,
    level: split ? 'managed' : obj.level,
    shipping: split ? 'full' : (obj.shipping ?? 'light'),
    keepEfforts: obj.keepEfforts ?? [],
    branches: {
      main: obj.branches?.main ?? 'main',
      develop: obj.branches?.develop ?? null,
      production: obj.branches?.production ?? null,
    },
    commands: {
      check: obj.commands.check,
      ship: obj.commands.ship ?? null,
      patch: obj.commands.patch ?? null,
      rollback: obj.commands.rollback ?? null,
      live: obj.commands.live ?? null,
    },
    guard: { commands: obj.guard?.commands ?? [] },
    devServer: obj.devServer ?? null,
    preview: obj.preview ?? null,
    roles: obj.roles ?? 'release-manager',
    acronym: obj.acronym?.trim() ?? acronymOf(obj.project),
    builders: obj.builders ?? DEFAULT_BUILDERS,
    liveFolder: obj.liveFolder != null ? { path: obj.liveFolder.path } : null,
  };
}
