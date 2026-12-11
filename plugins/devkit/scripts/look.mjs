#!/usr/bin/env node
// Where a project's look is written down: one private Design System artifact
// in Jason's Claude account, made from the project's own stylesheet, fonts,
// mark and components, its address kept in the toolkit's data folder, so no
// project carries a commit for it. Every canvas mockup of the project's
// screens draws on it (skills/ask/mockups.md).
// Usage: node look.mjs show|set <address> --cwd <projectDir> --data <dir>

import { addressCli } from './lib/address.mjs';
import { isMain } from './lib/main.mjs';

const USAGE = 'Usage: look.mjs show|set <address> --cwd <projectDir> --data <dir>';

if (isMain(import.meta.url)) {
  try {
    addressCli(process.argv.slice(2), { folder: 'looks', what: 'look', usage: USAGE });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
