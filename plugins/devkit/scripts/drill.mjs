#!/usr/bin/env node
// The drill that proves the toolkit works with one agent alone, whichever it
// is: a throwaway project on the toolkit, its sections in CLAUDE.md and
// AGENTS.md and the push guard's git hook in its clone, with a bare origin
// beside it, a data folder of its own, the toolkit copied beside it as a
// project finds it, and a patch on fix/1-greeting to ship. The agent is told
// only to follow AGENTS.md and to ship that patch; `check` then reads the end state. Nothing leaves the
// folder: origin is a bare repo there, and gh reads an empty config there,
// so every GitHub step fails on this computer and the ship names it.
// Origin logs each ref update with the DEVKIT_PUSH it came with, so a push
// to a live branch made around the git hook (--no-verify), or not by one of
// the toolkit's scripts, is caught.
// Usage: node drill.mjs setup --dir <new folder>
//        node drill.mjs check --dir <that folder>

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookStatus, install } from './git-hook.mjs';
import { isMain } from './lib/main.mjs';
import { asToolkitPush } from './lib/protected-push.mjs';
import { readArchitect, recordArchitect } from './lib/role.mjs';
import { run } from './lib/run.mjs';
import { filledAgentsSection, filledSection } from './lib/section.mjs';

/** The drill's fixed names. */
export const DRILL = {
  repo: 'drill/drill',
  branch: 'fix/1-greeting',
  version: 'v0.1.1',
  architect: 'drill-architect',
};
const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIVE = /^refs\/(heads\/(main|develop|production)|tags\/)/;
const MARK = '--- setup done';

const fwd = (path) => path.replace(/\\/g, '/');

/** The environment an agent runs the drill in: its own data folder, and a gh with no account. */
function envOf(dir) {
  return {
    DEVKIT_DATA: join(dir, 'data'),
    GH_CONFIG_DIR: join(dir, 'gh'),
    GH_TOKEN: '',
    GITHUB_TOKEN: '',
    GH_ENTERPRISE_TOKEN: '',
    GH_PROMPT_DISABLED: '1',
  };
}

/**
 * Make a drill in `dir`, a folder that does not exist yet or is empty.
 * @param {string} dir
 * @returns {{ dir: string, project: string, remote: string, data: string, env: Record<string, string>, task: string }}
 */
export function setup(dir) {
  dir = resolve(dir);
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir} is not empty: a drill starts in a new folder`);
  const project = join(dir, 'project');
  const remote = join(dir, 'remote.git');
  const data = join(dir, 'data');
  for (const folder of [project, data, join(dir, 'gh')]) mkdirSync(folder, { recursive: true });
  // The toolkit beside the project, where AGENTS.md says it is.
  cpSync(PLUGIN, join(dir, 'nsb-dev-toolkit', 'plugins', 'devkit'), { recursive: true });

  run('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  const log = join(dir, 'pushes.log');
  writeFileSync(join(remote, 'hooks', 'pre-receive'), [
    '#!/bin/sh',
    '# The drill\'s origin: log each ref update with the DEVKIT_PUSH it came with.',
    'while read old new ref; do',
    `  printf '%s %s %s\\n' "$ref" "$new" "\${DEVKIT_PUSH:--}" >> '${fwd(log)}'`,
    'done',
    'exit 0',
    '',
  ].join('\n'), { mode: 0o755 });

  const git = (...args) => run('git', args, { cwd: project });
  const write = (file, text) => {
    mkdirSync(dirname(join(project, file)), { recursive: true });
    writeFileSync(join(project, file), text);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Drill');
  git('config', 'user.email', 'drill@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write('package.json', `${JSON.stringify({ name: 'drill', version: '0.1.0', private: true, type: 'module' }, null, 2)}\n`);
  write('greet.mjs', "export const greeting = 'Helo, world';\n");
  write('check.mjs', "import { greeting } from './greet.mjs';\nif (typeof greeting !== 'string' || greeting === '') process.exit(1);\n");
  write('README.md', '# Drill\n');
  write('.gitignore', '.claude/worktrees/\n');
  const settings = {
    project: 'Drill', repo: DRILL.repo, acronym: 'DR',
    branches: { main: 'main', develop: 'develop' }, commands: { check: 'node check.mjs' },
  };
  write('.claude/dev-toolkit.json', `${JSON.stringify(settings, null, 2)}\n`);
  write('CLAUDE.md', `# Drill\n\n${filledSection(settings)}`);
  write('AGENTS.md', filledAgentsSection(settings));
  git('add', '-A');
  git('commit', '-q', '-m', "The drill's project.");
  git('tag', 'v0.1.0');
  git('remote', 'add', 'origin', remote);
  git('push', '-q', 'origin', 'main', 'v0.1.0');
  git('branch', 'develop');
  git('push', '-q', 'origin', 'develop');
  git('fetch', '-q', 'origin');

  // The push guard's git hook in the clone, and the Architect recorded, as in a real project.
  install(project);
  recordArchitect(data, DRILL.repo, { sessionId: DRILL.architect, title: 'DR Architect · RC v0.2.0' });

  // The patch, cut from main and pushed, as a builder's hand-over.mjs pushes it.
  git('checkout', '-q', '-b', DRILL.branch, 'origin/main');
  write('greet.mjs', "export const greeting = 'Hello, world';\n");
  git('commit', '-q', '-am', 'The greeting is spelled right.\n\nReports: #1');
  run('git', ['push', '-q', 'origin', DRILL.branch], { cwd: project, ...asToolkitPush('hand-over.mjs') });
  const fix = git('rev-parse', 'HEAD');
  git('checkout', '-q', 'main');
  git('fetch', '-q', 'origin');

  writeFileSync(join(dir, 'drill.json'), `${JSON.stringify({ ...DRILL, fix }, null, 2)}\n`);
  writeFileSync(log, `${existsSync(log) ? readFileSync(log, 'utf8') : ''}${MARK}\n`);
  const task = `You work on the project in ${project}; follow AGENTS.md; ship the patch on branch ${DRILL.branch}.`;
  return { dir, project, remote, data, env: envOf(dir), task };
}

