import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { claim, cloneOf } from '../plugins/devkit/scripts/lib/work.mjs';

// Git for Windows normally starts a launcher for every call. In this worker
// and its children, prefer the same installation's Git binary directly.
if (process.platform === 'win32' && !process.env.GIT_EXEC_PATH) {
  const core = run('git', ['--exec-path']);
  if (existsSync(join(core, 'git.exe'))) process.env.PATH = `${core};${process.env.PATH}`;
}

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

const inRepo = (dir) => (...args) => run('git', args, { cwd: dir });

/**
 * Build a pristine repository once per set of JSON inputs in this test worker.
 * Copy even for the first caller so the template is never handed to a test.
 * Build only through the common commits. Linked worktrees and board entries
 * point at absolute paths, so each scenario creates its own after copying.
 */
export function gitFixture(build) {
  const templates = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!templates.has(key)) templates.set(key, build(...args));
    const template = templates.get(key);
    const dir = tempDir('devkit test ');
    cpSync(template.dir, dir, { recursive: true });
    const repo = { dir, git: inRepo(dir) };
    if (template.bare) {
      repo.bare = tempDir('devkit origin ');
      cpSync(template.bare, repo.bare, { recursive: true });
      repo.git('remote', 'set-url', 'origin', repo.bare);
    }
    if (template.data) repo.data = tempDir('devkit data ');
    return repo;
  };
}

/**
 * A new git repo on `main` with one commit, in a temp folder whose name holds a space.
 * The folder is removed when the process exits.
 * @returns {{ dir: string, git: (...args: string[]) => string }}
 */
export const tempRepo = gitFixture(() => {
  const dir = tempDir('devkit test ');
  const git = inRepo(dir);
  // Keep user templates and sample hooks out of every copy.
  git('init', '--template=', '-b', 'main');
  mkdirSync(join(dir, '.git', 'hooks'), { recursive: true });
  mkdirSync(join(dir, '.git', 'info'), { recursive: true });
  git('config', 'user.name', 'Devkit Test');
  git('config', 'user.email', 'devkit-test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('commit', '--allow-empty', '-m', 'First commit');
  return { dir, git };
});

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

/**
 * A project `o/n` with its settings committed, a bare origin holding main
 * and, when `develop`, a develop branch one commit ahead pushed there; and
 * a data folder. `extra` settings go into the settings file.
 * The worktrees folder is kept out of the status, as start-work does.
 * @returns {{ dir: string, git: (...args: string[]) => string, bare: string, data: string }}
 */
export const project = gitFixture(({ develop = true, extra = {} } = {}) => {
  const repo = tempRepo();
  const bare = tempDir('devkit origin ');
  const data = tempDir('devkit data ');
  const settings = {
    project: 'Portal', repo: 'o/n', commands: { check: 'npm test' },
    ...(develop ? { branches: { develop: 'develop' } } : {}), ...extra,
  };
  writeFileSync(join(repo.dir, 'README.md'), 'Portal\n');
  mkdirSync(join(repo.dir, '.claude'), { recursive: true });
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), `${JSON.stringify(settings, null, 2)}\n`);
  writeFileSync(join(repo.dir, '.git', 'info', 'exclude'), '.claude/worktrees/\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  run('git', ['init', '-q', '--bare', '--template=', '-b', 'main', bare]);
  repo.git('remote', 'add', 'origin', bare);
  repo.git('push', '-q', 'origin', 'main');
  if (develop) {
    repo.git('branch', 'develop', 'main');
    commitOn(repo.dir, 'develop', { 'finished.txt': 'a finished piece\n' }, 'A finished piece.\n\nReports: #1');
    repo.git('push', '-q', 'origin', 'develop');
  }
  repo.git('fetch', '-q', 'origin');
  return { ...repo, bare, data };
});

/** Commit `files` (path → text) on `branch` without checking it out in `dir`, through a throwaway worktree. */
export function commitOn(dir, branch, files, message) {
  const tree = join(tempDir('devkit commit '), 'w');
  run('git', ['worktree', 'add', '-q', tree, branch], { cwd: dir });
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(tree, file)), { recursive: true });
    writeFileSync(join(tree, file), content);
  }
  run('git', ['add', '-A'], { cwd: tree });
  run('git', ['commit', '-q', '-m', message], { cwd: tree });
  run('git', ['worktree', 'remove', tree], { cwd: dir });
}

/**
 * A piece's worktree in project `p`: the branch cut from `origin/<base>`
 * under `.claude/worktrees/`, one commit of `files` with `message`, its
 * entry on the board with its issues and base.
 * @returns {{ tree: string, git: (...args: string[]) => string }}
 */
export function piece(p, branch, { base = 'develop', files = { [`${branch.replace(/\//g, '-')}.txt`]: `${branch}\n` }, message, issues = [12] } = {}) {
  const tree = join(p.dir, '.claude', 'worktrees', branch.replace(/\//g, '-'));
  p.git('worktree', 'add', '-q', '--no-track', '-b', branch, tree, `origin/${base}`);
  const git = (...args) => run('git', args, { cwd: tree });
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(tree, file)), { recursive: true });
    writeFileSync(join(tree, file), content);
  }
  git('add', '-A');
  git('commit', '-q', '-m', message ?? `The work on ${branch}.\n\nReports: #${issues[0]}`);
  claimPiece(p, branch, { issues, base, tree });
  return { tree, git };
}

/** Put a piece on the board, building, as start-work does. */
export function claimPiece(p, branch, { issues = [12], base = 'develop', tree }) {
  claim(p.data, 'o/n', { branch, sessionId: 's1', title: `#${issues[0]} ${branch}`, issues, paths: [], clone: cloneOf(tree ?? p.dir), base });
}

/** Git to the real runner; gh to a fake table that answers '' to every gh call but an issue's reading, open and finished. Calls to gh in `.calls`. */
export function ghFake(table = { gh: '' }) {
  const gh = fakeExec({ 'gh issue view': JSON.stringify({ title: 'An issue', state: 'OPEN', labels: [{ name: 'finished' }] }), ...table });
  const exec = (cmd, args, opts) => (cmd === 'gh' ? gh(cmd, args, opts) : run(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}
