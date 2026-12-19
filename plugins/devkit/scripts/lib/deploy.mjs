// The deploy part of the audit, also shown by refresh before a project is
// brought up to date. Inspect the files at one revision. Never run a project's
// commands, load its modules or ask the host to do anything.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { projectFile } from './project.mjs';
import { run } from './run.mjs';
import { shellCommands } from './shell.mjs';

export const DEPLOY_STANDARDS = {
  'production-branch': 'main is live',
  'deploy-workflow': 'only a push to main deploys, without repeating checks',
  'check-build': 'the whole check includes the production build',
};

const WORKFLOWS = '.github/workflows';
const finding = (id, found, change = '') => ({ id, ok: !change, found, change });

/** The workflow files beside the settings, including a new file in a checkout. */
function workflowFiles(dir, ref, exec) {
  let files;
  if (ref) {
    files = exec('git', ['ls-tree', '--name-only', ref, '--', WORKFLOWS + '/'], { cwd: dir }).split('\n');
  } else {
    try {
      files = readdirSync(join(dir, WORKFLOWS), { withFileTypes: true })
        .filter((entry) => entry.isFile()).map((entry) => WORKFLOWS + '/' + entry.name);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }
  return files.filter((file) => /\.ya?ml$/i.test(file)).sort();
}

function branchFinding(refs, branches) {
  const old = refs.filter((ref) => /^refs\/(heads|remotes\/[^/]+)\/(release|production)$/.test(ref))
    .map((ref) => ref.replace(/^refs\/(heads|remotes)\//, ''));
  if (branches?.production && branches.production !== branches.main) old.push('branches.production = ' + branches.production);
  return old.length
    ? finding('production-branch', old.join(', '), 'move deployment to main and retire the separate branch where the host allows it')
    : finding('production-branch', 'no separate deploy branch');
}

const unquote = (s) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
const BUILD = /^build(?:[:_-](?:prod(?:uction)?|release))?$/i;
const DEPLOY = /(?:^|[\W_])(?:deploy(?:ment)?|publish|ship)(?:$|[\W_])/i;
const CHECK = /\b(tests?|testing|type-?check|\w*lint|tsc|vitest|jest|mocha|pytest|playwright|cypress|e2e|ci|check|validate|coverage|audit|rspec|phpunit|shards?)\b/i;
const INSTALL = /^(?:(?:npm|bun) (?:ci|clean-install)|(?:pnpm|yarn|bun|pip3?|bundle|composer) install|uv sync)\b/;
const SETUP = /\b(checkout|setup|cache|login|auth|configure-credentials)\b/i;
const MIGRATE = /\b(migrate|migrations?)\b/i;

/** Commands named by what they run, or by their subcommand: `npx vitest`, `go test`. */
const RUNNERS = new Set(['node', 'npx', 'bunx', 'sh', 'bash', 'python', 'python3', 'uv', 'poetry', 'pipenv', 'bundle']);
const TOOLS = new Set(['go', 'cargo', 'make', 'just', 'task', 'mvn', './mvnw', 'gradle', './gradlew', 'dotnet', 'deno',
  'swift', 'mix', 'rake', 'composer', 'flutter', 'dart', 'turbo', 'nx', 'astro', 'biome', 'php']);
const PLAIN = /^(?!.*:\/\/)[\w@][\w@./:-]*$/;

// Keep only command names for the report: a plain word naming the tool, script
// or subcommand, never an option's value or quoted code. Arguments can hold secrets.
function command(words) {
  const text = words.join(' ');
  const script = /^(npm|pnpm|yarn|bun)\s+(?:(?:--prefix|--dir|-C)\s+(\S+)\s+)?(run(?:-script)?\s+)?([\w:.-]+)/.exec(text);
  let name = script?.[0] ?? words[0];
  if (!script && (RUNNERS.has(words[0]) || TOOLS.has(words[0]))) {
    let at = 1;
    while (at < words.length && (words[at].startsWith('-') || /^(?:run|exec|artisan)$/.test(words[at]))) at++;
    if (PLAIN.test(words[at] ?? '') && !/^-\w*[ce]$/.test(words[at - 1] ?? '')) name += ' ' + words[at];
  }
  if (words.includes('--check')) name += ' --check';
  const task = script && (script[1] !== 'npm' || script[3] || script[4] === 'test') ? script[4] : null;
  const build = task ? BUILD.test(task) : words.includes('build');
  return { name, task, folder: script?.[2], build, install: INSTALL.test(text), deploy: DEPLOY.test(text), migrate: MIGRATE.test(text) };
}

/** The commands a shell text runs. Locally, a command after `||` runs only when one before it failed. */
function commands(text, local = false) {
  return shellCommands(text).filter((c) => !local || !c.alternative).map((c) => command(c.words));
}

/** Follow package scripts without executing them. Stop at the production build:
 * its own checks belong on both machines, and at any part `stop` names. A script
 * can refer back to itself. */
function* expand(parts, scripts, local, stop = () => false, seen = new Set()) {
  for (const part of parts) {
    yield part;
    const { task, folder, build } = part;
    if (build || folder || !task || stop(part) || seen.has(task) || typeof scripts[task] !== 'string') continue;
    seen.add(task);
    yield* expand(commands(scripts[task], local), scripts, local, stop, seen);
  }
}

function buildFinding(scripts, check, deploys) {
  if (scripts === null) return finding('check-build', 'could not read package.json', 'check its scripts and commands.check for the production build');
  if (!deploys.length && !Object.keys(scripts ?? {}).some((name) => BUILD.test(name))) {
    return finding('check-build', 'no build or deploy found');
  }
  // A bare bundler may skip a privacy check in the package build the deploy runs.
  const required = deploys.flatMap((d) => d.builds).filter((b) => b.task);
  const parts = commands(check ?? '', true);
  const builds = [...expand(parts, scripts ?? {}, true)].filter((p) => p.build
    && (!p.task || p.folder || scripts === undefined || typeof scripts[p.task] === 'string'));
  const missing = required.find((r) => !builds.some((b) => b.task === r.task && b.folder === r.folder));
  if (builds.length && !missing) return finding('check-build', 'commands.check runs the build');
  const change = missing ? 'include ' + missing.name + ' in commands.check' : 'include the full production build and its checks in commands.check';
  return finding('check-build', 'no matching production build seen in commands.check', change);
}

const uncomment = (line) => line.replace(/(?:^|\s+)#.*$/, '').trimEnd();

// Inspect the workflow fields that run code, including literal and folded run
// blocks, whose lines are shell and keep their own comments and blank lines. A
// bare run: introduces defaults such as shell and working-directory.
function steps(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const line = uncomment(raw[i]);
    const match = /^(\s*(?:-\s+)?)['"]?(run|uses)['"]?:\s*(.+)$/.exec(line)
      ?? /^(\s*(?:-\s+)?\{.*?\b)['"]?(run|uses)['"]?:\s*([^,}]+)/.exec(line);
    if (!match) continue;
    const [, indent, kind, value] = match;
    let text = unquote(value);
    if (/^[|>][+-]?$/.test(text)) {
      const block = [];
      while (i + 1 < raw.length && (!raw[i + 1].trim() || raw[i + 1].search(/\S/) > indent.length)) block.push(raw[++i].trim());
      text = block.join(text.startsWith('>') ? ' ' : '\n');
    }
    if (kind === 'uses') {
      const name = text.split('@')[0];
      out.push({ name, setup: SETUP.test(name), build: /\bbuild\b/i.test(name), deploy: DEPLOY.test(name), migrate: MIGRATE.test(name) });
    } else out.push(...commands(text));
  }
  return out;
}

/** The common block and inline forms of on.push.branches. An ambiguous trigger needs review. */
function triggerOf(lines) {
  const at = lines.findIndex((line) => /^['"]?on['"]?:/.test(line));
  if (at < 0) return 'unknown';
  let trigger = lines[at].slice(lines[at].indexOf(':') + 1);
  for (let i = at + 1; i < lines.length && /^\s/.test(lines[i]); i++) trigger += ' ' + lines[i].trim();
  return trigger.trim();
}

function workflow(file, text, scripts) {
  if (text === null) return { file, builds: [], issues: ['could not read workflow'] };
  const raw = text.split(/\r?\n/);
  const lines = raw.map(uncomment).filter(Boolean);
  const actions = steps(raw);
  const named = lines.some((line) => /^\s*(?:-\s+)?(?:name:|[\w-]+:\s*$)/.test(line) && DEPLOY.test(line));
  if (!DEPLOY.test(file) && !named && !actions.some((a) => a.deploy)) return null;

  const issues = [];
  const trigger = triggerOf(lines);
  const normalized = trigger.replace(/[{}'"]/g, '').trim();
  if (!/^push:\s*branches:\s*(?:\[\s*main\s*\]|-\s+main)$/.test(normalized)) issues.push('trigger ' + trigger);
  const builds = actions.filter((a) => a.build);
  if (!actions.some((a) => a.install)) issues.push('no clean install seen');
  if (!builds.length) issues.push('no build seen');
  // Checks the release's local check already runs are extra work here, in a
  // step or inside the package scripts it runs. A project's other commands,
  // and the shell around them, are its own way to deploy.
  const isCheck = (a) => !a.setup && !a.install && CHECK.test(a.name);
  const extra = new Set([...expand(actions, scripts ?? {}, false, isCheck)].filter(isCheck).map((a) => a.name));
  if (extra.size) issues.push('review ' + [...extra].join(', '));
  return { file, issues, builds };
}

/**
 * @param {string} dir
 * @param {{ ref: string | null, settings: import('./settings.mjs').Settings | null,
 *   exec?: import('./run.mjs').Exec, refs?: string[] }} options
 */
export function deployFindings(dir, { ref, settings, exec = run, refs }) {
  const read = (file) => projectFile(dir, ref, file, exec);
  const branches = refs ?? exec('git', ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'], { cwd: dir }).split('\n');
  const pkg = read('package.json');
  let scripts;
  try {
    if (pkg !== null) scripts = JSON.parse(pkg)?.scripts ?? {};
  } catch {
    scripts = null;
  }
  const deploys = workflowFiles(dir, ref, exec).map((file) => workflow(file, read(file), scripts)).filter(Boolean);
  const gaps = deploys.filter((d) => d.issues.length).map((d) => d.file + ' (' + d.issues.join(', ') + ')');
  return [
    branchFinding(branches, settings?.branches),
    gaps.length
      ? finding('deploy-workflow', gaps.join(', '), 'on pushes to main only, install cleanly, build, migrate if needed and deploy')
      : finding('deploy-workflow', deploys.map((d) => d.file).join(', ') || 'no deploy workflow found'),
    buildFinding(scripts, settings?.commands.check, deploys),
  ];
}