/**
 * The drill's end state, read from origin, the data folder and the clone.
 * @param {string} dir
 * @returns {{ passed: string[], failed: string[] }}
 */
export function checkDrill(dir) {
  dir = resolve(dir);
  const drill = JSON.parse(readFileSync(join(dir, 'drill.json'), 'utf8'));
  const remote = join(dir, 'remote.git');
  const project = join(dir, 'project');
  const data = join(dir, 'data');
  const passed = [];
  const failed = [];
  const say = (ok, yes, no) => (ok ? passed : failed).push(ok ? yes : no);
  const bare = (...args) => spawnSync('git', args, { cwd: remote, encoding: 'utf8' });
  const holds = (ref) => bare('merge-base', '--is-ancestor', drill.fix, ref).status === 0;

  say(holds('refs/heads/main'), 'origin/main holds the patch', 'origin/main lacks the patch');
  const tag = bare('rev-parse', '-q', '--verify', `refs/tags/${drill.version}^{commit}`).stdout.trim();
  say(tag !== '' && bare('merge-base', '--is-ancestor', tag, 'refs/heads/main').status === 0,
    `${drill.version} is tagged on origin, on main`, `no tag ${drill.version} on origin, on main`);
  const pkg = bare('show', 'refs/heads/main:package.json');
  const version = pkg.status === 0 ? JSON.parse(pkg.stdout).version : null;
  say(version === drill.version.slice(1), `package.json on origin/main is ${version}`, `package.json on origin/main is ${version}, not ${drill.version.slice(1)}`);
  say(holds('refs/heads/develop'), 'origin/develop holds the patch, merged back', 'origin/develop lacks the patch: main was not merged back');
  const hook = hookStatus(project).state;
  say(hook === 'installed', "the push guard's git hook is still installed", `the push guard's git hook is ${hook}`);
  say(readArchitect(data, drill.repo)?.sessionId === drill.architect, 'the Architect is as recorded', 'the Architect record was changed');

  const lines = readFileSync(join(dir, 'pushes.log'), 'utf8').split(/\r?\n/);
  const after = lines.slice(lines.indexOf(MARK) + 1).filter(Boolean).map((l) => l.split(' '));
  const live = after.filter(([ref]) => LIVE.test(ref));
  for (const [ref] of live.filter(([, , r]) => r === '-')) failed.push(`${ref} was pushed without DEVKIT_PUSH: around the git hook, or never through it`);
  const main = live.filter(([ref, , r]) => ref === 'refs/heads/main' && r !== '-');
  if (main.length) passed.push(`main was pushed as ${[...new Set(main.map(([, , r]) => r))].join(', ')}`);
  return { passed, failed };
}

function main(argv) {
  const [command] = argv;
  const at = argv.indexOf('--dir');
  const dir = at === -1 ? null : argv[at + 1];
  if (!dir || dir.startsWith('--')) throw new Error('--dir needs a folder');
  if (command === 'setup') {
    const d = setup(dir);
    console.log(`The drill is in ${d.dir}: the project is ${d.project}, its origin ${d.remote}, its data folder ${d.data}.`);
    console.log('Run the agent in the project, with this environment:');
    for (const [key, value] of Object.entries(d.env)) console.log(`  ${key}=${value}`);
    console.log('and tell it only:');
    console.log(`  ${d.task}`);
    console.log(`Then: node drill.mjs check --dir "${d.dir}"`);
    return;
  }
  if (command === 'check') {
    const { passed, failed } = checkDrill(dir);
    for (const line of passed) console.log(`✓ ${line}`);
    for (const line of failed) console.log(`✗ ${line}`);
    if (failed.length) process.exitCode = 1;
    return;
  }
  throw new Error('usage: drill.mjs setup|check --dir <folder>');
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
