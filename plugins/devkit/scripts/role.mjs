#!/usr/bin/env node
// Who a project's Architect is, so builders and other projects know whom to
// tell (that grants no shipping). There is no release role any more: a work
// session merges its own pull request with finish.mjs, and only ship.mjs
// pushes main. `take` and `drop` say so in one line and exit 0, so an old
// session's step does no harm.
// Usage: node role.mjs show [--json] --data <dir> --cwd <projectDir>
//        node role.mjs architect <id> "<title>" [--agent <name>] --data <dir> --cwd <projectDir>
// <id> is any agent's own id: a Claude session id, or for Codex `codex-` and its thread id or title.
// --agent defaults to claude.

import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { isAgentName, readArchitect, recordArchitect } from './lib/role.mjs';
import { run } from './lib/run.mjs';

/** What `take` and `drop` print, and all they do. */
export const NO_RELEASE_ROLE = 'There is no release role any more: a work session merges its own pull request with finish.mjs, '
  + 'and only ship.mjs pushes main.';

const COMMANDS = ['show', 'architect'];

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

/** How an Architect is named: `session <id>` for Claude, `<agent> <id>` for any other. */
const who = (role) => `${role.agent === 'claude' ? 'session' : role.agent} ${role.sessionId}`;

function main(argv) {
  const json = flag(argv, '--json');
  const agent = option(json.rest, '--agent');
  const data = option(agent.rest, '--data');
  const cwd = option(data.rest, '--cwd');
  const [command, ...args] = cwd.rest;
  // An old session's step: it does no harm.
  if (['take', 'drop'].includes(command)) {
    console.log(NO_RELEASE_ROLE);
    return;
  }

  if (!COMMANDS.includes(command)) {
    throw new Error('usage: role.mjs show [--json]|architect <id> <title> [--agent <name>] --data <dir> --cwd <projectDir>; '
      + 'the command must be show or architect');
  }
  if (json.rest.includes('--agent') && !isAgentName(agent.value)) {
    throw new Error('--agent needs an agent\'s name, letters, digits and hyphens, like claude or codex');
  }
  if (!data.value || data.value.startsWith('--')) throw new Error('--data needs the plugin\'s data folder');
  if (cwd.value !== undefined && (!cwd.value || cwd.value.startsWith('--'))) throw new Error('--cwd needs a folder');
  if (agent.value !== undefined && command !== 'architect') throw new Error('--agent goes with architect');
  if (json.on && command !== 'show') throw new Error('--json goes with show');

  const { project, repo, roles } = projectSettings(projectDir(cwd.value ?? process.cwd())).settings;

  if (command === 'show') {
    const architect = readArchitect(data.value, repo);
    if (json.on) {
      console.log(JSON.stringify({ project, repo, roles, architect }, null, 2));
      return;
    }
    console.log(architect
      ? `"${architect.title}" (${who(architect)}) is the Architect for ${project} since ${architect.since}.`
      : `No Architect is recorded for ${project}.`);
    return;
  }

  const [id, title] = args;
  if (!id || !title || id.startsWith('--')) throw new Error('architect needs an id and a title');
  const architect = recordArchitect(data.value, repo, { sessionId: id, title, agent: agent.value });
  console.log(`"${architect.title}" is the Architect for ${project} now, since ${architect.since}. It grants no shipping.`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
