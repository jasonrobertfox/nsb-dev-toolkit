import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planWork, startHere, startWork, underWayLines } from '../plugins/devkit/scripts/start-work.mjs';
import { claim, cloneOf, readWork, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { commitOn, fakeExec, project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/start-work.mjs', import.meta.url));

/** Git to the real runner; gh to a fake table, open pull requests none unless given. */
function execWith(table = {}) {
  const gh = fakeExec({ 'gh pr list': '[]', 'gh issue edit': '', ...table });
  const exec = (cmd, args, opts) => (cmd === 'gh' ? gh(cmd, args, opts) : run(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}

const ask = { type: 'feat', issue: 12, title: 'Bills list', issues: [12, 13], paths: ['src/bills'] };
const same = (a, b) => assert.equal(realpathSync.native(a).toLowerCase(), realpathSync.native(b).toLowerCase());

/** The app's own worktree: a branch `claude/<name>` cut from `from` (origin/develop by default), as the app makes it. */
function appWorktree(p, name = 'claude/brave-otter', from = 'origin/develop') {
  const tree = join(p.dir, '.claude', 'worktrees', name.replace(/\//g, '-'));
  p.git('worktree', 'add', '-q', '--no-track', '-b', name, tree, from);
  return tree;
}
const branchIn = (tree) => run('git', ['symbolic-ref', '--short', 'HEAD'], { cwd: tree });

// Starting in the app's own worktree

test('--here renames the app\'s branch in place, claims it for the session, labels the issues and gives the title', () => {
  const p = project();
  const tree = appWorktree(p);
  const exec = execWith();
  const done = startHere(tree, p.data, { ...ask, session: 's-abc', exec });
  assert.equal(done.branch, 'feat/12-bills-list');
  assert.equal(done.renamed, true);
  same(done.worktree, tree);
  assert.equal(branchIn(tree), 'feat/12-bills-list', 'the same worktree, its branch renamed');
  assert.equal(p.git('worktree', 'list').split('\n').length, 2, 'never a second worktree');
  assert.throws(() => p.git('rev-parse', '--verify', '--quiet', 'refs/heads/claude/brave-otter'), 'the app\'s name is gone');
  assert.equal(done.sessionTitle, 'P Builder #12 · Bills list');
  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.branch, 'feat/12-bills-list');
  assert.equal(entry.sessionId, 's-abc');
  assert.deepEqual(entry.issues, [12, 13]);
  assert.deepEqual(entry.paths, ['src/bills']);
  assert.equal(entry.base, 'develop');
  assert.equal(entry.clone, cloneOf(p.dir));
  for (const n of [12, 13]) assert.ok(exec.calls.some((c) => c.startsWith(`gh issue edit ${n} --repo o/n --add-label building`)), exec.calls.join('\n'));
  assert.deepEqual(done.problems, []);
});

test('--here run again on the piece\'s own branch only claims: a second run is harmless', () => {
  const p = project();
  const tree = appWorktree(p);
  startHere(tree, p.data, { ...ask, session: 's-abc', exec: execWith() });
  const again = startHere(tree, p.data, { ...ask, session: 's-abc', exec: execWith() });
  assert.equal(again.renamed, false);
  assert.equal(branchIn(tree), 'feat/12-bills-list');
  assert.equal(readWork(p.data, 'o/n').length, 1);
});

test('--here refuses, changing nothing: the main checkout, a branch that is no app branch, one with commits not on origin/develop, no session', () => {
  const p = project();
  assert.throws(() => startHere(p.dir, p.data, { ...ask, session: 's', exec: execWith() }), /not in the main checkout/);

  const plain = join(p.dir, '.claude', 'worktrees', 'plain');
  p.git('worktree', 'add', '-q', '--no-track', '-b', 'scratch', plain, 'origin/develop');
  assert.throws(() => startHere(plain, p.data, { ...ask, session: 's', exec: execWith() }), /not the app's own branch/);

  const fromMain = appWorktree(p, 'claude/old-main', 'origin/main');
  writeFileSync(join(fromMain, 'own.txt'), 'x\n');
  run('git', ['add', 'own.txt'], { cwd: fromMain });
  run('git', ['commit', '-q', '-m', 'Its own.'], { cwd: fromMain });
  const refused = (() => {
    try {
      startHere(fromMain, p.data, { ...ask, session: 's', exec: execWith() });
    } catch (err) {
      return err.message;
    }
    return '';
  })();
  assert.match(refused, /^claude\/old-main has commits that are not on origin\/develop: it is not cut from develop\. Start a new worktree on develop/);
  assert.doesNotMatch(refused, /merge --ff-only|rebase/, 'no way around it is offered');
  assert.equal(branchIn(fromMain), 'claude/old-main');

  const tree = appWorktree(p);
  assert.throws(() => startHere(tree, p.data, { ...ask, session: '', exec: execWith() }), /--here needs --session/);
  assert.equal(branchIn(tree), 'claude/brave-otter');
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('--here on a branch cut from origin/develop before it moved, with nothing of its own, catches it up by fast-forward', () => {
  const p = project();
  const tree = appWorktree(p);
  const before = run('git', ['rev-parse', 'HEAD'], { cwd: tree });
  commitOn(p.dir, 'develop', { 'later.txt': 'merged since\n' }, 'Merged since.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const done = startHere(tree, p.data, { ...ask, session: 's', exec: execWith() });
  assert.equal(done.caughtUp, true);
  assert.notEqual(run('git', ['rev-parse', 'HEAD'], { cwd: tree }), before);
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: tree }), p.git('rev-parse', 'origin/develop'));
  assert.equal(branchIn(tree), 'feat/12-bills-list');
  // One already current is left as it is.
  const current = startHere(appWorktree(p, 'claude/calm-heron'), p.data, { ...ask, issue: 14, title: 'Other', session: 't', exec: execWith() });
  assert.equal(current.caughtUp, false);
});

test('--here in a project with no develop is sent to refresh.mjs --pr', () => {
  const q = project({ develop: false });
  const tree = appWorktree(q, 'claude/x', 'origin/main');
  assert.throws(() => startHere(tree, q.data, { ...ask, session: 's', exec: execWith() }), /no develop branch: run refresh\.mjs --pr/);
});

// What else is under way

test('what else is under way: each piece on the board and each open pull request, with the ones touching the same paths', () => {
  const p = project();
  claim(p.data, 'o/n', { branch: 'feat/40-joinery', sessionId: 'x', title: '#40', issues: [40], paths: ['src/joinery'], clone: cloneOf(p.dir), base: 'develop' });
  claim(p.data, 'o/n', { branch: 'feat/41-menu', sessionId: 'y', title: '#41', issues: [41], paths: ['src/bills/menu'], clone: cloneOf(p.dir), base: 'develop' });
  const prs = JSON.stringify([
    { number: 51, title: 'The joinery list', headRefName: 'feat/50-joinery-list', files: [{ path: 'src/bills/list.ts' }] },
    { number: 52, title: 'Menu', headRefName: 'feat/41-menu', files: [{ path: 'src/bills/menu/a.ts' }] },
    { number: 53, title: 'Docs', headRefName: 'chore/53-docs', files: [{ path: 'docs/a.md' }] },
  ]);
  const exec = execWith({ 'gh pr list --repo o/n --base develop --state open --json number,title,headRefName,files': prs });
  const done = startHere(appWorktree(p), p.data, { ...ask, session: 's', exec });
  assert.deepEqual(underWayLines(done.underWay, done.overCount), [
    'feat/40-joinery (building)',
    '#52 Menu (feat/41-menu) touches src/bills: wait behind it, or say go',
    '#51 The joinery list (feat/50-joinery-list) touches src/bills: wait behind it, or say go',
    '#53 Docs (chore/53-docs)',
  ]);
  assert.equal(done.overCount, null);
});

test('past the builders count it says so in one line, and never refuses', () => {
  const p = project({ extra: { builders: 1 } });
  claim(p.data, 'o/n', { branch: 'feat/40-joinery', sessionId: 'x', title: '#40', issues: [40], paths: [], clone: cloneOf(p.dir), base: 'develop' });
  const done = startHere(appWorktree(p), p.data, { ...ask, session: 's', exec: execWith() });
  assert.equal(done.overCount, '2 pieces are open with this one, past the 1 the settings name: it goes ahead.');
  assert.equal(readWork(p.data, 'o/n').length, 2);
});

test('a pull request list that cannot be read is a problem line, and the piece still starts', () => {
  const p = project();
  const exec = execWith({ 'gh pr list': new Error('gh: not signed in') });
  const done = startHere(appWorktree(p), p.data, { ...ask, session: 's', exec });
  assert.match(done.problems[0], /could not list the open pull requests into develop/);
  assert.equal(readWork(p.data, 'o/n').length, 1);
});

// A new worktree: a patch, or an agent with no app worktree

test('planWork names the branch, the worktree and the title, and makes nothing', () => {
  const p = project();
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.equal(plan.branch, 'feat/12-bills-list');
  assert.ok(plan.worktree.endsWith(join('.claude', 'worktrees', 'feat-12-bills-list')), plan.worktree);
  assert.equal(plan.base, 'develop');
  assert.equal(plan.sessionTitle, 'P Builder #12 · Bills list');
  assert.equal(existsSync(plan.worktree), false);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('startWork makes the worktree off origin/develop, the board entry for the session and the labels', () => {
  const p = project();
  const exec = execWith();
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, session: 'codex-1', exec });
  assert.ok(existsSync(done.worktree));
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), p.git('rev-parse', 'origin/develop'));
  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.sessionId, 'codex-1');
  assert.equal(entry.base, 'develop');
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 12 --repo o/n --add-label building')));
  assert.equal(p.git('status', '--porcelain'), '', 'the worktrees folder is kept out of the main checkout\'s status');
});

test('a patch starts from origin/main, and is a fix', () => {
  const p = project();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, type: 'fix', patch: true, exec });
  assert.equal(plan.base, 'main');
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), p.git('rev-parse', 'origin/main'));
  assert.throws(() => planWork(p.dir, p.data, { ...ask, patch: true, exec }), /a patch is a fix/);
});

