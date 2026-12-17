#!/usr/bin/env node
// Who holds a project's release role (the Integrator, or the release manager), and who its Architect is.
// Usage: node role.mjs show [--json] --data <dir> --cwd <projectDir>
//        node role.mjs take <id> "<title>" [--agent <name>] --data <dir> --cwd <projectDir>
//        node role.mjs architect <id> "<title>" [--agent <name>] --data <dir> --cwd <projectDir>
//        node role.mjs drop --data <dir> --cwd <projectDir>
// <id> is any agent's own id: a Claude session id, or for Codex `codex-` and its thread id or title.
// --agent defaults to claude. Recording the Architect grants no shipping. drop keeps the Architect.

import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import {
  dropRole, isAgentName, readArchitect, readRole, recordArchitect, takeRole,
} from './lib/role.mjs';
import { run } from './lib/run.mjs';

const COMMANDS = ['show', 'take', 'architect', 'drop'];

/** The value after `--name`, and the arguments without the pair. */
function option(argv, name) {
  const at = argv.indexOf(name);
  if (at === -1) return { value: undefined, rest: argv };
  return { value: argv[at + 1], rest: argv.filter((_, i) => i !== at && i !== at + 1) };
}

/** Whether `--name` is there, and the arguments without it. */
function flag(argv, name) {
  return { on: argv.includes(name), rest: argv.filter((a) => a !== name) };
}

/** The top of the git checkout holding `dir`, or `dir` itself outside one. */
function projectDir(dir) {
  try {
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

/** How a holder is named: `session <id>` for Claude, `<agent> <id>` for any other. */
const who = (role) => `${role.agent === 'claude' ? 'session' : role.agent} ${role.sessionId}`;

function main(argv) {
  const json = flag(argv, '--json');
  const agent = option(json.rest, '--agent');
  const data = option(agent.rest, '--data');
  const cwd = option(data.rest, '--cwd');
  const [command, ...args] = cwd.rest;

  if (!COMMANDS.includes(command)) {
    throw new Error('usage: role.mjs show [--json]|take <id> <title>|architect <id> <title>|drop [--agent <name>] --data <dir> --cwd <projectDir>; '
      + 'the command must be show, take or drop, or architect');
  }
  if (json.rest.includes('--agent') && !isAgentName(agent.value)) {
    throw new Error('--agent needs an agent\'s name, letters, digits and hyphens, like claude or codex');
  }
  if (!data.value || data.value.startsWith('--')) throw new Error('--data needs the plugin\'s data folder');
  if (cwd.value !== undefined && (!cwd.value || cwd.value.startsWith('--'))) throw new Error('--cwd needs a folder');
  if (agent.value !== undefined && !['take', 'architect'].includes(command)) throw new Error('--agent goes with take or architect');
  if (json.on && command !== 'show') throw new Error('--json goes with show');

  const { project, repo, roles } = projectSettings(projectDir(cwd.value ?? process.cwd())).settings;
  const nobody = `No session holds the release role for ${project}.`;
  const architectLine = (architect) => `"${architect.title}" (${who(architect)}) is the Architect for ${project} since ${architect.since}.`;

  if (command === 'show') {
    const role = readRole(data.value, repo);
    const architect = readArchitect(data.value, repo);
    if (json.on) {
      console.log(JSON.stringify({ project, repo, roles, release: role, architect }, null, 2));
      return;
    }
    console.log(role ? `"${role.title}" (${who(role)}) holds the release role for ${project} since ${role.since}.` : nobody);
    if (architect) console.log(architectLine(architect));
    return;
  }

  if (command === 'drop') {
    dropRole(data.value, repo);
    console.log(nobody);
    const architect = readArchitect(data.value, repo);
    if (architect) console.log(`"${architect.title}" stays the Architect.`);
    return;
  }

  const [id, title] = args;
  if (!id || !title || id.startsWith('--')) {
    throw new Error(command === 'take' ? 'take needs a session id and a title' : 'architect needs an id and a title');
  }
  if (command === 'architect') {
    const architect = recordArchitect(data.value, repo, { sessionId: id, title, agent: agent.value });
    console.log(`"${architect.title}" is the Architect for ${project} now, since ${architect.since}. It grants no shipping.`);
    return;
  }
  const role = takeRole(data.value, repo, { sessionId: id, title, agent: agent.value });
  console.log(`"${role.title}" holds the release role for ${project} now, since ${role.since}.`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
