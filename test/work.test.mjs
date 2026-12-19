import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { board, claim, cloneOf, drop, endJob, lockFs, readWork, runningJobs, setState, startJob, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'work.mjs');

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = 'devkit data ') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

/** A repo with a settings file for `o/n`, committed on main. */
function project() {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  return { ...repo, data: tempDir(), clone: cloneOf(repo.dir) };
}

/** Commit `files` on a new branch cut from main, then go back to main. */
function branchWith(repo, name, files) {
  repo.git('checkout', '-q', '-b', name, 'main');
  for (const [file, content] of Object.entries(files)) write(repo.dir, file, content);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', `Work on ${name}`);
  repo.git('checkout', '-q', 'main');
}

const entry = (branch, more = {}) => ({ branch, sessionId: 's1', title: `#1 ${branch}`, issues: [1], paths: [], ...more });
/** An entry of the project's own clone. */
const ours = (p, branch, more = {}) => entry(branch, { clone: p.clone, ...more });
const row = (rows, branch) => rows.find((r) => r.branch === branch);

// The file

test('claim then readWork returns the entry, building, with a since', () => {
  const data = tempDir();
  const made = claim(data, 'o/n', entry('feat/12-bills', { issues: [12, 13], paths: ['src/bills'] }));
  assert.equal(made.state, 'building');
  assert.ok(made.since);
  assert.deepEqual(readWork(data, 'o/n'), [made]);
  assert.equal(made.issues.join(), '12,13');
  assert.equal(made.paths.join(), 'src/bills');
});

test('a second claim for the same branch replaces it and keeps since, issues and paths not passed', async () => {
  const data = tempDir();
  const first = claim(data, 'o/n', { branch: 'feat/12-bills', sessionId: null, title: '#12 Bills', issues: [12], paths: ['src/bills'] });
  await new Promise((r) => setTimeout(r, 5));
  const second = claim(data, 'o/n', { branch: 'feat/12-bills', sessionId: 'abc', title: '#12 Bills' });
  assert.equal(second.since, first.since);
  assert.equal(second.sessionId, 'abc');
  assert.deepEqual(second.issues, [12]);
  assert.deepEqual(second.paths, ['src/bills']);
  assert.deepEqual(readWork(data, 'o/n'), [second]);
});

test('claim accepts more issues until the named branch has a commit beyond origin/develop', () => {
  const p = project();
  const branch = 'feat/1-a';
  developAhead(p, {});
  p.git('checkout', '-q', '-b', branch, 'origin/develop');
  claim(p.data, 'o/n', ours(p, branch));
  const before = claim(p.data, 'o/n', ours(p, branch, { issues: [1, 2] }));
  assert.deepEqual(before.issues, [1, 2]);

  p.git('commit', '-q', '--allow-empty', '-m', 'First work');
  p.git('checkout', '-q', 'main');
  const r = cli(p.dir, p.data, 'claim', branch, '--session', 'other', '--issues', '1,2,3');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /file it as its own issue/);
  assert.deepEqual(readWork(p.data, 'o/n'), [before]);

  assert.deepEqual(claim(p.data, 'o/n', { branch, issues: [2, 1] }).issues, [2, 1]);
  assert.deepEqual(claim(p.data, 'o/n', { branch, issues: [1] }).issues, [1]);
});

test('claim uses the saved clone and refuses a new issue even when it replaces another', () => {
  const p = project();
  const branch = 'feat/1-a';
  developAhead(p, {});
  p.git('update-ref', `refs/remotes/origin/${branch}`, 'main');
  claim(p.data, 'o/n', ours(p, branch));
  const before = claim(p.data, 'o/n', { branch, issues: [1, 2] }); // behind develop, no work of its own
  p.git('commit', '-q', '--allow-empty', '-m', 'Work off the earlier base');
  p.git('update-ref', `refs/remotes/origin/${branch}`, 'HEAD');
  assert.throws(() => claim(p.data, 'o/n', { branch, issues: [1, 3] }), /file it as its own issue/);
  assert.deepEqual(readWork(p.data, 'o/n'), [before]);
});

test('setState marks an entry handed over, and a branch with no entry throws plainly', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  assert.equal(setState(data, 'o/n', 'feat/12-bills', 'handed-over').state, 'handed-over');
  assert.equal(readWork(data, 'o/n')[0].state, 'handed-over');
  assert.throws(() => setState(data, 'o/n', 'feat/99-none', 'handed-over'), /no work on the board for feat\/99-none/);
  assert.throws(() => setState(data, 'o/n', 'feat/12-bills', 'done'), /building or handed-over/);
});

