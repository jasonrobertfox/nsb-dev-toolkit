import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check } from '../plugins/devkit/scripts/check.mjs';
import { develop } from '../plugins/devkit/scripts/develop.mjs';
import { setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { commitOn, gitFixture, piece, project } from './helpers.mjs';

/** A stand-in for the check and the project's shell commands, answering per command; every call recorded. */
export function shell(answers = {}) {
  const calls = [];
  /** For each command, the DEVKIT_PUSH it was run with, if any. */
  const pushes = {};
  const runShell = (command, cwd, opts) => {
    calls.push(command);
    pushes[command] = opts?.env?.DEVKIT_PUSH;
    return { ok: answers[command] ?? true };
  };
  runShell.calls = calls;
  runShell.pushes = pushes;
  return runShell;
}

export const originRef = (p, ref) => {
  try {
    return run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: p.bare });
  } catch {
    return null;
  }
};
export const originFile = (p, ref, file) => run('git', ['show', `${ref}:${file}`], { cwd: p.bare });

/** Commit `files` on main in the main checkout, which has main checked out. */
export function onMain(p, files, message) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(p.dir, file), text);
  p.git('add', '-A');
  p.git('commit', '-q', '-m', message);
}

/** Commit `files` in the release checkout, on no branch, and push them to origin's develop. */
export function inTree(tree, files, message) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(tree, file), text);
  run('git', ['add', '-A'], { cwd: tree });
  run('git', ['commit', '-q', '-m', message], { cwd: tree });
  run('git', ['push', '-q', 'origin', 'HEAD:refs/heads/develop'], { cwd: tree });
}

/** Cache the committed history only. Worktrees and check receipts belong to each test. */
const versionedProject = gitFixture((extra) => {
  const p = project({ extra: { commands: { check: 'npm test', ship: 'npm run ship', live: 'npm run live' }, ...extra } });
  onMain(p, { 'package.json': '{\n  "name": "portal",\n  "version": "0.1.0"\n}\n' }, 'The package.');
  p.git('tag', 'v0.1.0', 'main');
  p.git('checkout', '-q', 'develop');
  p.git('merge', '-q', '--no-edit', 'main');
  p.git('checkout', '-q', 'main');
  commitOn(p.dir, 'develop', { 'bills.txt': 'bills\n' }, 'The bills list.\n\nReports: #12');
  p.git('push', '-q', 'origin', 'main', 'develop', 'v0.1.0');
  return p;
});

/** A project with v0.1.0 on main and a checked piece on develop. */
export function releaseReady({ extra = {} } = {}) {
  const p = versionedProject(extra);
  const tree = develop(p.dir).worktree;
  check(tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  return { ...p, tree };
}

export function patchReady(files) {
  const p = releaseReady({ extra: { commands: { check: 'npm test', patch: 'npm run patch', live: 'npm run live' } } });
  const branch = 'fix/14-total';
  const w = piece(p, branch, { base: 'main', issues: [14], files });
  run('git', ['push', '-q', '-u', 'origin', branch], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', branch, 'handed-over');
  return { ...p, branch };
}
