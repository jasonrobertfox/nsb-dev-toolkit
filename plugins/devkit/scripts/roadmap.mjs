#!/usr/bin/env node
// Where a project's roadmap is: one private artifact page in Jason's Claude
// account, its address kept in the toolkit's data folder, so no project
// carries a commit for it. The release manager reads it when it plans a
// release and updates the page when a piece is finished and when a release ships.
// Usage: node roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { roleFile } from './lib/role.mjs';
import { run } from './lib/run.mjs';

const USAGE = 'Usage: roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>';
const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;

/** The file that holds a repo's roadmap address: `<dataDir>/roadmaps/<owner>__<name>.json`. */
export function roadmapFile(dataDir, repo) {
  return join(dataDir, 'roadmaps', roleFile(dataDir, repo).split(/[\\/]/).pop());
}

/** The roadmap's address, or null when the project has none. */
export function readRoadmap(dataDir, repo) {
  try {
    const { url } = JSON.parse(readFileSync(roadmapFile(dataDir, repo), 'utf8'));
    return typeof url === 'string' && ADDRESS.test(url) ? url : null;
  } catch {
    return null;
  }
}

/** Record the roadmap's address. */
export function setRoadmap(dataDir, repo, url) {
  if (!ADDRESS.test(url ?? '')) throw new Error(`the roadmap's address must be an http or https address, not "${url}"`);
  const file = roadmapFile(dataDir, repo);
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

function main(argv) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--cwd' || argv[i] === '--data') {
      flags[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else words.push(argv[i]);
  }
  const [command, url] = words;
  if (!flags.data) throw new Error(`--data is required. ${USAGE}`);
  const { repo } = projectSettings(topOf(flags.cwd ?? process.cwd())).settings;
  if (command === 'show') {
    const found = readRoadmap(flags.data, repo);
    if (found) console.log(found);
  } else if (command === 'set') {
    setRoadmap(flags.data, repo, url);
    console.log(`The roadmap of ${repo} is ${url}.`);
  } else {
    throw new Error(`Say show or set. ${USAGE}`);
  }
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