test('drop removes the entry', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  claim(data, 'o/n', entry('fix/14-login'));
  drop(data, 'o/n', 'feat/12-bills');
  assert.deepEqual(readWork(data, 'o/n').map((e) => e.branch), ['fix/14-login']);
});

// Jobs: work a session hands to another agent, such as Codex

test('a board file from before jobs reads with jobs [], and bad jobs in a file are dropped, not thrown', () => {
  const data = tempDir();
  mkdirSync(dirname(workFile(data, 'o/n')), { recursive: true });
  const good = { ref: 'r1', agent: 'codex', task: 'task 1', log: null, since: '2026-12-17T10:00:00.000Z', ended: null, result: null };
  writeFileSync(workFile(data, 'o/n'), JSON.stringify([
    entry('feat/1-old'),
    entry('feat/2-odd', { jobs: 'not a list' }),
    entry('feat/3-mixed', { jobs: [good, { agent: 'codex' }, { task: 'no agent' }, { agent: 'co dex', task: 't' }, 7] }),
  ]));
  const read = readWork(data, 'o/n');
  assert.deepEqual(read.map((e) => e.jobs), [[], [], [good]]);
});

test('startJob adds a running job, and runningJobs finds it', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  const job = startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'task 3 of the plan', log: 'C:/logs/run 3.log', ref: 'thread-9' });
  assert.equal(job.agent, 'codex');
  assert.equal(job.task, 'task 3 of the plan');
  assert.equal(job.log, 'C:/logs/run 3.log');
  assert.equal(job.ref, 'thread-9');
  assert.equal(job.ended, null);
  assert.equal(job.result, null);
  assert.ok(!Number.isNaN(Date.parse(job.since)));
  const [stored] = readWork(data, 'o/n');
  assert.deepEqual(stored.jobs, [job]);
  assert.deepEqual(runningJobs(stored), [job]);
  assert.deepEqual(runningJobs({ branch: 'x' }), [], 'an entry with no jobs has none running');
});

test('startJob refuses a branch not on the board, a ref already running, and bad text', () => {
  const data = tempDir();
  assert.throws(() => startJob(data, 'o/n', 'feat/9-none', { agent: 'codex', task: 't' }), /no work on the board for feat\/9-none/);
  claim(data, 'o/n', entry('feat/12-bills'));
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 't', ref: 'r1' });
  assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 't2', ref: 'r1' }), /r1 is already running/);
  assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: '' }), /task/);
  assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'a\nb' }), /line breaks or control characters/);
  assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 't', log: 'x\u0007' }), /line breaks or control characters/);
  assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 't', ref: 'r\r2' }), /line breaks or control characters/);
  for (const agent of ['', 'co dex', 'codex!', '-codex', undefined]) {
    assert.throws(() => startJob(data, 'o/n', 'feat/12-bills', { agent, task: 't' }), /agent/);
  }
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'Codex-2', task: 't3' });
  assert.equal(readWork(data, 'o/n')[0].jobs.length, 2, 'refused jobs write nothing');
});

test('endJob ends the job named by its ref, or the one running, with a result', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'one', ref: 'r1' });
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'two', ref: 'r2' });
  assert.throws(() => endJob(data, 'o/n', 'feat/12-bills', {}), /2 jobs are running.*r1.*r2.*--ref/);
  assert.throws(() => endJob(data, 'o/n', 'feat/12-bills', { ref: 'r9' }), /no job r9 running/);
  assert.throws(() => endJob(data, 'o/n', 'feat/12-bills', { ref: 'r1', result: 'maybe' }), /ok or failed/);
  const first = endJob(data, 'o/n', 'feat/12-bills', { ref: 'r1', result: 'failed' });
  assert.equal(first.task, 'one');
  assert.equal(first.result, 'failed');
  assert.ok(!Number.isNaN(Date.parse(first.ended)));
  const second = endJob(data, 'o/n', 'feat/12-bills', {});
  assert.equal(second.task, 'two');
  assert.equal(second.result, 'ok');
  assert.throws(() => endJob(data, 'o/n', 'feat/12-bills', {}), /no job running/);
  assert.throws(() => endJob(data, 'o/n', 'feat/9-none', {}), /no work on the board for feat\/9-none/);
  const [stored] = readWork(data, 'o/n');
  assert.deepEqual(stored.jobs.map((j) => [j.task, j.result]), [['one', 'failed'], ['two', 'ok']]);
  assert.deepEqual(runningJobs(stored), []);
});

