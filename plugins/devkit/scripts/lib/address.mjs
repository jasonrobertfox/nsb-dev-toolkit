// One page's address per project, kept in the toolkit's data folder so no
// project carries a commit for it: the roadmap's (roadmap.mjs) and the
// project's look (look.mjs). `<dataDir>/<folder>/<owner>__<name>.json`.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { projectSettings } from './project.mjs';
import { roleFile } from './role.mjs';
import { run } from './run.mjs';

const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;

/** The file that holds a repo's address of one kind: `<dataDir>/<folder>/<owner>__<name>.json`. */
export function addressFile(dataDir, repo, folder) {
  return join(dataDir, folder, roleFile(dataDir, repo).split(/[\\/]/).pop());
}

/** The address, or null when the project has none. */
export function readAddress(dataDir, repo, folder) {
  try {
    const { url } = JSON.parse(readFileSync(addressFile(dataDir, repo, folder), 'utf8'));
    return typeof url === 'string' && ADDRESS.test(url) ? url : null;
  } catch {
    return null;
  }
}

/** Record the address; `what` names it in the refusal ("roadmap", "look"). */
export function setAddress(dataDir, repo, folder, url, what) {
  if (!ADDRESS.test(url ?? '')) throw new Error(`the ${what}'s address must be an http or https address, not "${url}"`);
  const file = addressFile(dataDir, repo, folder);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ url, since: new Date().toISOString() }, null, 2)}\n`);
}

/** The top of the checkout holding `dir`, or `dir` itself outside one. */
function topOf(dir) {
  try {
    return run('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

/**
 * The `show|set <address> --cwd <projectDir> --data <dir>` command. `show`
 * prints the address or nothing; `set` prints `The <what> of <repo> is <url>.`
 */
export function addressCli(argv, { folder, what, usage }) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--cwd' || argv[i] === '--data') {
      flags[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else words.push(argv[i]);
  }
  const [command, url] = words;
  if (!flags.data) throw new Error(`--data is required. ${usage}`);
  const { repo } = projectSettings(topOf(flags.cwd ?? process.cwd())).settings;
  if (command === 'show') {
    const found = readAddress(flags.data, repo, folder);
    if (found) console.log(found);
  } else if (command === 'set') {
    setAddress(flags.data, repo, folder, url, what);
    console.log(`The ${what} of ${repo} is ${url}.`);
  } else {
    throw new Error(`Say show or set. ${usage}`);
  }
}
