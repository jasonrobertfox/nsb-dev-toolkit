import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finish } from '../plugins/devkit/scripts/finish.mjs';
import { readWork, setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { moveOver, piece, project } from './helpers.mjs';

// finish.mjs: a work session merges its own pull request, on Jason's "merge it", through GitHub.

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'finish.mjs');

/** A piece pushed and handed over, as hand-over.mjs leaves it. */
function handed(p, branch, opts) {
  const w = piece(p, branch, opts);
  w.git('push', '-q', '-u', 'origin', branch);
  setState(p.data, 'o/n', branch, 'handed-over');
  return w;
}

const originHas = (p, ref) => {
  try {
    return run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: p.bare });
  } catch {
    return null;
  }
};
const onDevelop = (p, file) => {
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
function github(p, branch, { pr = {}, fail = [] } = {}) {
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

test('merges the branch\'s open pull request through GitHub, then labels its issues finished, drops it from the board and deletes its branch on GitHub', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const developBefore = originHas(p, 'refs/heads/develop');
  const head = w.git('rev-parse', 'HEAD');
  const exec = github(p, 'feat/12-bills');
  const done = finish(w.tree, p.data, { exec });
  assert.ok(exec.calls.includes(`gh pr view feat/12-bills --repo o/n --json number,state,isDraft,baseRefName,headRefName,headRefOid,title,url`), exec.calls.join('\n'));
  assert.ok(exec.calls.includes(`gh pr merge 7 --repo o/n --merge --match-head-commit ${head} --subject The bills list --body Reports: #12`), exec.calls.join('\n'));
  assert.deepEqual(done.pullRequest, { number: 7, title: 'The bills list', url: 'https://github.com/o/n/pull/7' });
  assert.deepEqual(done.finished, [12]);
  assert.deepEqual(done.problems, []);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
  assert.equal(run('git', ['rev-parse', 'refs/heads/develop^1'], { cwd: p.bare }), developBefore, 'GitHub made the merge: nothing pushed develop here');
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 12 --repo o/n --add-label finished')), exec.calls.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), [], 'off the board');
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch on GitHub is gone');
  assert.equal(existsSync(w.tree), true, 'the worktree is left for the app\'s archive and /devkit:cleanup');
  assert.equal(p.git('rev-parse', '--verify', '--quiet', 'refs/heads/feat/12-bills'), head, 'and the local branch');
});

test('a pull request named by its number is the one merged, and the body reports every issue the branch answers', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12, 13], message: 'Bills and dates.\n\nReports: #12, #13' });
  const exec = github(p, 'feat/12-bills', { pr: { number: 9 } });
  const done = finish(w.tree, p.data, { pr: 9, exec });
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr view 9 --repo o/n --json')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr merge 9 --repo o/n --merge') && c.endsWith('--body Reports: #12, #13')), exec.calls.join('\n'));
  assert.deepEqual(done.finished, [12, 13]);
});