test('a job with no ref is ended with no --ref, and two with no ref ask for one', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'one' });
  startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'two' });
  assert.throws(() => endJob(data, 'o/n', 'feat/12-bills', {}), /2 jobs are running \(one, two\)/);
});

test('claim and setState keep an entry\'s jobs', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills', { sessionId: null }));
  const job = startJob(data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'one' });
  claim(data, 'o/n', { branch: 'feat/12-bills', sessionId: 'abc' });
  assert.deepEqual(readWork(data, 'o/n')[0].jobs, [job]);
  setState(data, 'o/n', 'feat/12-bills', 'handed-over');
  assert.deepEqual(readWork(data, 'o/n')[0].jobs, [job]);
});

test('an entry has no looks: an old entry\'s is dropped when it is read', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills', { looks: 'before-merge' }));
  assert.equal('looks' in readWork(data, 'o/n')[0], false);
});

test('a corrupt file reads as empty and the next claim rewrites it', () => {
  const data = tempDir();
  mkdirSync(dirname(workFile(data, 'o/n')), { recursive: true });
  writeFileSync(workFile(data, 'o/n'), '{ not json');
  assert.deepEqual(readWork(data, 'o/n'), []);
  claim(data, 'o/n', entry('feat/12-bills'));
  assert.equal(JSON.parse(readFileSync(workFile(data, 'o/n'), 'utf8')).length, 1);
});

test('two projects do not share a file', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/12-bills'));
  assert.deepEqual(readWork(data, 'o/other'), []);
  assert.notEqual(workFile(data, 'o/n'), workFile(data, 'o/other'));
  assert.match(workFile(data, 'o/n'), /work[\\/]o__n\.json$/);
});

test('a board file that cannot be read throws, and a claim does not overwrite it', () => {
  const data = tempDir();
  mkdirSync(workFile(data, 'o/n'), { recursive: true }); // a folder where the file should be
  assert.throws(() => readWork(data, 'o/n'), (err) => err.code !== undefined);
  assert.throws(() => claim(data, 'o/n', entry('feat/12-bills')));
});

test('a branch or path with a line break or control character is refused', () => {
  const data = tempDir();
  assert.throws(() => claim(data, 'o/n', entry('feat/1-a\nb')), /line breaks or control characters/);
  for (const bad of ['src/bad\u0007', 'src/also\rbad', 'src/new\nline', '']) {
    assert.throws(() => claim(data, 'o/n', entry('feat/1-a', { paths: ['src/ok', bad] })), /line breaks or control characters/);
  }
  assert.deepEqual(readWork(data, 'o/n'), [], 'a refused claim writes nothing');
  // A stored file is read leniently: a bad branch or path in it is dropped.
  mkdirSync(dirname(workFile(data, 'o/n')), { recursive: true });
  writeFileSync(workFile(data, 'o/n'), JSON.stringify([entry('feat/2-b\u001b[31m'), entry('feat/3-c', { paths: ['ok', 'b\u0000d'] })]));
  assert.deepEqual(readWork(data, 'o/n').map((e) => [e.branch, e.paths]), [['feat/3-c', ['ok']]]);
});

test('every change is made under a lock, released after; a fresh lock makes it wait, a stale one is taken over', () => {
  const data = tempDir();
  const lock = `${workFile(data, 'o/n')}.lock`;
  claim(data, 'o/n', entry('feat/1-a'));
  assert.equal(existsSync(lock), false, 'the lock is released');

  writeFileSync(lock, '');
  const started = Date.now();
  assert.throws(() => claim(data, 'o/n', entry('feat/2-b')), /board is busy/);
  assert.ok(Date.now() - started >= 1500, 'it waited before giving up');
  assert.deepEqual(readWork(data, 'o/n').map((e) => e.branch), ['feat/1-a']);

  const old = new Date(Date.now() - 60_000);
  utimesSync(lock, old, old);
  claim(data, 'o/n', entry('feat/2-b'));
  assert.deepEqual(readWork(data, 'o/n').map((e) => e.branch), ['feat/1-a', 'feat/2-b']);
  assert.equal(existsSync(lock), false);
});

test('a change that fails leaves no temp file and no lock', () => {
  const data = tempDir();
  claim(data, 'o/n', entry('feat/1-a'));
  assert.throws(() => setState(data, 'o/n', 'feat/9-none', 'handed-over'));
  const left = readdirSync(dirname(workFile(data, 'o/n')));
  assert.deepEqual(left, ['o__n.json']);
});

