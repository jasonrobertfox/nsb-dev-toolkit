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

export function mergedByApp(p, branches, { open = [], fail = [], body, mergedAt = new Date(Date.now() + 5).toISOString() } = {}) {
  const git = (...a) => run('git', a, { cwd: p.bare });
  const prs = branches.map((branch, i) => {
    const head = git('rev-parse', `refs/heads/${branch}`);
    const files = git('diff', '--name-only', `refs/heads/develop...${head}`).split(/\r?\n/).filter(Boolean);
    const merge = git('commit-tree', git('rev-parse', `${head}^{tree}`), '-p', 'refs/heads/develop', '-p', head, '-m', `Merge pull request #${7 + i}`);
    git('update-ref', 'refs/heads/develop', merge);
    return { number: 7 + i, title: `The work on ${branch}`, url: `https://github.com/o/n/pull/${7 + i}`, headRefName: branch, baseRefName: 'develop', mergedAt,
      body: body ?? `Reports: #${/\/(\d+)-/.exec(branch)[1]}\n`, files: files.map((path) => ({ path })) };
  });
  const calls = [];
  const exec = (cmd, args, opts) => {
    if (cmd !== 'gh') return run(cmd, args, opts);
    const key = `gh ${args.join(' ')}`;
    calls.push(key);
    if (fail.some((f) => key.startsWith(f))) throw new Error(`${key.split(' --')[0]} failed`);
    if (args[0] === 'pr' && args[1] === 'list') {
      const state = args[args.indexOf('--state') + 1];
      if (state === 'merged') return JSON.stringify(prs.map(({ files, ...pr }) => pr));
      return JSON.stringify(open.map((headRefName) => ({ number: 20, headRefName })));
    }
    if (args[0] === 'pr' && args[1] === 'view') return JSON.stringify({ files: prs.find((pr) => String(pr.number) === args[2]).files });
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
