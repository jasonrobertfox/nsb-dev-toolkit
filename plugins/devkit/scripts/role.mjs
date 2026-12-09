#!/usr/bin/env node
// Who holds the release manager role for a project.
// Usage: node role.mjs show|take <sessionId> <title>|drop --data <dir> --cwd <projectDir>

import { isMain } from './lib/main.mjs';
import { dropRole, readRole, takeRole } from './lib/role.mjs';
import { run } from './lib/run.mjs';
import { readSettings } from './lib/settings.mjs';

/** The value after `--name`, and the arguments without the pair. */
function option(argv, name) {
  const at = argv.indexOf(name);
  if (at === -1) return { value: undefined, rest: argv };
  return { value: argv[at + 1], rest: argv.filter((_, i) => i !== at && i !== at + 1) };
}

/** The top of the git checkout holding `dir`, or `dir` itself outside one. */
function projectDir(dir) {
  try {
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

function main(argv) {
  const data = option(argv, '--data');
  const cwd = option(data.rest, '--cwd');
  const [command, ...args] = cwd.rest;

  if (!['show', 'take', 'drop'].includes(command)) {
    throw new Error('usage: role.mjs show|take <sessionId> <title>|drop --data <dir> --cwd <projectDir>; the command must be show, take or drop');
  }
  if (!data.value || data.value.startsWith('--')) throw new Error('--data needs the plugin\'s data folder');
  if (cwd.value !== undefined && (!cwd.value || cwd.value.startsWith('--'))) throw new Error('--cwd needs a folder');

  const { project, repo } = readSettings(projectDir(cwd.value ?? process.cwd()));
  const nobody = `No session holds the release manager role for ${project}.`;

  if (command === 'show') {
    const role = readRole(data.value, repo);
    console.log(role
      ? `"${role.title}" (session ${role.sessionId}) holds the release manager role for ${project} since ${role.since}.`
      : nobody);
    return;
  }

  if (command === 'drop') {
    dropRole(data.value, repo);
    console.log(nobody);
    return;
  }

  const [sessionId, title] = args;
  if (!sessionId || !title || sessionId.startsWith('--')) throw new Error('take needs a session id and a title');
  const role = takeRole(data.value, repo, { sessionId, title });
  console.log(`"${role.title}" holds the release manager role for ${project} now, since ${role.since}.`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