/** Swap some of the lock's file calls for the length of `fn`. */
function withLockFs(swaps, fn) {
  const saved = { ...lockFs };
  Object.assign(lockFs, swaps);
  try {
    return fn();
  } finally {
    Object.assign(lockFs, saved);
  }
}

/** `fn` throws "the board is busy", after waiting, and well within the time a spin would take. */
function busyInTime(fn) {
  const started = Date.now();
  assert.throws(fn, /board is busy/);
  const took = Date.now() - started;
  assert.ok(took >= 1500 && took < 10_000, `gave up after ${took} ms`);
}

const failing = (code) => () => {
  throw Object.assign(new Error(`${code}: injected`), { code });
};

test('a lock that is a folder, or a stat, open or rename that keeps failing, ends in "busy" after the wait', () => {
  const data = tempDir();
  const lock = `${workFile(data, 'o/n')}.lock`;
  mkdirSync(lock, { recursive: true });
  busyInTime(() => claim(data, 'o/n', entry('feat/1-a')));
  const old = new Date(Date.now() - 60_000);
  utimesSync(lock, old, old); // a stale folder cannot be read, so it is put back, never taken
  busyInTime(() => claim(data, 'o/n', entry('feat/1-a')));
  assert.ok(existsSync(lock));
  rmSync(lock, { recursive: true });

  writeFileSync(lock, 'someone');
  busyInTime(() => withLockFs({ statSync: failing('EPERM') }, () => claim(data, 'o/n', entry('feat/1-a'))));
  utimesSync(lock, old, old);
  busyInTime(() => withLockFs({ renameSync: failing('EBUSY') }, () => claim(data, 'o/n', entry('feat/1-a'))));
  rmSync(lock);
  busyInTime(() => withLockFs({ openSync: failing('EACCES') }, () => claim(data, 'o/n', entry('feat/1-a'))));
  assert.deepEqual(readWork(data, 'o/n'), []);
});

test('an open that keeps failing with ENOENT ends in "busy" after the wait, never looping on', () => {
  const data = tempDir();
  busyInTime(() => withLockFs({ openSync: failing('ENOENT') }, () => claim(data, 'o/n', entry('feat/1-a'))));
  assert.deepEqual(readWork(data, 'o/n'), []);
});

test('the board\'s folder removed while a claim is waiting is made again, and the claim goes through', () => {
  const data = tempDir();
  const folder = dirname(workFile(data, 'o/n'));
  const realOpen = lockFs.openSync;
  let removed = false;
  const started = Date.now();
  withLockFs({
    openSync: (path, flags) => {
      if (!removed) {
        removed = true;
        rmSync(folder, { recursive: true, force: true }); // gone after changeWork made it
      }
      return realOpen(path, flags);
    },
  }, () => claim(data, 'o/n', entry('feat/1-a')));
  assert.ok(removed);
  assert.ok(Date.now() - started < 2000, 'within the wait');
  assert.deepEqual(readWork(data, 'o/n').map((e) => e.branch), ['feat/1-a']);
});

test('release leaves alone a lock that now holds another taker\'s token', () => {
  const data = tempDir();
  const lock = `${workFile(data, 'o/n')}.lock`;
  let swapped = false;
  const realClose = lockFs.closeSync;
  withLockFs({
    closeSync: (fd) => {
      realClose(fd);
      if (!swapped) {
        swapped = true;
        writeFileSync(lock, 'another-taker'); // as if this taker's lock had been taken over
      }
    },
  }, () => claim(data, 'o/n', entry('feat/1-a')));
  assert.equal(readFileSync(lock, 'utf8'), 'another-taker');
  assert.equal(readWork(data, 'o/n').length, 1);
});

test('a takeover that moved a new holder\'s lock, not the stale one, gives it back and waits', () => {
  const data = tempDir();
  const lock = `${workFile(data, 'o/n')}.lock`;
  mkdirSync(dirname(lock), { recursive: true });
  writeFileSync(lock, 'stale-token');
  const old = new Date(Date.now() - 60_000);
  utimesSync(lock, old, old);
  const realRename = lockFs.renameSync;
  let raced = false;
  busyInTime(() => withLockFs({
    renameSync: (from, to) => {
      if (!raced && from === lock) {
        raced = true;
        writeFileSync(lock, 'new-holder'); // another taker got there first
      }
      return realRename(from, to);
    },
  }, () => claim(data, 'o/n', entry('feat/1-a'))));
  assert.equal(readFileSync(lock, 'utf8'), 'new-holder', 'the new holder\'s lock is back in place');
  assert.deepEqual(readdirSync(dirname(lock)).sort(), ['o__n.json.lock']);
  assert.deepEqual(readWork(data, 'o/n'), []);
});

