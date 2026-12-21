#!/usr/bin/env node
// Brings one project up to the toolkit on disk, run by hand in that project:
// - takes the toolkit's old git hooks out of its clone (the push guard and the
//   commit message check), putting back any hook that was there before them;
// - writes the toolkit's section of CLAUDE.md and AGENTS.md from the
//   templates, on a fresh checkout of origin's develop, and pushes the commit
//   to develop. The project's own text outside the markers is kept.
// Usage: node update.mjs [--cwd <dir>] [--dry-run]

import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { run } from './lib/run.mjs';
import { filledSection, withSection } from './lib/section.mjs';
import { readSettings } from './lib/settings.mjs';

/** @typedef {import('./lib/run.mjs').Exec} Exec */

/** The hooks the toolkit put in a clone, each with the line that marks it as the toolkit's. */
const OLD_HOOKS = [
  { name: 'pre-push', marker: '# devkit: pre-push guard', copy: 'devkit-pre-push.mjs' },
  { name: 'commit-msg', marker: '# devkit: commit-msg check', copy: 'devkit-commit-msg.mjs' },
];
const FILES = ['CLAUDE.md', 'AGENTS.md'];

/** The toolkit's version, from its plugin manifest. */
function toolkitVersion() {
  const manifest = join(dirname(fileURLToPath(import.meta.url)), '..', '.claude-plugin', 'plugin.json');
  return JSON.parse(readFileSync(manifest, 'utf8')).version;
}

/**
 * Take the toolkit's old hooks out of a clone's hooks folder. A hook of the
 * project's own kept beside one (`<name>.before-devkit`) goes back in its place.
 * @param {string} hooks  the clone's hooks folder
 * @param {boolean} dryRun
 * @returns {string[]} what was, or would be, done
 */
export function removeOldHooks(hooks, dryRun = false) {
  const done = [];
  for (const { name, marker, copy } of OLD_HOOKS) {
    const hook = join(hooks, name);
    const ours = existsSync(hook) && readFileSync(hook, 'utf8').includes(marker);
    const copied = join(hooks, copy);
    if (!ours && !existsSync(copied)) continue;
    done.push(`take out the ${name} hook`);
    if (dryRun) continue;
    if (ours) unlinkSync(hook);
    if (existsSync(copied)) unlinkSync(copied);
    const before = join(hooks, `${name}.before-devkit`);
    if (ours && existsSync(before)) renameSync(before, hook);
  }
  return done;
}

/**
 * Bring the project at `dir` up to the toolkit on disk.
 * @param {string} dir  any folder of the project
 * @param {{ dryRun?: boolean, exec?: Exec }} [opts]
 * @returns {{ steps: string[], commit: string | null }}
 */
export function update(dir, { dryRun = false, exec = run } = {}) {
  const git = (args, cwd = dir) => exec('git', args, { cwd });
  const top = dirname(resolve(dir, git(['rev-parse', '--path-format=absolute', '--git-common-dir'])));
  const settings = readSettings(top);
  const steps = removeOldHooks(git(['rev-parse', '--path-format=absolute', '--git-path', 'hooks'], top), dryRun);

  git(['fetch', '-q', 'origin'], top);
  const tree = mkdtempSync(join(tmpdir(), 'devkit-update-'));
  rmSync(tree, { recursive: true, force: true });
  git(['worktree', 'add', '-q', '--detach', tree, 'origin/develop'], top);
  let commit = null;
  try {
    const changed = [];
    for (const file of FILES) {
      const path = join(tree, file);
      const was = existsSync(path) ? readFileSync(path, 'utf8') : '';
      const now = withSection(was, filledSection(file, settings));
      if (now.replace(/\r\n/g, '\n') === was.replace(/\r\n/g, '\n')) continue;
      changed.push(file);
      if (!dryRun) writeFileSync(path, now);
    }
    if (changed.length) {
      const version = toolkitVersion();
      steps.push(`bring the toolkit's section in ${changed.join(' and ')} to v${version}, on develop`);
      if (!dryRun) {
        git(['add', '--', ...changed], tree);
        git(['commit', '-q', '-m', `The toolkit's section is brought up to v${version}.`], tree);
        commit = git(['rev-parse', '--short', 'HEAD'], tree);
        git(['push', '-q', 'origin', 'HEAD:refs/heads/develop'], tree);
      }
    }
  } finally {
    git(['worktree', 'remove', '--force', tree], top);
  }
  return { steps, commit };
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--cwd');
  const dir = resolve(at === -1 ? '.' : argv[at + 1] ?? '.');
  const dryRun = argv.includes('--dry-run');
  try {
    const { steps, commit } = update(dir, { dryRun });
    if (!steps.length) console.log('Nothing to update: the project matches the toolkit.');
    else console.log(`${dryRun ? 'Would' : 'Did'}:\n${steps.map((s) => `  ${s}`).join('\n')}${commit ? `\nCommit ${commit} is on develop.` : ''}`);
  } catch (err) {
    console.error(`update.mjs: ${err.message.split('\n')[0]}`);
    process.exitCode = 1;
  }
}