for (const [name, pr, why] of [
  ['there is none', null, /no open pull request for feat\/12-bills.*hand-over\.mjs/s],
  ['it is merged already', { state: 'MERGED' }, /pull request #7 is merged, not open/],
  ['it is closed', { state: 'CLOSED' }, /pull request #7 is closed, not open/],
  ['it is a draft', { isDraft: true }, /pull request #7 is a draft.*gh pr ready 7/s],
  ['its base is not develop', { baseRefName: 'main' }, /pull request #7 goes into main, not develop/],
]) {
  test(`refuses before anything moves when ${name}`, () => {
    const p = project();
    const w = handed(p, 'feat/12-bills', { issues: [12] });
    const before = originHas(p, 'refs/heads/develop');
    const exec = github(p, 'feat/12-bills', { pr });
    assert.throws(() => finish(w.tree, p.data, { exec }), why);
    assert.equal(exec.calls.some((c) => c.startsWith('gh pr merge')), false);
    assert.equal(originHas(p, 'refs/heads/develop'), before);
    assert.equal(readWork(p.data, 'o/n')[0].state, 'handed-over');
  });
}

test('refuses a branch that is not what the pull request holds: a commit not pushed, a head GitHub has not seen, or uncommitted work', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const exec = github(p, 'feat/12-bills');

  writeFileSync(join(w.tree, 'loose.txt'), 'not committed\n');
  assert.throws(() => finish(w.tree, p.data, { exec }), /uncommitted changes/);
  w.git('add', '-A');
  w.git('commit', '-q', '-m', 'More.\n\nReports: #12');
  assert.throws(() => finish(w.tree, p.data, { exec }), /this checkout's HEAD is not the pull request's head.*push it, or hand it over again/s);

  const stale = github(p, 'feat/12-bills', { pr: { headRefOid: 'a'.repeat(40) } });
  w.git('push', '-q', 'origin', 'feat/12-bills');
  assert.throws(() => finish(w.tree, p.data, { exec: stale }), /origin\/feat\/12-bills is not the pull request's head/);
  assert.equal([...exec.calls, ...stale.calls].some((c) => c.startsWith('gh pr merge')), false);
});

test('the own-issue check runs on what the pull request brings: a commit reporting another issue is refused, naming it', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  writeFileSync(join(w.tree, 'menu.txt'), 'menu\n');
  w.git('add', '-A');
  w.git('commit', '-q', '-m', 'The menu fix.\n\nReports: #30');
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  const exec = github(p, 'feat/12-bills');
  assert.throws(() => finish(w.tree, p.data, { exec }),
    (err) => /^nothing was merged/.test(err.message) && err.message.includes('"The menu fix."')
      && /reports #30, which this branch does not answer \(it answers #12\): move that work to its own branch/.test(err.message));
  assert.equal(exec.calls.some((c) => c.startsWith('gh pr merge')), false);
});

test('a merge commit bringing develop into the branch is skipped by the check, and the branch merges', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const other = piece(p, 'feat/13-due', { issues: [13] });
  other.git('push', '-q', 'origin', 'HEAD:develop');
  w.git('fetch', '-q', 'origin');
  w.git('merge', '-q', '--no-edit', 'origin/develop');
  w.git('push', '-q', 'origin', 'feat/12-bills');
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.finished, [12]);
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
});

test('refuses a patch, pointing to ship.mjs, and a project with no develop', () => {
  const p = project();
  const w = handed(p, 'fix/14-total', { base: 'main', issues: [14] });
  assert.throws(() => finish(w.tree, p.data, { exec: github(p, 'fix/14-total') }), /patch.*ship\.mjs --branch fix\/14-total/s);

  const q = project({ develop: false, level: 'basics' });
  const v = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  assert.throws(() => finish(v.tree, q.data, { exec: github(q, 'feat/12-bills') }), /no develop branch.*ship\.mjs --branch/s);
});

test('after the merge each failure is a problem line, never an error: the label and the branch on GitHub', () => {
  const p = project();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const exec = github(p, 'feat/12-bills', { fail: ['gh issue edit'] });
  const realPush = exec;
  const done = finish(w.tree, p.data, {
    exec: (cmd, args, opts) => {
      if (cmd === 'git' && args[0] === 'push' && args.includes('--delete')) throw new Error('remote refused');
      return realPush(cmd, args, opts);
    },
  });
  assert.ok(onDevelop(p, 'feat-12-bills.txt'));
  assert.ok(done.problems.some((x) => /could not label #12 finished/.test(x)), done.problems.join('\n'));
  assert.ok(done.problems.some((x) => /could not delete feat\/12-bills on GitHub: remote refused/.test(x)), done.problems.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('in a moved project any work session merges its own pull request: no release role, no --as', () => {
  const p = project();
  moveOver(p);
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.finished, [12]);
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch deleted through the push guard\'s hook');
});

test('the command line takes the number, accepts --as and ignores it, and refuses a branch name', () => {
  const q = project({ develop: false, level: 'basics' });
  const w = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', w.tree, '--data', q.data], { encoding: 'utf8' });
  const asGiven = cli('7', '--as', 'someone');
  assert.equal(asGiven.status, 1);
  assert.match(asGiven.stderr, /no develop branch/, 'refused for the project, not for --as');
  const named = cli('feat/12-bills');
  assert.equal(named.status, 1);
  assert.match(named.stderr, /the pull request's number/);
});

// The live folder, after the merge

const LIVE = '.claude/worktrees/develop';

/** A project whose live folder, named by a relative path, is a checkout of develop (or of `liveBranch`). */
function liveProject({ liveFolder = { path: LIVE }, liveBranch = 'develop' } = {}) {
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
const head = (dir) => run('git', ['rev-parse', 'HEAD'], { cwd: dir });

test('the live folder is fast-forwarded to develop after the merge', () => {
  const p = liveProject();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.live, { folder: p.live, moved: true, why: null });
  assert.equal(head(p.live), originHas(p, 'refs/heads/develop'));
  assert.ok(existsSync(join(p.live, 'feat-12-bills.txt')));
});

test('the settings are read again from origin\'s develop after the merge, so a live folder set in this very merge is followed', () => {
  const p = liveProject({ liveFolder: null });
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(readFileSync(join(p.dir, file), 'utf8'));
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { [file]: `${JSON.stringify({ ...settings, liveFolder: { path: LIVE } }, null, 2)}\n` } });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.live, { folder: p.live, moved: true, why: null });
  assert.equal(head(p.live), originHas(p, 'refs/heads/develop'));
});

for (const [name, spoil, why] of [
  ['uncommitted changes', (p) => writeFileSync(join(p.live, 'finished.txt'), 'changed by hand\n'), /uncommitted changes/],
  ['a commit of its own', (p) => {
    writeFileSync(join(p.live, 'local.txt'), 'local\n');
    run('git', ['add', 'local.txt'], { cwd: p.live });
    run('git', ['commit', '-q', '-m', 'Local'], { cwd: p.live });
  }, /cannot fast-forward/],
  ['no branch', (p) => run('git', ['checkout', '-q', '--detach'], { cwd: p.live }), /on no branch/],
]) {
  test(`a live folder with ${name} is left as it is, saying why, and the rest still happens`, () => {
    const p = liveProject();
    spoil(p);
    const before = head(p.live);
    const w = handed(p, 'feat/12-bills', { issues: [12] });
    const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
    assert.ok(onDevelop(p, 'feat-12-bills.txt'));
    assert.equal(done.live.moved, false);
    assert.match(done.live.why, why);
    assert.equal(head(p.live), before);
    assert.deepEqual(readWork(p.data, 'o/n'), [], 'dropped from the board');
  });
}

test('a live folder on another branch, missing, or of another project is left, saying why; none named, no live result', () => {
  const other = liveProject({ liveBranch: 'other' });
  let w = handed(other, 'feat/12-bills', { issues: [12] });
  assert.match(finish(w.tree, other.data, { exec: github(other, 'feat/12-bills') }).live.why, /on other, not develop/);

  const missing = liveProject({ liveFolder: { path: 'no/such/folder' }, liveBranch: null });
  w = handed(missing, 'feat/12-bills', { issues: [12] });
  assert.deepEqual(finish(w.tree, missing.data, { exec: github(missing, 'feat/12-bills') }).live,
    { folder: join(missing.root, 'no', 'such', 'folder'), moved: false, why: 'it is not there' });

  const stranger = project({ develop: false });
  const elsewhere = liveProject({ liveFolder: { path: stranger.dir }, liveBranch: null });
  w = handed(elsewhere, 'feat/12-bills', { issues: [12] });
  assert.match(finish(w.tree, elsewhere.data, { exec: github(elsewhere, 'feat/12-bills') }).live.why, /not a checkout of this project/);

  const none = liveProject({ liveFolder: null, liveBranch: null });
  w = handed(none, 'feat/12-bills', { issues: [12] });
  assert.equal(finish(w.tree, none.data, { exec: github(none, 'feat/12-bills') }).live, null);
});