// The board

test('board: an entry seen here and then deleted is gone from the result and from the file', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'a.txt': 'a\n' });
  branchWith(p, 'feat/2-gone', { 'g.txt': 'g\n' });
  claim(p.data, 'o/n', ours(p, 'feat/1-a'));
  claim(p.data, 'o/n', ours(p, 'feat/2-gone'));
  assert.deepEqual(board(p.dir, p.data).map((r) => r.branch), ['feat/1-a', 'feat/2-gone']);
  assert.ok(readWork(p.data, 'o/n').every((e) => e.seen));
  p.git('branch', '-D', 'feat/2-gone');
  assert.deepEqual(board(p.dir, p.data).map((r) => r.branch), ['feat/1-a']);
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/1-a']);
});

test('board: a claim whose branch is not made yet is kept, with no files', () => {
  const p = project();
  claim(p.data, 'o/n', ours(p, 'feat/4-soon', { paths: ['src/soon'] }));
  for (let i = 0; i < 2; i++) {
    const rows = board(p.dir, p.data);
    assert.deepEqual(rows.map((r) => [r.branch, r.files]), [['feat/4-soon', []]]);
  }
  assert.equal(readWork(p.data, 'o/n')[0].seen, false);
});

test('board: another clone\'s entry is listed as it is and never removed', () => {
  const p = project();
  const other = join(tempDir('devkit clone '), '.git');
  branchWith(p, 'feat/5-there', { 'x.txt': 'x\n' });
  p.git('merge', '-q', '--ff-only', 'feat/5-there');
  claim(p.data, 'o/n', entry('feat/5-there', { clone: other, seen: true }));
  setState(p.data, 'o/n', 'feat/5-there', 'handed-over');
  claim(p.data, 'o/n', entry('feat/6-unpushed', { clone: other }));
  const rows = board(p.dir, p.data);
  assert.deepEqual(rows.map((r) => [r.branch, r.files]), [['feat/5-there', []], ['feat/6-unpushed', []]]);
  assert.equal(readWork(p.data, 'o/n').length, 2);
});

test('board: an entry claimed while the board is being read survives its clean-up', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'a.txt': 'a\n' });
  claim(p.data, 'o/n', ours(p, 'feat/1-a'));
  setState(p.data, 'o/n', 'feat/1-a', 'handed-over');
  p.git('merge', '-q', '--ff-only', 'feat/1-a');
  const rows = board(p.dir, p.data, {
    afterReading: () => claim(p.data, 'o/n', ours(p, 'feat/7-late', { paths: ['src/late'] })),
  });
  assert.deepEqual(rows, []);
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/7-late']);
});

test('board: while another session holds the lock it still lists the board, and leaves the clean-up for next time', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'a.txt': 'a\n' });
  branchWith(p, 'feat/2-b', { 'b.txt': 'b\n' });
  claim(p.data, 'o/n', ours(p, 'feat/1-a'));
  claim(p.data, 'o/n', ours(p, 'feat/2-b'));
  setState(p.data, 'o/n', 'feat/1-a', 'handed-over');
  p.git('merge', '-q', '--ff-only', 'feat/1-a');
  const before = readFileSync(workFile(p.data, 'o/n'), 'utf8');
  const lock = `${workFile(p.data, 'o/n')}.lock`;
  writeFileSync(lock, 'another-session');
  assert.deepEqual(board(p.dir, p.data).map((r) => r.branch), ['feat/2-b']);
  assert.equal(readFileSync(workFile(p.data, 'o/n'), 'utf8'), before, 'nothing written');
  const r = cli(p.dir, p.data, 'list');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /feat\/2-b/);
  rmSync(lock);
  board(p.dir, p.data);
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/2-b'], 'cleaned up once the lock is free');
});

test('claim: seen when the branch already exists in the claiming clone, so a deleted branch leaves no entry', () => {
  const p = project();
  claim(p.data, 'o/n', ours(p, 'feat/8-later'));
  assert.equal(readWork(p.data, 'o/n')[0].seen, false, 'no branch yet');
  branchWith(p, 'feat/9-now', { 'n.txt': 'n\n' });
  assert.equal(claim(p.data, 'o/n', ours(p, 'feat/9-now')).seen, true);
  p.git('branch', '-D', 'feat/9-now'); // shipped and deleted with no board reading in between
  assert.deepEqual(board(p.dir, p.data).map((r) => r.branch), ['feat/8-later']);
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/8-later']);
});

