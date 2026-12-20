#!/usr/bin/env node
// Where a project stands against the toolkit's standard, check by check, and
// what would change. It only reads: the project, its git refs, the user's
// Claude settings, the desktop app's plugin lists and, through gh, the repo's
// labels and milestones and the latest release of each shared NSB package it uses.
// Usage: node audit.mjs --cwd <dir> [--json]

import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RETIRED_LABELS, STATUS_LABELS } from './labels.mjs';
import { DEPLOY_STANDARDS, deployFindings } from './lib/deploy.mjs';
import { isMain } from './lib/main.mjs';
import { projectFile, projectSettings, refreshBase } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { filledAgentsSection, filledSection, sectionOf } from './lib/section.mjs';
import { DROPPED_SETTINGS, SETTINGS_FILE, SettingsError } from './lib/settings.mjs';
import { nextVersion } from './next-version.mjs';
import { rulesCheck } from './rules.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */
/** @typedef {{ id: string, ok: boolean, found: string, change: string }} Finding */

const VERSION_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const REPLACED_PLUGINS = ['feature-dev', 'commit-commands', 'git-workflow-toolkit'];
const FITTING_BRANCH = /^(feat|fix|chore)\/\d/;
const MAX_LISTED = 10;

const ok = (found) => ({ ok: true, found, change: '' });
const notOk = (found, change) => ({ ok: false, found, change });

/** A filter on a different command in the same shell line cannot protect this lookup. */
function latestRunWithoutCommit(live) {
  return live?.split(/[|&;\r\n]/).some((command) =>
    /\bgh(?:\.exe)?\s+run\s+(?:list|ls)\b/i.test(command)
    && /\s(?:--limit[=\s]+|-L[=\s]*)1(?=\s|$|\))/.test(command)
    && !/\s(?:--commit[=\s]+|-c[=\s]*)[^\s-]/.test(command));
}

/** A function that runs `fn` once and gives the same answer, or the same error, every time. */
function once(fn) {
  let done = false;
  let value;
  let error;
  return () => {
    if (!done) {
      done = true;
      try {
        value = fn();
      } catch (err) {
        error = err;
      }
    }
    if (error) throw error;
    return value;
  };
}

/** Parsed JSON from a file, or null when the file is missing or does not parse. */
function readJsonOrNull(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** The text of a file, or null when it is missing. Other errors go through. */
function readTextOrNull(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

/** owner/name from a github.com remote address, or null. */
function githubRepo(url) {
  const m = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/
    .exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The highest vX.Y.Z of the given tags, or null. */
function highestVersion(tags) {
  return tags
    .filter((tag) => VERSION_TAG.test(tag))
    .sort((a, b) => {
      const [, a1, a2, a3] = VERSION_TAG.exec(a).map(Number);
      const [, b1, b2, b3] = VERSION_TAG.exec(b).map(Number);
      return b1 - a1 || b2 - a2 || b3 - a3;
    })[0] ?? null;
}

/** `0.2.0` or `v0.2.0` as numbers; null when it is not such a version. */
function versionParts(text) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? '').trim());
  return m ? m.slice(1).map(Number) : null;
}

/** Whether version `a` is older than `b`. */
function olderThan(a, b) {
  const [pa, pb] = [versionParts(a), versionParts(b)];
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i];
  return false;
}

/** The project's package.json files: at its root and one folder down, not in node_modules or a dot folder. */
function packageFiles(projectDir) {
  const files = ['package.json'];
  for (const entry of readdirSync(projectDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.')) {
      files.push(`${entry.name}/package.json`);
    }
  }
  return files;
}

/**
 * The version of `name` a package.json installs: from the package-lock.json
 * beside it, else from a tagged archive address such as
 * `.../archive/refs/tags/v0.1.0.tar.gz`; null when neither says.
 */
function installedVersion(projectDir, file, name, spec) {
  const lock = readJsonOrNull(join(projectDir, dirname(file), 'package-lock.json'));
  const locked = lock?.packages?.[`node_modules/${name}`]?.version ?? lock?.dependencies?.[name]?.version;
  if (versionParts(locked) !== null) return locked;
  const tagged = /\/refs\/tags\/v(\d+\.\d+\.\d+)\.(?:tar\.gz|zip)$/.exec(String(spec ?? ''));
  return tagged ? tagged[1] : null;
}

