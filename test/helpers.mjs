import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

/**
 * A new git repo on `main` with one commit, in a temp folder whose name holds a space.
 * The folder is removed when the process exits.
 * @returns {{ dir: string, git: (...args: string[]) => string }}
 */
export function tempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'devkit test '));
  madeDirs.push(dir);
  const git = (...args) => run('git', args, { cwd: dir });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Devkit Test');
  git('config', 'user.email', 'devkit-test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('commit', '--allow-empty', '-m', 'First commit');
  return { dir, git };
}

/**
 * A stand-in for `run`. Each call's key is `cmd + ' ' + args.join(' ')`; the
 * longest table key it starts with gives the answer: a string is returned,
 * an Error is thrown. Every key is recorded in `.calls`.
 * @param {Record<string, string | Error>} table
 */
export function fakeExec(table) {
  const calls = [];
  const exec = (cmd, args = [], _opts) => {
    const key = `${cmd} ${args.join(' ')}`;
    calls.push(key);
    const match = Object.keys(table)
      .filter((prefix) => key.startsWith(prefix))
      .sort((a, b) => b.length - a.length)[0];
    if (match === undefined) throw new Error(`fakeExec: no entry for "${key}"`);
    const answer = table[match];
    if (answer instanceof Error) throw answer;
    return answer;
  };
  exec.calls = calls;
  return exec;
}

/**
 * Put a repo in the state after its project's refresh went onto develop:
 * origin's develop one commit ahead of where the repo stands, that commit
 * holding `files` (path → text, or an object written as JSON). With `push`
 * it is pushed to origin's develop and fetched; else only the remote-tracking
 * ref is set. The checkout is left on its branch, as it was.
 * @param {{ dir: string }} repo
 * @param {Record<string, string | object>} files
 * @param {{ push?: boolean }} [opts]
 */
export function developAhead(repo, files, { push = false } = {}) {
  const git = (...args) => run('git', args, { cwd: repo.dir });
  const back = git('symbolic-ref', '--short', 'HEAD');
  const tmp = 'devkit-test-develop';
  git('checkout', '-q', '-b', tmp);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo.dir, file)), { recursive: true });
    writeFileSync(join(repo.dir, file), typeof content === 'string' ? content : JSON.stringify(content));
  }
  git('add', '--', ...Object.keys(files));
  git('commit', '-q', '--allow-empty', '-m', 'The refresh, on develop');
  if (push) {
    git('push', '-q', 'origin', `${tmp}:develop`);
    git('fetch', '-q', 'origin');
  } else {
    git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  }
  git('checkout', '-q', back);
  git('branch', '-q', '-D', tmp);
}