test('claim: a re-claim from another clone sets seen by that clone, not the old one', () => {
  const p = project();
  branchWith(p, 'feat/9-now', { 'n.txt': 'n\n' });
  assert.equal(claim(p.data, 'o/n', ours(p, 'feat/9-now')).seen, true);
  const other = tempRepo();
  const moved = claim(p.data, 'o/n', entry('feat/9-now', { clone: cloneOf(other.dir) }));
  assert.equal(moved.seen, false, 'the branch is not in the other clone');
  assert.equal(moved.clone.toLowerCase(), cloneOf(other.dir).toLowerCase());
  assert.equal(claim(p.data, 'o/n', ours(p, 'feat/9-now')).seen, true, 'and back in this clone, it is there');
});

test('board: a handed-over entry whose branch is merged into main is removed', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'a.txt': 'a\n' });
  claim(p.data, 'o/n', ours(p, 'feat/1-a'));
  setState(p.data, 'o/n', 'feat/1-a', 'handed-over');
  p.git('merge', '-q', '--ff-only', 'feat/1-a');
  assert.deepEqual(board(p.dir, p.data), []);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('board: an entry with no commits yet is kept while building, with files []', () => {
  const p = project();
  p.git('branch', 'feat/3-new', 'main');
  claim(p.data, 'o/n', ours(p, 'feat/3-new', { paths: ['src/new'] }));
  const rows = board(p.dir, p.data);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].files, []);
  assert.equal(rows[0].state, 'building');
});

test('board: lists the files a branch changed, also for the branch checked out', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'src/a/x.js': 'x\n', 'src/a/y.js': 'y\n' });
  claim(p.data, 'o/n', ours(p, 'feat/1-a'));
  assert.deepEqual(row(board(p.dir, p.data), 'feat/1-a').files, ['src/a/x.js', 'src/a/y.js']);
  p.git('checkout', '-q', 'feat/1-a');
  assert.deepEqual(row(board(p.dir, p.data), 'feat/1-a').files, ['src/a/x.js', 'src/a/y.js']);
});

test('board: claims of a folder and a file in it overlap', () => {
  const p = project();
  p.git('branch', 'feat/1-a', 'main');
  p.git('branch', 'feat/2-b', 'main');
  claim(p.data, 'o/n', ours(p, 'feat/1-a', { paths: ['src/bills'] }));
  claim(p.data, 'o/n', ours(p, 'feat/2-b', { paths: ['src/bills/list.js'] }));
  const rows = board(p.dir, p.data);
  assert.deepEqual(row(rows, 'feat/1-a').overlapsWith, ['feat/2-b']);
  assert.deepEqual(row(rows, 'feat/2-b').overlapsWith, ['feat/1-a']);
});

test('board: a changed file inside another entry\'s claimed folder overlaps; unrelated areas do not', () => {
  const p = project();
  branchWith(p, 'feat/1-a', { 'src/bills/total.js': 't\n' });
  p.git('branch', 'feat/2-b', 'main');
  p.git('branch', 'feat/3-c', 'main');
  claim(p.data, 'o/n', ours(p, 'feat/1-a', { paths: ['src/other'] }));
  claim(p.data, 'o/n', ours(p, 'feat/2-b', { paths: ['src/bills/'] }));
  claim(p.data, 'o/n', ours(p, 'feat/3-c', { paths: ['src/login'] }));
  const rows = board(p.dir, p.data);
  assert.deepEqual(row(rows, 'feat/1-a').overlapsWith, ['feat/2-b']);
  assert.deepEqual(row(rows, 'feat/2-b').overlapsWith, ['feat/1-a']);
  assert.deepEqual(row(rows, 'feat/3-c').overlapsWith, []);
});

// The command line

function cli(cwd, data, ...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', cwd, '--data', data], { encoding: 'utf8' });
}

