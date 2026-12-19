import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterMerge, finish } from '../plugins/devkit/scripts/finish.mjs';
import { readWork, setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { piece, project } from './helpers.mjs';

// finish.mjs: a work session merges its own pull request, on Jason's "merge it", through GitHub.

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'finish.mjs');

/** A piece pushed and handed over, as hand-over.mjs leaves it. */
function handed(p, branch, opts) {
  const w = piece(p, branch, opts);
  run('git', ['push', '-q', '-u', 'origin', branch], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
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
  ['it is merged already', { state: 'MERGED' }, /pull request #7 is merged already: its after-steps run with finish\.mjs --after-merge/],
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
  assert.throws(() => finish(w.tree, p.data, { exec: github(p, 'fix/14-total') }), /patch: its pull request goes into main, and it ships with ship\.mjs --branch fix\/14-total on Jason's yes/);

  const q = project({ develop: false });
  const v = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  assert.throws(() => finish(v.tree, q.data, { exec: github(q, 'feat/12-bills') }), /no develop branch: run refresh\.mjs --pr, which makes it/);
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

test('with the push guard\'s git hook in the clone, a work session merges its own pull request and deletes its branch', () => {
  const p = project();
  install(p.dir);
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills') });
  assert.deepEqual(done.finished, [12]);
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch deleted through the push guard\'s hook');
});

test('the command line takes the number, knows no --as, and refuses a branch name', () => {
  const q = project({ develop: false });
  const w = handed(q, 'feat/12-bills', { base: 'main', issues: [12] });
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', w.tree, '--data', q.data], { encoding: 'utf8' });
  const number = cli('7');
  assert.equal(number.status, 1);
  assert.match(number.stderr, /no develop branch/);
  const asGiven = cli('7', '--as', 'someone');
  assert.equal(asGiven.status, 1);
  assert.match(asGiven.stderr, /"--as" is not an option/);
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

// The dev preview, after the merge

const RESTART = 'npm run dev:restart';

/** A live project whose settings restart the preview for `when`; the runner records each command it is given. */
function previewProject(when = ['server/', 'package-lock.json'], { ok = true } = {}) {
  const p = liveProject();
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(readFileSync(join(p.dir, file), 'utf8'));
  const text = `${JSON.stringify({ ...settings, livePreview: { restart: RESTART, when } }, null, 2)}\n`;
  const tree = join(p.root, '.claude', 'worktrees', 'settings');
  p.git('worktree', 'add', '-q', '-b', 'chore/1-preview', tree, 'origin/develop');
  writeFileSync(join(tree, file), text);
  run('git', ['commit', '-q', '-am', 'The preview restarts.\n\nReports: #1'], { cwd: tree });
  run('git', ['push', '-q', 'origin', 'HEAD:develop'], { cwd: tree });
  p.git('worktree', 'remove', '--force', tree);
  p.git('fetch', '-q', 'origin');
  run('git', ['merge', '-q', '--ff-only', 'origin/develop'], { cwd: p.live });
  const ran = [];
  p.runShell = (command, cwd) => {
    ran.push({ command, cwd });
    return ok ? { ok: true } : { ok: false, error: 'exit 1' };
  };
  p.ran = ran;
  return p;
}

test('a merge that changes a file under livePreview.when restarts the dev preview in the live folder, and says so', () => {
  const p = previewProject();
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'export {};\n' } });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills'), runShell: p.runShell });
  assert.equal(done.live.moved, true);
  assert.deepEqual(p.ran, [{ command: RESTART, cwd: p.live }]);
  assert.deepEqual(done.preview, { command: RESTART, restarted: true });
  assert.deepEqual(done.problems, []);
});

test('a merge that changes nothing under livePreview.when, or a project with no livePreview, restarts nothing', () => {
  const p = previewProject();
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'docs/notes.md': 'notes\n' } });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills'), runShell: p.runShell });
  assert.deepEqual(p.ran, []);
  assert.equal(done.preview, null);

  const plain = liveProject();
  const ran = [];
  const v = handed(plain, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n' } });
  assert.equal(finish(v.tree, plain.data, { exec: github(plain, 'feat/12-bills'), runShell: (c) => ran.push(c) }).preview, null);
  assert.deepEqual(ran, []);
});

test('a restart that fails is a problem line, never an error; a live folder left as it is is not restarted', () => {
  const p = previewProject(['package-lock.json'], { ok: false });
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'package-lock.json': '{}\n' } });
  const done = finish(w.tree, p.data, { exec: github(p, 'feat/12-bills'), runShell: p.runShell });
  assert.deepEqual(done.preview, { command: RESTART, restarted: false });
  assert.ok(done.problems.some((x) => x === `the dev preview did not restart with ${RESTART} (exit 1): restart it by hand in ${p.live}`), done.problems.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), []);

  const left = previewProject();
  writeFileSync(join(left.live, 'finished.txt'), 'changed by hand\n');
  const v = handed(left, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n' } });
  const kept = finish(v.tree, left.data, { exec: github(left, 'feat/12-bills'), runShell: left.runShell });
  assert.equal(kept.live.moved, false);
  assert.deepEqual(left.ran, []);
  assert.equal(kept.preview, null);
});

