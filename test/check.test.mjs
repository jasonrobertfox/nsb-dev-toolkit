import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, codeId } from '../plugins/devkit/scripts/check.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'check.mjs');

const madeDirs = [];
process.on('exit', () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

function settings(command) {
  return JSON.stringify({ toolkit: '0.1.0', project: 'T', repo: 'o/n', level: 'basics', commands: { check: command } });
}

/** A repo with a committed settings file and one tracked file. */
function project(command = 'npm test') {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings(command));
  write(repo.dir, 'app.js', 'one\n');
  write(repo.dir, '.gitignore', '*.log\n');
  repo.git('add', '-A');
  repo.git('commit', '-m', 'Settings and app');
  return repo;
}

/** A runCommand stand-in that answers `ok` and counts its calls. */
function runner(ok = true) {
  const calls = [];
  const runCommand = (command, cwd) => {
    calls.push({ command, cwd });
    return { ok };
  };
  runCommand.calls = calls;
  return runCommand;
}

test('the first call runs and records; the second on the same code does not run', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });
  assert.equal(first.ran, true);
  assert.equal(first.ok, true);
  assert.match(first.codeId, /^[0-9a-f]{40}$/);
  assert.ok(!Number.isNaN(Date.parse(first.at)), 'at is a date');
  assert.equal(typeof first.seconds, 'number');
  assert.deepEqual(runCommand.calls, [{ command: 'npm test', cwd: repo.dir }]);

  const second = check(repo.dir, { dataDir, runCommand });
  assert.deepEqual(second, { ...first, ran: false });
  assert.equal(runCommand.calls.length, 1);
});

test('the receipt holds the code id, command, ok, seconds and time, and nothing else', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const result = check(repo.dir, { dataDir, runCommand: runner(true) });
  const receipts = JSON.parse(readFileSync(join(dataDir, 'checks', 'o__n.json'), 'utf8'));
  assert.deepEqual(receipts, [
    { codeId: result.codeId, command: 'npm test', ok: true, seconds: result.seconds, at: result.at },
  ]);
});

test('editing a tracked file changes the id and runs again', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });
  write(repo.dir, 'app.js', 'two\n');
  const second = check(repo.dir, { dataDir, runCommand });
  assert.notEqual(second.codeId, first.codeId);
  assert.equal(second.ran, true);
  assert.equal(runCommand.calls.length, 2);
});

test('adding an untracked file changes the id and runs again', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });
  write(repo.dir, 'src/new.js', 'new\n');
  const second = check(repo.dir, { dataDir, runCommand });
  assert.notEqual(second.codeId, first.codeId);
  assert.equal(second.ran, true);
});

test('an ignored file does not change the id', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });
  write(repo.dir, 'debug.log', 'noise\n');
  const second = check(repo.dir, { dataDir, runCommand });
  assert.equal(second.codeId, first.codeId);
  assert.equal(second.ran, false);
  assert.equal(runCommand.calls.length, 1);
});

test('a failure is remembered; again runs it anyway', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const failing = runner(false);
  const first = check(repo.dir, { dataDir, runCommand: failing });
  assert.equal(first.ran, true);
  assert.equal(first.ok, false);

  const second = check(repo.dir, { dataDir, runCommand: failing });
  assert.equal(second.ran, false);
  assert.equal(second.ok, false);
  assert.equal(failing.calls.length, 1);

  const passing = runner(true);
  const third = check(repo.dir, { dataDir, again: true, runCommand: passing });
  assert.equal(third.ran, true);
  assert.equal(third.ok, true);
  assert.equal(passing.calls.length, 1);
  assert.equal(check(repo.dir, { dataDir, runCommand: passing }).ran, false, 'the pass replaced the failure');
});

test('a different check command runs again on the same code', () => {
  const repo = project('npm test');
  write(repo.dir, '.git/info/exclude', '.claude/\n');
  repo.git('rm', '-r', '--cached', '-q', '.claude');
  repo.git('commit', '-m', 'Settings out of the code');
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });

  write(repo.dir, '.claude/dev-toolkit.json', settings('npm run lint && npm test'));
  const second = check(repo.dir, { dataDir, runCommand });
  assert.equal(second.codeId, first.codeId, 'the settings file is outside the code here');
  assert.equal(second.ran, true);
  assert.equal(runCommand.calls[1].command, 'npm run lint && npm test');
});