test('a piece is cut from develop or, for a patch, main, and never from another piece (#46)', () => {
  const p = project();
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.equal(plan.base, 'develop');
  assert.ok(!('from' in plan), 'the plan names no piece it builds on');
});

test('refuses a bad type, a bad issue, a path with a control character, and a branch or worktree that exists', () => {
  const p = project();
  const exec = execWith();
  assert.throws(() => planWork(p.dir, p.data, { ...ask, type: 'feature', exec }), /feat, fix or chore/);
  assert.throws(() => planWork(p.dir, p.data, { ...ask, issue: 0, exec }), /positive whole number/);
  assert.throws(() => planWork(p.dir, p.data, { ...ask, paths: ['src\nx'], exec }), /control characters/);
  p.git('branch', 'feat/12-bills-list');
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec }), /a branch named feat\/12-bills-list already exists: no worktree has it checked out, and it is not on the board/);
});

test('planWork refuses when the board cannot be read, never passing it as clear', () => {
  const p = project();
  mkdirSync(workFile(p.data, 'o/n'), { recursive: true });
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec: execWith() }), /could not read the board/);
});

test('a worktree step that made the branch and then failed names what exists and how to remove it', () => {
  const p = project();
  const plain = execWith();
  const exec = (cmd, args, opts) => {
    const out = plain(cmd, args, opts);
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') throw new Error('git worktree add failed: checkout interrupted');
    return out;
  };
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), (err) => {
    assert.match(err.message, /got as far as making the branch feat\/12-bills-list and the worktree /);
    assert.ok(err.message.includes(`git worktree remove --force "${plan.worktree}"`), err.message);
    return true;
  });
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('a failing label call still returns, with the failure named', () => {
  const p = project();
  const exec = execWith({ 'gh issue edit 12': new Error('gh: not signed in') });
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.ok(existsSync(done.worktree));
  assert.ok(done.problems.some((x) => /#12.*not signed in/.test(x)), done.problems.join('\n'));
});

test('an unfinished branch touching the same folder, not on the board, is named', () => {
  const p = project();
  p.git('branch', 'feat/30-old', 'origin/develop');
  commitOn(p.dir, 'feat/30-old', { 'src/bills/old.ts': 'x\n' }, 'Old work.\n\nReports: #30');
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.ok(underWayLines(plan.underWay, plan.overCount).includes('feat/30-old (not on the board) touches src/bills: wait behind it, or say go'),
    underWayLines(plan.underWay, plan.overCount).join('\n'));
});

// The command line

test('the command line starts a piece here, printing the branch, the title and what is under way', () => {
  const p = project();
  claim(p.data, 'o/n', { branch: 'feat/40-joinery', sessionId: 'x', title: '#40', issues: [40], paths: ['src/bills'], clone: cloneOf(p.dir), base: 'develop' });
  const tree = appWorktree(p);
  // gh is not signed in here: the pull request list is a problem line on stderr, and the rest goes on.
  const out = spawnSync(process.execPath, [SCRIPT, '--here', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills',
    '--session', 's-1', '--cwd', tree, '--data', p.data], { encoding: 'utf8', env: { ...process.env, GH_TOKEN: '', GH_CONFIG_DIR: p.data } });
  assert.match(out.stdout, /^feat\/12-bills-list in /m);
  assert.match(out.stdout, /^Title: P Builder #12 · Bills list$/m);
  assert.match(out.stdout, /^ {2}feat\/40-joinery \(building\) touches src\/bills: wait behind it, or say go$/m);
  assert.equal(branchIn(tree), 'feat/12-bills-list');
});

test('the command line refuses the options that went, and --here with the new-worktree options', () => {
  const p = project();
  for (const [args, message] of [
    [['--design', 'x.md'], /"--design" is not an option/], [['--intent', 'x.md'], /"--intent" is not an option/],
    [['--looks', 'on-develop'], /"--looks" is not an option/], [['--architect', 'a'], /"--architect" is not an option/],
    [['--over-cap'], /"--over-cap" is not an option/], [['--force'], /"--force" is not an option/], [['--mockup', 'a.html'], /"--mockup" is not an option/],
    [['--here', '--patch', '--session', 's'], /--patch does not go with --here/],
    [['--from', 'feat/9-x'], /"--from" is not an option/],
  ]) {
    const out = spawnSync(process.execPath, [SCRIPT, '--issue', '12', '--title', 'Bills', ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
    assert.equal(out.status, 1, args.join(' '));
    assert.match(out.stderr, message, args.join(' '));
  }
});

test('--dry-run with --json prints the plan and makes nothing', () => {
  const p = project();
  writeFileSync(join(p.data, 'x'), '');
  const out = spawnSync(process.execPath, [SCRIPT, '--issue', '12', '--title', 'Bills list', '--dry-run', '--json', '--cwd', p.dir, '--data', p.data],
    { encoding: 'utf8', env: { ...process.env, GH_TOKEN: '', GH_CONFIG_DIR: p.data } });
  assert.equal(out.status, 0, out.stderr);
  const plan = JSON.parse(out.stdout);
  assert.equal(plan.branch, 'feat/12-bills-list');
  assert.equal(existsSync(plan.worktree), false);
});