test('the command line claims, lists, hands over and drops, in a folder with a space', () => {
  const p = project();
  assert.match(p.dir, / /);
  branchWith(p, 'feat/12-bills', { 'src/bills/list.js': 'l\n' });
  let r = cli(p.dir, p.data, 'claim', 'feat/12-bills', '--session', 'abc', '--title', '#12 Bills', '--issues', '12,13', '--paths', 'src/bills', 'src/money');
  assert.equal(r.status, 0, r.stderr);

  r = cli(p.dir, p.data, 'list');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /feat\/12-bills/);
  assert.match(r.stdout, /building/);
  assert.match(r.stdout, /#12, #13/);
  assert.match(r.stdout, /src\/bills, src\/money/);
  assert.match(r.stdout, /1 file changed/);

  r = cli(p.dir, p.data, 'list', '--json');
  assert.equal(JSON.parse(r.stdout)[0].sessionId, 'abc');

  assert.equal(cli(p.dir, p.data, 'hand-over', 'feat/12-bills').status, 0);
  assert.match(cli(p.dir, p.data, 'list').stdout, /handed over/);

  assert.equal(cli(p.dir, p.data, 'drop', 'feat/12-bills').status, 0);
  assert.match(cli(p.dir, p.data, 'list').stdout, /No work in flight\./);
});

test('the command line claims with no title, keeping the one already on the board', () => {
  const p = project();
  claim(p.data, 'o/n', { branch: 'feat/12-bills', sessionId: null, title: '#12 Bills', issues: [12], paths: ['src/bills'] });
  const r = cli(p.dir, p.data, 'claim', 'feat/12-bills', '--session', 'abc');
  assert.equal(r.status, 0, r.stderr);
  const [e] = readWork(p.data, 'o/n');
  assert.equal(e.title, '#12 Bills');
  assert.equal(e.sessionId, 'abc');
  assert.deepEqual(e.paths, ['src/bills']);
  assert.equal(e.clone.toLowerCase(), p.clone.toLowerCase());
});

test('the command line names overlaps in list', () => {
  const p = project();
  p.git('branch', 'feat/1-a', 'main');
  p.git('branch', 'feat/2-b', 'main');
  cli(p.dir, p.data, 'claim', 'feat/1-a', '--session', 'a', '--title', '#1 A', '--paths', 'src');
  cli(p.dir, p.data, 'claim', 'feat/2-b', '--session', 'b', '--title', '#2 B', '--paths', 'src/x.js');
  assert.match(cli(p.dir, p.data, 'list').stdout, /feat\/1-a .*overlaps with feat\/2-b/);
});

test('the command line starts and ends a job, and list shows it running, then done', () => {
  const p = project();
  p.git('branch', 'feat/12-bills', 'main');
  cli(p.dir, p.data, 'claim', 'feat/12-bills', '--session', 'abc', '--title', '#12 Bills');
  let r = cli(p.dir, p.data, 'job', 'feat/12-bills', 'start', '--agent', 'codex', '--task', 'task 3 of the plan', '--log', 'logs/run 3.log', '--ref', 'thread-9');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /codex job started on feat\/12-bills: task 3 of the plan\./);
  const [stored] = readWork(p.data, 'o/n');
  assert.equal(stored.jobs[0].log, join(p.dir, 'logs', 'run 3.log'), 'the log is made absolute against --cwd');

  r = cli(p.dir, p.data, 'list');
  assert.match(r.stdout, /codex job running: task 3 of the plan \(since \d{1,2} [A-Z][a-z]{2} \d\d:\d\d, log .*run 3\.log\)/);
  assert.equal(JSON.parse(cli(p.dir, p.data, 'list', '--json').stdout)[0].jobs[0].ref, 'thread-9');

  r = cli(p.dir, p.data, 'job', 'feat/12-bills', 'end', '--ref', 'thread-9', '--result', 'failed');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /codex job on feat\/12-bills ended \(failed\): task 3 of the plan\./);
  r = cli(p.dir, p.data, 'list');
  assert.doesNotMatch(r.stdout, /running/);
  assert.match(r.stdout, /1 job done/);

  cli(p.dir, p.data, 'job', 'feat/12-bills', 'start', '--agent', 'codex', '--task', 'task 4');
  cli(p.dir, p.data, 'job', 'feat/12-bills', 'end');
  assert.match(cli(p.dir, p.data, 'list').stdout, /2 jobs done/);
});

test('bad job arguments exit non-zero with the reason and no stack trace', () => {
  const p = project();
  p.git('branch', 'feat/12-bills', 'main');
  cli(p.dir, p.data, 'claim', 'feat/12-bills', '--session', 'abc');
  for (const [args, why] of [
    [['job', 'feat/12-bills', 'pause'], /usage: .*job <branch> start\|end/],
    [['job', 'feat/12-bills'], /usage: .*job <branch> start\|end/],
    [['job', 'feat/12-bills', 'start', '--agent', 'codex'], /--task needs a value/],
    [['job', 'feat/12-bills', 'start', '--task', 'x'], /--agent needs a value/],
    [['job', 'feat/12-bills', 'end'], /no job running/],
    [['job', 'feat/12-bills', 'end', '--result', 'maybe'], /ok or failed/],
    [['job', 'feat/9-none', 'start', '--agent', 'codex', '--task', 'x'], /no work on the board/],
  ]) {
    const r = cli(p.dir, p.data, ...args);
    assert.notEqual(r.status, 0, args.join(' '));
    assert.match(r.stderr, why, args.join(' '));
    assert.doesNotMatch(r.stderr, /\n\s+at /, args.join(' '));
  }
});

