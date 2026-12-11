#!/usr/bin/env node
// A dev server port of its own for each folder: a project's develop checkout
// or a piece's worktree, unique across every project on this computer.
// `take` prints the folder's port and, where the project names a devServer,
// its command with every {port} filled; start it with PORT set to that port.
// Where the project sets devServer.oneAtATime, `take` refuses while another
// folder of the same project has its server running, and names that folder.
// Usage: node ports.mjs take|give-back --cwd <folder> --data <dir>
//        node ports.mjs list --data <dir>

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isMain } from './lib/main.mjs';
import { givePortBack, portFree, readPorts, takePort } from './lib/ports.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';

const USAGE = 'Usage: ports.mjs take|give-back --cwd <folder> --data <dir>, or ports.mjs list --data <dir>';

/** The top of the checkout holding `dir`, or `dir` itself outside one. */
function topOf(dir) {
  try {
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

/** The project's dev server command with its port filled, or null when it names none. */
function devCommand(folder, port) {
  let settings;
  try {
    settings = readSettings(folder);
  } catch {
    return null;
  }
  return settings.devServer ? settings.devServer.command.replaceAll('{port}', String(port)) : null;
}

/** A checkout's git folder, the same from the main checkout and its worktrees; null outside a repo. */
function cloneOf(folder) {
  try {
    return resolve(run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: folder })).toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Where the project's settings set `devServer.oneAtATime`: another folder of
 * the same repo whose dev server is running on its port, or null. A port
 * held with nothing listening on it does not count.
 * @param {string} dataDir
 * @param {string} folder
 * @param {{ isFree?: (port: number) => Promise<boolean> }} [opts]
 * @returns {Promise<{ folder: string, port: number } | null>}
 */
export async function holder(dataDir, folder, { isFree = portFree } = {}) {
  let settings;
  try {
    settings = readSettings(folder);
  } catch {
    return null;
  }
  if (!settings.devServer?.oneAtATime) return null;
  const clone = cloneOf(folder);
  if (clone === null) return null;
  const self = resolve(folder).toLowerCase();
  for (const r of readPorts(dataDir)) {
    if (resolve(r.folder).toLowerCase() === self || !existsSync(r.folder) || cloneOf(r.folder) !== clone) continue;
    if (!(await isFree(r.port))) return { folder: r.folder, port: r.port };
  }
  return null;
}

/** What `take` says when the project's one server is already running elsewhere. */
export function oneServerRefusal(held) {
  return `one dev server at a time here: ${held.folder} runs one on ${held.port}. Ask Jason before stopping a server this session did not start.`;
}

function parse(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i].startsWith('--') ? rest[i].slice(2) : null;
    if (!['cwd', 'data'].includes(name) || rest[i + 1] === undefined) throw new Error(`"${rest[i]}" is not an option. ${USAGE}`);
    flags[name] = rest[i + 1];
    i += 1;
  }
  if (!['take', 'give-back', 'list'].includes(command)) throw new Error(`Say take, give-back or list. ${USAGE}`);
  if (!flags.data) throw new Error(`--data is required. ${USAGE}`);
  return { command, folder: topOf(flags.cwd ?? process.cwd()), data: flags.data };
}

async function main(argv) {
  const { command, folder, data } = parse(argv);
  if (command === 'list') {
    for (const r of readPorts(data).sort((a, b) => a.port - b.port)) console.log(`${r.port}  ${r.folder}`);
  } else if (command === 'take') {
    const held = await holder(data, folder);
    if (held) throw new Error(oneServerRefusal(held));
    const port = await takePort(data, folder);
    const line = devCommand(folder, port);
    console.log(line ? `${port}\n${line}` : String(port));
  } else {
    const port = givePortBack(data, folder);
    console.log(port === null ? `${folder} had no port.` : `Gave back ${port}.`);
  }
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