// After the app's Merge button: finish.mjs --after-merge

/**
 * Merge `branch` into origin's develop as GitHub's Merge button does, and
 * answer gh as GitHub would then: its pull request #7 merged, its files the
 * branch's. `open` lists branches whose pull request is still open.
 */
function mergedByApp(p, branches, { open = [], fail = [] } = {}) {
  const git = (...a) => run('git', a, { cwd: p.bare });
  const prs = branches.map((branch, i) => {
    const head = git('rev-parse', `refs/heads/${branch}`);
    const files = git('diff', '--name-only', `refs/heads/develop...${head}`).split(/\r?\n/).filter(Boolean);
    const merge = git('commit-tree', git('rev-parse', `${head}^{tree}`), '-p', 'refs/heads/develop', '-p', head, '-m', `Merge pull request #${7 + i}`);
    git('update-ref', 'refs/heads/develop', merge);
    return { number: 7 + i, title: `The work on ${branch}`, url: `https://github.com/o/n/pull/${7 + i}`, headRefName: branch, baseRefName: 'develop',
      body: `Reports: #${/\/(\d+)-/.exec(branch)[1]}\n`, files: files.map((path) => ({ path })) };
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

test('--after-merge runs the after-steps once for each piece the app merged: labels, board, live folder, branch on GitHub', () => {
  const p = liveProject();
  handed(p, 'feat/12-bills', { issues: [12] });
  handed(p, 'feat/13-due', { issues: [13] });
  const exec = mergedByApp(p, ['feat/12-bills'], { open: ['feat/13-due'] });
  const done = afterMerge(p.dir, p.data, { exec });
  assert.deepEqual(done.merged.map((m) => [m.branch, m.pullRequest.number, m.issues]), [['feat/12-bills', 7, [12]]]);
  assert.deepEqual(done.merged[0].live, { folder: p.live, moved: true, why: null });
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 12 --repo o/n --add-label finished')), exec.calls.join('\n'));
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue edit 13')), false, 'an open pull request is left');
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/13-due']);
  assert.equal(originHas(p, 'refs/heads/feat/12-bills'), null, 'its branch on GitHub is gone');
  assert.ok(existsSync(join(p.live, 'feat-12-bills.txt')));
  assert.equal(exec.calls.some((c) => c.startsWith('gh pr merge')), false, 'the app merged it: nothing merges here');

  const again = mergedByApp(p, [], { open: ['feat/13-due'] });
  assert.deepEqual(afterMerge(p.dir, p.data, { exec: again }).merged, [], 'a second run does nothing');
  assert.equal(again.calls.some((c) => c.startsWith('gh issue edit')), false);
});

test('--after-merge takes the branch GitHub deleted itself as gone, restarts the preview for what the merge changed, and skips a patch', () => {
  const p = previewProject();
  handed(p, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'export {};\n' } });
  handed(p, 'fix/14-total', { base: 'main', issues: [14] });
  const exec = mergedByApp(p, ['feat/12-bills']);
  run('git', ['update-ref', '-d', 'refs/heads/feat/12-bills'], { cwd: p.bare });
  const done = afterMerge(p.dir, p.data, { exec, runShell: p.runShell });
  assert.deepEqual(done.merged[0].preview, { command: RESTART, restarted: true });
  assert.deepEqual(done.merged[0].problems, []);
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['fix/14-total'], 'a patch ships with ship.mjs --branch, which sweeps it');
});

test('--after-merge that cannot read GitHub changes nothing and says so', () => {
  const p = project();
  handed(p, 'feat/12-bills', { issues: [12] });
  const exec = mergedByApp(p, ['feat/12-bills'], { fail: ['gh pr list'] });
  const done = afterMerge(p.dir, p.data, { exec });
  assert.deepEqual(done.merged, []);
  assert.match(done.problems.join('\n'), /could not read the merged pull requests of o\/n/);
  assert.equal(readWork(p.data, 'o/n').length, 1);
});

test('the command line: --after-merge from the main checkout says what it did, or that nothing was merged', () => {
  const p = project();
  const cli = spawnSync(process.execPath, [SCRIPT, '--after-merge', '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /No pull request merged since the last run\./);
  const both = spawnSync(process.execPath, [SCRIPT, '7', '--after-merge', '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
  assert.equal(both.status, 1);
  assert.match(both.stderr, /--after-merge takes no pull request/);
});