test('bad arguments exit non-zero with a plain message and no stack trace', () => {
  const p = project();
  for (const args of [
    ['claim', 'feat/1-a', '--title', '#1 A'],
    ['claim', '--session', 'a', '--title', '#1 A'],
    ['claim', 'feat/1-a', '--session', 'a', '--title', '#1 A', '--issues', 'x'],
    ['hand-over', 'feat/9-none'],
    ['what'],
  ]) {
    const r = cli(p.dir, p.data, ...args);
    assert.notEqual(r.status, 0, args.join(' '));
    assert.ok(r.stderr.trim(), args.join(' '));
    assert.doesNotMatch(r.stderr, /\n\s+at /, args.join(' '));
  }
  const r = cli(p.dir, p.data, 'claim', 'feat/1-a', '--title', '#1 A');
  assert.match(r.stderr, /--session/);
  assert.equal(existsSync(workFile(p.data, 'o/n')), false);
});

test('board: with develop on origin, files are counted from develop, and a handed-over branch merged into origin/develop leaves', () => {
  const p = project();
  write(p.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, branches: { develop: 'develop' },
  }));
  p.git('commit', '-q', '-am', 'Develop named');
  p.git('update-ref', 'refs/remotes/origin/main', 'main');
  p.git('checkout', '-q', '-b', 'develop');
  write(p.dir, 'landed.txt', 'on develop\n');
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'A finished piece');
  p.git('update-ref', 'refs/remotes/origin/develop', 'develop');
  p.git('checkout', '-q', '-b', 'feat/2-b');
  write(p.dir, 'b.txt', 'b\n');
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'Work on b');
  p.git('checkout', '-q', 'main');
  claim(p.data, 'o/n', ours(p, 'feat/2-b'));
  assert.deepEqual(row(board(p.dir, p.data), 'feat/2-b').files, ['b.txt'], 'only its own work, not what develop holds');
  setState(p.data, 'o/n', 'feat/2-b', 'handed-over');
  assert.ok(row(board(p.dir, p.data), 'feat/2-b'), 'handed over but not on develop yet: still on the board');
  p.git('update-ref', 'refs/remotes/origin/develop', 'feat/2-b');
  assert.deepEqual(board(p.dir, p.data), [], 'on develop counts as finished, before main has it');
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('board: a project refreshed onto develop, its main naming none, is compared with origin/develop', () => {
  const p = project();
  developAhead(p, {
    '.claude/dev-toolkit.json': {
      toolkit: '0.7.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop' },
    },
    'src/a.txt': 'landed\n',
  });
  p.git('branch', 'feat/5-landed', 'refs/remotes/origin/develop');
  p.git('checkout', '-q', '-b', 'feat/6-new', 'refs/remotes/origin/develop');
  write(p.dir, 'src/c.txt', 'new\n');
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'Work on feat/6-new');
  p.git('checkout', '-q', 'main');
  claim(p.data, 'o/n', ours(p, 'feat/5-landed'));
  setState(p.data, 'o/n', 'feat/5-landed', 'handed-over');
  claim(p.data, 'o/n', ours(p, 'feat/6-new'));
  const rows = board(p.dir, p.data);
  assert.deepEqual(rows.map((r) => r.branch), ['feat/6-new'], 'the piece on origin/develop has left the board');
  assert.deepEqual(row(rows, 'feat/6-new').files, ['src/c.txt']);
});

test('a claim keeps the base it was given, and a later claim without one keeps it', () => {
  const data = tempDir();
  claim(data, 'o/n', { ...entry('fix/14-total'), base: 'main' });
  claim(data, 'o/n', { branch: 'fix/14-total', sessionId: 'abc' });
  assert.equal(readWork(data, 'o/n')[0].base, 'main');
  claim(data, 'o/n', entry('feat/15-plain'));
  assert.equal(readWork(data, 'o/n').find((e) => e.branch === 'feat/15-plain').base, null);
});