test('a second worktree at the same commit reuses the receipt', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });

  const other = join(tempDir('devkit worktree '), 'second tree');
  repo.git('worktree', 'add', '-q', '-b', 'feat/2-other', other);
  assert.equal(codeId(other), first.codeId);
  const second = check(other, { dataDir, runCommand });
  assert.equal(second.ran, false);
  assert.equal(second.ok, true);
  assert.equal(runCommand.calls.length, 1);
});

test('the real index is untouched: a staged file stays staged', () => {
  const repo = project();
  write(repo.dir, 'staged.js', 'staged\n');
  repo.git('add', 'staged.js');
  write(repo.dir, 'app.js', 'changed, not staged\n');
  write(repo.dir, 'loose.js', 'untracked\n');
  const status = repo.git('status', '--porcelain');
  const cached = repo.git('diff', '--cached', '--name-only');
  assert.equal(cached, 'staged.js');

  check(repo.dir, { dataDir: tempDir('devkit data '), runCommand: runner(true) });

  assert.equal(repo.git('status', '--porcelain'), status);
  assert.equal(repo.git('diff', '--cached', '--name-only'), cached);
});

test('codeId works in a repo with no commits yet', () => {
  const dir = tempDir('devkit empty ');
  run('git', ['init', '-q', '-b', 'main'], { cwd: dir });
  const empty = codeId(dir);
  assert.match(empty, /^[0-9a-f]{40}$/);
  write(dir, 'a.txt', 'a\n');
  assert.notEqual(codeId(dir), empty);
  assert.equal(run('git', ['status', '--porcelain'], { cwd: dir }), '?? a.txt');
});

test('no settings file is a plain error', () => {
  const repo = tempRepo();
  assert.throws(
    () => check(repo.dir, { dataDir: tempDir('devkit data '), runCommand: runner(true) }),
    /dev-toolkit\.json is missing/,
  );
});

test('a corrupt receipt file counts as no receipts', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  write(dataDir, 'checks/o__n.json', '{ not json');
  const result = check(repo.dir, { dataDir, runCommand: runner(true) });
  assert.equal(result.ran, true);
  assert.equal(JSON.parse(readFileSync(join(dataDir, 'checks', 'o__n.json'), 'utf8')).length, 1);
});

test('the last 50 receipts are kept', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const old = Array.from({ length: 60 }, (_, i) => ({
    codeId: String(i).padStart(40, '0'), command: 'npm test', ok: true, seconds: 1, at: '2026-12-01T00:00:00.000Z',
  }));
  write(dataDir, 'checks/o__n.json', JSON.stringify(old));
  const result = check(repo.dir, { dataDir, runCommand: runner(true) });
  const kept = JSON.parse(readFileSync(join(dataDir, 'checks', 'o__n.json'), 'utf8'));
  assert.equal(kept.length, 50);
  assert.equal(kept.at(-1).codeId, result.codeId);
  assert.equal(kept[0].codeId, old[11].codeId);
});

// The command line, as a process, with a real tiny command.

function cli(dir, dataDir, ...args) {
  return spawnSync(process.execPath, [SCRIPT, '--cwd', dir, '--data', dataDir, ...args], { encoding: 'utf8' });
}

test('command line: a pass exits 0, and the second run says it was not run again', () => {
  const repo = project('node -e "process.exit(0)"');
  const dataDir = tempDir('devkit data ');
  assert.equal(cli(repo.dir, dataDir, '--status').stdout.trim(), 'not run');

  const first = cli(repo.dir, dataDir);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(cli(repo.dir, dataDir, '--status').stdout.trim(), 'passed');

  const second = cli(repo.dir, dataDir);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /^Check already passed on this code at \S+ \([\d.]+s\): not run again\.$/m);
});

test('command line: a failure exits non-zero, and is not run again without --again', () => {
  const repo = project('node -e "process.exit(3)"');
  const dataDir = tempDir('devkit data ');
  const first = cli(repo.dir, dataDir);
  assert.notEqual(first.status, 0);
  assert.equal(cli(repo.dir, dataDir, '--status').stdout.trim(), 'failed');

  const second = cli(repo.dir, dataDir);
  assert.equal(second.status, 1);
  assert.match(second.stdout, /Check already failed on this code at \S+: not run again\. Change the code, or pass --again\./);

  const again = cli(repo.dir, dataDir, '--again');
  assert.notEqual(again.status, 0);
  assert.doesNotMatch(again.stdout, /not run again/);
});

test('command line: no settings file fails plainly', () => {
  const repo = tempRepo();
  const result = cli(repo.dir, tempDir('devkit data '));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /dev-toolkit\.json is missing/);
});
