#!/usr/bin/env node
// A new project in one step: the folder, the settings naming develop, both
// toolkit sections (CLAUDE.md and AGENTS.md), the first commit, the GitHub
// repo with main and develop, and the status labels.
// Usage: node new-project.mjs --name "<Name>" [--slug <slug>] [--effort "<Keep effort>"] [--dry-run]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureLabels } from './labels.mjs';
import { isMain } from './lib/main.mjs';
import { slug as slugOf } from './lib/names.mjs';
import { filledAgentsSection, filledSection } from './lib/section.mjs';
import { run } from './lib/run.mjs';
import { SETTINGS_FILE } from './lib/settings.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {{ owner: string, projectsRoot: string, visibility: 'private' }} ToolkitConfig */
/** @typedef {{ dir: string, repo: string, visibility: string, files: Record<string, string> }} ProjectPlan */

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const NOT_FOUND = /Could not resolve to a Repository/i;
const CHECK = 'echo no checks yet';
const FIRST_COMMIT = "The project's first commit: the development toolkit's settings and sections";
const FIRST_VERSION = 'v0.1.0';

/**
 * What a new project will be: its folder, its repo and the text of each file.
 * Makes nothing.
 * @param {{ name: string, slug?: string, effort?: string, config: ToolkitConfig }} input
 * @returns {ProjectPlan}
 */
export function planNewProject({ name, slug, effort, config }) {
  const title = (name ?? '').trim();
  if (!title) throw new Error('the project needs a name');
  if (CONTROL.test(title)) throw new Error('the project name must not hold a control character (a new line, a tab and the like)');
  const projectSlug = slug ?? slugOf(title, Infinity);
  if (!SLUG.test(projectSlug)) {
    throw new Error(`"${projectSlug}" is not a usable slug: use lower-case letters, digits and hyphens, or give one with --slug`);
  }
  if (config.visibility !== 'private') throw new Error('config.json: visibility must be private');

  const repo = `${config.owner}/${projectSlug}`;
  const keepEffort = (effort ?? '').trim();
  const settings = {
    project: title,
    repo,
    keepEfforts: keepEffort ? [keepEffort] : [],
    branches: { main: 'main', develop: 'develop', production: null },
    commands: { check: CHECK, ship: null, patch: null, rollback: null, live: null },
    guard: { commands: [] },
    devServer: null,
  };
  const claudeMd = `# ${title}\n\n${filledSection(settings)}`;

  return {
    dir: join(config.projectsRoot, projectSlug),
    repo,
    visibility: config.visibility,
    files: {
      [SETTINGS_FILE]: `${JSON.stringify(settings, null, 2)}\n`,
      'CLAUDE.md': claudeMd,
      'AGENTS.md': filledAgentsSection(settings),
      '.gitignore': '.env\nnode_modules\n.claude/worktrees\n',
      'README.md': `# ${title}\n`,
    },
  };
}

/**
 * Make the project the plan describes. Refuses, having made nothing, when the
 * folder exists or the repo is already on GitHub. A step that fails later stops
 * the rest and leaves what was made; the error says what that is.
 * @param {ProjectPlan} plan
 * @param {Exec} exec
 */
export function createProject(plan, exec) {
  const { dir, repo } = plan;
  if (existsSync(dir)) throw new Error(`${dir} already exists; nothing was made`);
  let onGitHub = true;
  try {
    exec('gh', ['repo', 'view', repo]);
  } catch {
    onGitHub = false;
  }
  if (onGitHub) throw new Error(`${repo} is already on GitHub; nothing was made`);

  /** What has been made so far, as the start of a failure message. */
  let made = 'made nothing';
  /** Run one step; if it fails, say what was made before it and what was not. */
  const step = (notMade, work, nowMade) => {
    try {
      work();
    } catch (err) {
      const what = typeof notMade === 'function' ? notMade(err) : `${notMade}: ${err.message}`;
      throw new Error(`${dir}: ${made}; ${what}`);
    }
    made = nowMade;
  };

  const paths = Object.keys(plan.files);
  step('the folder was not made', () => mkdirSync(dir, { recursive: true }), 'made the folder');
  step('the files were not all written', () => {
    for (const path of paths) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), plan.files[path]);
    }
  }, 'made the folder and wrote the files');
  step('the git repo was not made', () => {
    exec('git', ['init', '-b', 'main'], { cwd: dir });
  }, 'made the folder, wrote the files and made the git repo');
  step('the first commit was not made', () => {
    exec('git', ['add', '--', ...paths], { cwd: dir });
    exec('git', ['commit', '-m', FIRST_COMMIT], { cwd: dir });
  }, 'made the folder and the first commit');
  step((err) => whatOfTheRepo(repo, dir, err, exec), () => {
    exec('gh', ['repo', 'create', repo, `--${plan.visibility}`, '--source', '.', '--push'], { cwd: dir });
  }, 'made the folder, the first commit and the GitHub repo');
  step(`develop was not pushed: to finish, \`git push origin main:refs/heads/develop\` in ${dir}`, () => {
    exec('git', ['push', '-q', 'origin', 'main:refs/heads/develop'], { cwd: dir });
  }, 'made the folder, the first commit, the GitHub repo and develop');
  step('not all the status labels were made', () => {
    ensureLabels(repo, exec);
  }, 'made everything');
}

/**
 * After `gh repo create` failed, asks GitHub once whether the repo got made
 * anyway and says so, with gh's message.
 * @param {string} repo
 * @param {string} dir
 * @param {Error} createError
 * @param {Exec} exec
 */
function whatOfTheRepo(repo, dir, createError, exec) {
  const message = createError.message;
  try {
    exec('gh', ['repo', 'view', repo]);
  } catch (err) {
    if (NOT_FOUND.test(err.message)) return `the GitHub repo was not created: ${message}`;
    return `could not tell whether the GitHub repo was created; check \`gh repo view ${repo}\`: ${message}`;
  }
  return `the GitHub repo ${repo} was created but the first commit may not have been pushed: ${message}. `
    + `To finish: \`git push -u origin main\` in ${dir}.`;
}

const OPTIONS = { '--name': 'name', '--slug': 'slug', '--effort': 'effort', '--projects-root': 'projectsRoot' };

function parseArgs(argv) {
  const args = { dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const option = argv[i];
    if (option === '--dry-run') {
      args.dryRun = true;
    } else if (option in OPTIONS) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${option} needs a value`);
      args[OPTIONS[option]] = value;
      i += 1;
    } else {
      throw new Error(`unknown option "${option}"; use --name, --slug, --effort or --dry-run`);
    }
  }
  if (!args.name) throw new Error('usage: new-project.mjs --name "<Name>" [--slug <slug>] [--effort "<Keep effort>"] [--dry-run]');
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  const config = JSON.parse(readFileSync(join(PLUGIN, 'config.json'), 'utf8'));
  if (args.projectsRoot) config.projectsRoot = args.projectsRoot;
  const plan = planNewProject({ name: args.name, slug: args.slug, effort: args.effort, config });

  if (args.dryRun) {
    console.log(`Folder: ${plan.dir}`);
    console.log(`Repo: ${plan.repo} (${plan.visibility})`);
    for (const [path, text] of Object.entries(plan.files)) {
      console.log(`\n--- ${path} ---\n${text}`);
    }
    return;
  }

  createProject(plan, run);
  console.log(plan.dir);
  console.log(`https://github.com/${plan.repo}`);
  console.log(`It will ship first as ${FIRST_VERSION}`);
  console.log(`Open a session in ${plan.dir} to start.`);
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
