#!/usr/bin/env node
// Where a project's roadmap is: one private artifact page in Jason's Claude
// account, its address kept in the toolkit's data folder, so no project
// carries a commit for it. The release manager reads it when it plans a
// release and updates the page when a piece is finished and when a release ships.
// Usage: node roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>

import { addressCli, addressFile, readAddress, setAddress } from './lib/address.mjs';
import { isMain } from './lib/main.mjs';

const FOLDER = 'roadmaps';
const USAGE = 'Usage: roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>';

/** The file that holds a repo's roadmap address: `<dataDir>/roadmaps/<owner>__<name>.json`. */
export const roadmapFile = (dataDir, repo) => addressFile(dataDir, repo, FOLDER);

/** The roadmap's address, or null when the project has none. */
export const readRoadmap = (dataDir, repo) => readAddress(dataDir, repo, FOLDER);

/** Record the roadmap's address. */
export const setRoadmap = (dataDir, repo, url) => setAddress(dataDir, repo, FOLDER, url, 'roadmap');

if (isMain(import.meta.url)) {
  try {
    addressCli(process.argv.slice(2), { folder: FOLDER, what: 'roadmap', usage: USAGE });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
