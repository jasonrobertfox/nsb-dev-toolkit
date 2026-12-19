import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { piece, project } from './helpers.mjs';

export const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'finish.mjs');

/** A piece pushed and handed over, as hand-over.mjs leaves it. */
export function handed(p, branch, opts) {
  const w = piece(p, branch, opts);
  run('git', ['push', '-q', '-u', 'origin', branch], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', branch, 'handed-over');
  return w;
}

export const originHas = (p, ref) => {
  try {
    return run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: p.bare });
  } catch {
    return null;
  }
};
export const onDevelop = (p, file) => {
  try {
    run('git', ['cat-file', '-e', `refs/heads/develop:${file}`], { cwd: p.bare });
    return true;
  } catch {
    return false;
  }
};

/**
 * Git to the real runner; gh as GitHub answers for `branch`'s open pull
 * request #7 (`pr` overrides its fields; null: there is none), whose merge
 * makes a merge commit on origin's develop as GitHub does. `fail` names gh
 * calls, by their start, that fail. Every gh call is in `.calls`.
 */
export function github(p, branch, { pr = {}, fail = [] } = {}) {
  const calls = [];
  const exec = (cmd, args, opts) => {
    if (cmd !== 'gh') return run(cmd, args, opts);
    const key = `gh ${args.join(' ')}`;
    calls.push(key);
    if (fail.some((f) => key.startsWith(f))) throw new Error(`${key.split(' --')[0]} failed`);
    if (args[0] === 'pr' && args[1] === 'view') {
      if (pr === null) throw new Error(`no pull requests found for branch "${branch}"`);
      return JSON.stringify({
        number: 7, state: 'OPEN', isDraft: false, baseRefName: 'develop', headRefName: branch,
        headRefOid: originHas(p, `refs/heads/${branch}`), title: 'The bills list', url: 'https://github.com/o/n/pull/7', ...pr,
      });
    }
    if (args[0] === 'pr' && args[1] === 'merge') {
      const head = args[args.indexOf('--match-head-commit') + 1];
      const git = (...a) => run('git', a, { cwd: p.bare });
      const tree = git('rev-parse', `${head}^{tree}`);
      const merge = git('commit-tree', tree, '-p', 'refs/heads/develop', '-p', head, '-m', args[args.indexOf('--subject') + 1]);
      git('update-ref', 'refs/heads/develop', merge);
    }
    return '';
  };
  exec.calls = calls;
  return exec;
}

// The live folder, after the merge

export const LIVE = '.claude/worktrees/develop';

/** A project whose live folder, named by a relative path, is a checkout of develop (or of `liveBranch`). */
export function liveProject({ liveFolder = { path: LIVE }, liveBranch = 'develop' } = {}) {
  const p = project({ extra: liveFolder ? { liveFolder } : {} });
  p.root = realpathSync.native(p.dir);
  if (liveBranch) {
    const live = join(p.root, ...LIVE.split('/'));
    if (liveBranch === 'develop') p.git('worktree', 'add', '-q', live, 'develop');
    else p.git('worktree', 'add', '-q', '-b', liveBranch, live, 'origin/develop');
    p.live = live;
  }
  return p;
}