/** Every `manifest.json` in `dir` and up to `depth` folders below it. */
function manifestsUnder(dir, depth) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === 'manifest.json') found.push(join(dir, entry.name));
    else if (entry.isDirectory() && depth > 0) found.push(...manifestsUnder(join(dir, entry.name), depth - 1));
  }
  return found;
}

/**
 * The plugins the desktop app turns on, from its own plugin lists: each
 * `<desktopDataDir>/<account>/rpm/…/manifest.json`, an entry named by its
 * `.claude-plugin/plugin.json` beside the list, else by its display name.
 * The layout is the app's own and not documented, so anything it cannot
 * read is said, never taken for "none".
 * @param {string | null} desktopDataDir
 * @returns {{ names: string[] } | { unread: string }}
 */
function desktopPlugins(desktopDataDir) {
  if (desktopDataDir === null) return { unread: 'where it keeps its plugins on this computer is not known' };
  let accounts;
  try {
    accounts = readdirSync(desktopDataDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  } catch {
    return { unread: `${desktopDataDir} is not there` };
  }
  const manifests = [];
  for (const account of accounts) {
    const rpm = join(desktopDataDir, account.name, 'rpm');
    try {
      manifests.push(...manifestsUnder(rpm, 3));
    } catch {
      // this account folder has no plugin lists
    }
  }
  if (manifests.length === 0) return { unread: `no plugin list under ${desktopDataDir}` };
  const names = [];
  for (const manifest of manifests) {
    const plugins = readJsonOrNull(manifest)?.plugins;
    if (!Array.isArray(plugins)) return { unread: `${manifest} does not read as a plugin list` };
    for (const entry of plugins) {
      const own = readJsonOrNull(join(dirname(manifest), String(entry?.id), '.claude-plugin', 'plugin.json'))?.name;
      const name = typeof own === 'string' ? own : String(entry?.displayName ?? '');
      names.push(name.trim().toLowerCase().replace(/\s+/g, '-'));
    }
  }
  return { names };
}

/** A short list, cut at ten with "and N more". */
function listSome(items) {
  const shown = items.slice(0, MAX_LISTED).join(', ');
  return items.length > MAX_LISTED ? `${shown} and ${items.length - MAX_LISTED} more` : shown;
}

/** The checks, in the order they are reported. `standard` is the table's first column. */
const CHECKS = [
  {
    id: 'github-remote',
    standard: 'origin is a GitHub repo',
    check(ctx) {
      const url = ctx.origin();
      if (url === null) return notOk('no origin remote', 'create a private GitHub repo and push the project to it');
      if (githubRepo(url) === null) return notOk(`origin is ${url}`, 'move the project to a GitHub repo and make it origin');
      return ok(`origin is ${githubRepo(url)} on GitHub`);
    },
  },
  {
    id: 'settings',
    standard: `${SETTINGS_FILE} reads without problems`,
    check(ctx) {
      const { error, ref, settings } = ctx.settings();
      if (!error) {
        // A key the toolkit dropped is read past by every script, and named here until refresh's pull request takes it out.
        let raw = {};
        try {
          // Read where refresh reads it: a key a refresh on develop took out is gone, though main still has it.
          raw = JSON.parse(projectFile(ctx.projectDir, ctx.refreshBase(), SETTINGS_FILE) ?? '{}');
        } catch {
          // develop's copy may not parse, though the copy in use did: read as holding no dropped key
        }
        const dropped = DROPPED_SETTINGS.filter((key) => key in raw);
        if (dropped.length) return notOk(`the settings hold keys the toolkit dropped: ${dropped.join(', ')}`, 'run refresh.mjs --pr, which takes them out');
        if (latestRunWithoutCommit(settings.commands.live)) {
          return notOk('commands.live takes the latest run without filtering by commit',
            'use node "<toolkit>/scripts/live.mjs" workflow <file> or filter by DEVKIT_SHIP_SHA');
        }
      }
      // A refresh that went onto develop reaches main with the next release; until then develop's copy is the project's.
      if (!error && ref) return ok("the settings file reads cleanly; origin/develop's copy is the one in use until main has it");
      if (!error) return ok('the settings file reads cleanly');
      if (error.code === 'missing') return notOk('no settings file', `write ${SETTINGS_FILE} from the toolkit's template`);
      return notOk(`settings file has problems: ${error.problems.join('; ')}`, `fix ${SETTINGS_FILE}`);
    },
  },
  ...Object.entries(DEPLOY_STANDARDS).map(([id, standard]) => ({
    id, standard, check: (ctx) => ctx.deploy().find((f) => f.id === id),
  })),
  {
    id: 'version-tag',
    standard: 'the live commit is tagged vX.Y.Z, matching package.json',
    check(ctx) {
      const latest = highestVersion(ctx.tags());
      const pkgText = readTextOrNull(join(ctx.projectDir, 'package.json'));
      const pkgVersion = pkgText === null ? null : JSON.parse(pkgText).version ?? null;
      if (latest === null) {
        const version = pkgVersion ? `v${pkgVersion}` : nextVersion([], 'release');
        const found = pkgVersion ? `no version tag; package.json says ${pkgVersion}` : 'no version tag';
        return notOk(found, `tag the live commit ${version}`);
      }
      if (pkgVersion === null || latest === `v${pkgVersion}`) return ok(`latest tag ${latest}`);
      return notOk(`latest tag ${latest}; package.json says ${pkgVersion}`, `tag the live commit v${pkgVersion}, or set package.json to match ${latest}`);
    },
  },
  {
    id: 'status-labels',
    standard: `the four status labels: ${STATUS_LABELS.join(', ')}`,
    check(ctx) {
      const repo = ctx.repo();
      if (repo === null) return notOk('no GitHub repo to read', 'create the four labels once the repo is on GitHub');
      const names = new Set(JSON.parse(ctx.gh(['label', 'list', '--repo', repo, '--json', 'name', '--limit', '1000']))
        .map((label) => label.name));
      const missing = STATUS_LABELS.filter((label) => !names.has(label));
      const old = Object.keys(RETIRED_LABELS).filter((label) => names.has(label));
      if (missing.length === 0 && old.length === 0) return ok('all four');
      const found = [missing.length && `missing: ${missing.join(', ')}`, old.length && `old: ${old.join(', ')}`].filter(Boolean);
      const change = [missing.length && `create ${missing.join(', ')}`, old.length && `move off ${old.join(', ')}`].filter(Boolean);
      return notOk(found.join('; '), `${change.join(' and ')} (labels.mjs ensure)`);
    },
  },
  {
    id: 'milestone',
    standard: 'an open milestone named for the next release',
    check(ctx) {
      const settings = ctx.needSettings();
      if (typeof settings === 'string') return notOk(settings, `write ${SETTINGS_FILE} first`);
      const repo = ctx.repo();
      if (repo === null) return notOk('no GitHub repo to read', 'open a milestone once the repo is on GitHub');
      const titles = JSON.parse(ctx.gh(['api', `repos/${repo}/milestones?state=open&per_page=100`]))
        .map((milestone) => milestone.title);
      const open = titles.filter((title) => VERSION_TAG.test(title));
      if (open.length > 0) return ok(`open: ${open.join(', ')}`);
      return notOk('no open milestone named vX.Y.Z', `open the milestone ${nextVersion(ctx.tags(), 'release')}`);
    },
  },
  {
    id: 'branch-names',
    standard: 'branches are feat/, fix/ or chore/ then the issue number',
    check(ctx) {
      const odd = ctx.refs()
        .filter((ref) => ref.startsWith('refs/heads/'))
        .map((ref) => ref.slice('refs/heads/'.length))
        .filter((name) => !['main', 'develop', 'production'].includes(name) && !name.startsWith('release/v'))
        .filter((name) => !FITTING_BRANCH.test(name));
      if (odd.length === 0) return ok('every branch fits');
      return notOk(listSome(odd), 'finish, merge or delete them; new work starts on feat/<issue>-<few-words> (nothing is renamed here)');
    },
  },
  {
    id: 'develop-branch',
    standard: 'the project names develop, and origin has it',
    check(ctx) {
      const settings = ctx.needSettings();
      if (typeof settings === 'string') return notOk(settings, `write ${SETTINGS_FILE} first`);
      const name = settings.branches.develop;
      if (!name) return notOk('its settings name no develop', 'run refresh.mjs --pr, which makes develop from main and names it');
      if (!ctx.refs().includes(`refs/remotes/origin/${name}`)) {
        return notOk(`origin has no ${name}`, `run refresh.mjs --pr, which makes ${name} from main`);
      }
      return ok(`${name} is on origin`);
    },
  },
  {
    id: 'claude-md',
    standard: "CLAUDE.md and AGENTS.md hold the toolkit's sections",
    check(ctx) {
      // Read where refresh reads them, origin's develop: a main checkout on main still holds the sections before its refresh.
      const text = projectFile(ctx.projectDir, ctx.refreshBase(), 'CLAUDE.md');
      if (text === null) return notOk('no CLAUDE.md', "write CLAUDE.md with the toolkit's section");
      const have = sectionOf(text);
      if (have === null) return notOk("CLAUDE.md without the toolkit's section", "add the toolkit's section to CLAUDE.md");
      // The sections are copies of the toolkit's templates for cloud sessions and other agents (Codex); ones that lag
      // fail nothing, since a local session reads the rules from the plugin and refresh.mjs --pr brings them up.
      const settings = ctx.needSettings();
      if (typeof settings === 'string') return ok("the toolkit's section is there; with no settings to fill it, it could not be compared");
      const fix = 'run refresh.mjs --pr, which writes both sections';
      const agents = projectFile(ctx.projectDir, ctx.refreshBase(), 'AGENTS.md');
      if (agents === null) return notOk("no AGENTS.md: other agents read the toolkit's rules there", fix);
      const theirs = sectionOf(agents);
      if (theirs === null) return notOk("AGENTS.md without the toolkit's section", fix);
      if (have === filledSection(settings).trim() && theirs === filledAgentsSection(settings).trim()) {
        return ok("the toolkit's sections are there and current, in CLAUDE.md and AGENTS.md");
      }
      return ok("the toolkit's sections are there, in CLAUDE.md and AGENTS.md; they differ from the toolkit's templates, and refresh.mjs --pr brings them up");
    },
  },
  {
    id: 'rules-files',
    standard: 'no rules file names a retired thing or restates a section rule',
    check(ctx) {
      const { findings } = rulesCheck(ctx.projectDir, { home: dirname(ctx.userSettingsPath), ref: ctx.refreshBase() });
      if (!findings.length) return ok('none');
      const shown = findings.slice(0, 3).map((f) => `${f.file}:${f.line} ${f.why}`).join('; ');
      return notOk(`${findings.length} line${findings.length === 1 ? '' : 's'}: ${shown}${findings.length > 3 ? '; …' : ''}`,
        'refresh.mjs --dry-run shows them all: tracked lines go in its pull request with --drop-rules, the rest by hand on Jason\'s yes');
    },
  },
  {
    id: 'feedback',
    standard: 'a React app includes nsb-feedback',
    check(ctx) {
      const lacking = packageFiles(ctx.projectDir).filter((file) => {
        const pkg = readJsonOrNull(join(ctx.projectDir, file));
        if (pkg === null || typeof pkg !== 'object') return false;
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        return 'react' in deps && !('nsb-feedback' in deps);
      });
      if (lacking.length === 0) return ok('no React app without nsb-feedback');
      return notOk(`React without nsb-feedback: ${lacking.join(', ')}`, `add nsb-feedback to ${lacking.join(', ')}`);
    },
  },
  {
    id: 'shared-packages',
    standard: 'each shared NSB package it uses is on its latest release',
    check(ctx) {
      const current = [];
      const behind = [];
      for (const { package: name, repo } of ctx.shared) {
        for (const file of packageFiles(ctx.projectDir)) {
          const pkg = readJsonOrNull(join(ctx.projectDir, file));
          const deps = pkg !== null && typeof pkg === 'object' ? { ...pkg.dependencies, ...pkg.devDependencies } : {};
          if (!(name in deps)) continue;
          const where = file === 'package.json' ? name : `${name} in ${dirname(file)}`;
          const have = installedVersion(ctx.projectDir, file, name, deps[name]);
          const latest = ctx.latest(repo);
          if (latest === null) current.push(`${where} ${have ?? ''}, no release yet`.replace(' ,', ','));
          else if (have === null) behind.push(`${where} at a version not known, latest ${latest}`);
          else if (olderThan(have, latest)) behind.push(`${where} ${have}, latest ${latest}`);
          else current.push(`${where} ${have}`);
        }
      }
      if (behind.length > 0) return notOk(listSome(behind), 'bring each up to its latest release, as a piece of the next release');
      return ok(current.length === 0 ? 'uses none' : listSome(current));
    },
  },
  {
    id: 'keep-efforts',
    standard: "the settings name the project's Keep efforts",
    check(ctx) {
      const settings = ctx.needSettings();
      if (typeof settings === 'string') return notOk(settings, `write ${SETTINGS_FILE} first`);
      if (settings.keepEfforts.length > 0) return ok(settings.keepEfforts.join(', '));
      return notOk('no Keep effort named', "name the project's Keep effort in keepEfforts");
    },
  },
  {
    id: 'plugins',
    standard: 'no plugin the toolkit replaces is on',
    check(ctx) {
      const enabled = ctx.userSettings()?.enabledPlugins;
      const user = enabled && typeof enabled === 'object'
        ? Object.keys(enabled).filter((name) => enabled[name] === true
          && REPLACED_PLUGINS.some((prefix) => name.startsWith(`${prefix}@`)))
        : [];
      const desktop = ctx.desktopPlugins();
      const app = 'names' in desktop ? [...new Set(desktop.names.filter((name) => REPLACED_PLUGINS.includes(name)))] : [];
      const unread = 'unread' in desktop ? `; could not tell for the desktop app: ${desktop.unread}` : '';
      if (user.length === 0 && app.length === 0) {
        return ok(unread ? `none on in your user settings${unread}` : 'none of them on');
      }
      const on = [...user, ...app.map((name) => `${name} (desktop app)`)];
      const changes = [];
      if (app.length) changes.push(`turn off ${app.join(', ')} in the desktop app's plugin settings`);
      if (user.length) changes.push(`turn off ${user.join(', ')} in your user settings`);
      return notOk(`on: ${on.join(', ')}${unread}`, changes.join(', and '));
    },
  },
  {
    id: 'remote-control',
    standard: 'sessions are remote controllable',
    check(ctx) {
      const offs = [];
      for (const file of ['.claude/settings.json', '.claude/settings.local.json']) {
        if (readJsonOrNull(join(ctx.projectDir, file))?.remoteControlAtStartup === false) {
          offs.push({ where: file, line: 'remoteControlAtStartup: false' });
        }
      }
      const user = ctx.userSettings();
      if (user?.disableRemoteControl === true) offs.push({ where: 'your user settings', line: 'disableRemoteControl: true' });
      if (user?.remoteControlAtStartup === false) offs.push({ where: 'your user settings', line: 'remoteControlAtStartup: false' });

      if (offs.length > 0) {
        return notOk(
          `turned off: ${offs.map((o) => `${o.where} sets ${o.line}`).join('; ')}`,
          offs.map((o) => `remove the line ${o.line} from ${o.where}`).join('; '),
        );
      }
      return ok(user?.remoteControlAtStartup === true
        ? 'nothing turns it off; on for terminal sessions too'
        : "nothing turns it off; left to the desktop app's switch");
    },
  },
];

/** Thrown inside a check when gh fails; reported as "could not reach GitHub". */
class GitHubUnreachable extends Error {}

/**
 * Where a project stands against the standard: one finding per check,
 * always in order. It only reads.
 * @param {string} projectDir
 * @param {{ exec: Exec, userSettingsPath: string, desktopDataDir?: string | null,
 *   shared?: { package: string, repo: string }[] }} opts
 *   `exec` is used for gh only; git is run directly against `projectDir`.
 *   `desktopDataDir` is the desktop app's data folder, which lists the plugins it turns on; null when not known.
 *   `shared` names the shared NSB packages and their repos (config.json's `shared`).
 * @returns {Finding[]}
 */
export function audit(projectDir, { exec, userSettingsPath, desktopDataDir = null, shared = [] }) {
  const git = (...args) => run('git', args, { cwd: projectDir });
  const releases = new Map();
  const ctx = {
    projectDir,
    shared,
    userSettingsPath,
    /** The highest vX.Y.Z tag of a GitHub repo, or null when it has none; read once per repo. */
    latest(repo) {
      if (!releases.has(repo)) {
        releases.set(repo, highestVersion(lines(ctx.gh(['api', `repos/${repo}/tags`, '--paginate', '--jq', '.[].name']))));
      }
      return releases.get(repo);
    },
    settings: once(() => {
      try {
        return { ...projectSettings(projectDir), error: null };
      } catch (err) {
        if (err instanceof SettingsError) return { settings: null, error: err, ref: null };
        throw err;
      }
    }),
    /** Where refresh reads the project's sections, settings and rules files, as its own checks must: origin's develop where there is one. */
    refreshBase: once(() => refreshBase(projectDir, ctx.settings().ref)),
    /** The settings, or why a check that needs them cannot use them. */
    needSettings() {
      const { settings, error } = ctx.settings();
      if (!error) return settings;
      return error.code === 'missing' ? 'no settings file' : 'settings file has problems';
    },
    origin: once(() => {
      const remotes = lines(git('remote'));
      return remotes.includes('origin') ? git('remote', 'get-url', 'origin') : null;
    }),
    repo: once(() => {
      const url = ctx.origin();
      return url === null ? null : githubRepo(url);
    }),
    refs: once(() => lines(git('for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'))),
    deploy: once(() => deployFindings(projectDir, { ...ctx.settings(), refs: ctx.refs() })),
    tags: once(() => lines(git('tag', '--list'))),
    userSettings: once(() => readJsonOrNull(userSettingsPath)),
    desktopPlugins: once(() => desktopPlugins(desktopDataDir)),
    gh(args) {
      try {
        return exec('gh', args, { cwd: projectDir });
      } catch (err) {
        throw new GitHubUnreachable(err.message);
      }
    },
  };

  return CHECKS.map(({ id, check }) => {
    try {
      return { id, ...check(ctx) };
    } catch (err) {
      if (err instanceof GitHubUnreachable) {
        return { id, ok: false, found: 'could not reach GitHub', change: 'check gh is signed in (gh auth status), then audit again' };
      }
      return { id, ok: false, found: `could not check: ${err.message}`, change: 'look into why, then audit again' };
    }
  });
}

// The table

const WIDTHS = [30, 32, 31];
const GAP = '  ';

/** Words wrapped to `width`; a word longer than the width is cut. */
function wrap(text, width) {
  const out = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > width) {
      if (line) {
        out.push(line);
        line = '';
      }
      out.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

/** One row: a mark, then the three cells side by side, wrapped. */
function row(mark, cells) {
  const wrapped = cells.map((cell, i) => wrap(cell, WIDTHS[i]));
  const height = Math.max(...wrapped.map((w) => w.length));
  const out = [];
  for (let i = 0; i < height; i++) {
    const parts = wrapped.map((w, col) => (w[i] ?? '').padEnd(WIDTHS[col]));
    out.push(`${i === 0 ? mark : ' '} ${parts.join(GAP)}`.trimEnd());
  }
  return out.join('\n');
}

/**
 * The findings as a plain-text table: the standard, this project, the change.
 * @param {Finding[]} findings
 * @returns {string}
 */
export function formatTable(findings) {
  const standards = new Map(CHECKS.map((c) => [c.id, c.standard]));
  const header = row(' ', ['The standard', 'This project', 'The change']);
  const rule = '-'.repeat(header.length);
  const rows = findings.map((f) => row(f.ok ? '✓' : '✗', [standards.get(f.id) ?? f.id, f.found, f.change]));
  return [header, rule, rows.join('\n\n')].join('\n');
}

// The command line

const CONFIG_JSON = join(dirname(fileURLToPath(import.meta.url)), '..', 'config.json');

/** Where the desktop app keeps its data on Windows; null elsewhere, where it is not known. */
const defaultDesktopDataDir = () => (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Claude-Data') : null);

/**
 * @param {string[]} argv
 * @param {{ exec?: Exec, out?: (text: string) => void, userSettingsPath?: string, desktopDataDir?: string | null,
 *   shared?: { package: string, repo: string }[] }} [opts]
 */
export function main(argv, opts = {}) {
  const cwdAt = argv.indexOf('--cwd');
  const projectDir = cwdAt === -1 ? process.cwd() : argv[cwdAt + 1];
  if (!projectDir || projectDir.startsWith('--')) throw new Error('--cwd needs a folder');
  const out = opts.out ?? ((text) => console.log(text));
  const config = JSON.parse(readFileSync(CONFIG_JSON, 'utf8'));
  const findings = audit(projectDir, {
    exec: opts.exec ?? run,
    userSettingsPath: opts.userSettingsPath ?? join(homedir(), '.claude', 'settings.json'),
    desktopDataDir: opts.desktopDataDir !== undefined ? opts.desktopDataDir : defaultDesktopDataDir(),
    shared: opts.shared ?? config.shared ?? [],
  });
  out(argv.includes('--json') ? JSON.stringify(findings, null, 2) : formatTable(findings));
}

if (isMain(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
