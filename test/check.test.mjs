import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, checkedBase, codeId, passedOn } from '../plugins/devkit/scripts/check.mjs';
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

const samePath = (a, b) => realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();
const receiptsIn = (dataDir) => {
  try {
    return JSON.parse(readFileSync(join(dataDir, 'checks', 'o__n.json'), 'utf8'));
  } catch {
    return [];
  }
};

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
  assert.equal(runCommand.calls.length, 1);
  assert.equal(runCommand.calls[0].command, 'npm test');
  assert.ok(samePath(runCommand.calls[0].cwd, repo.dir), 'runs at the top of the checkout');
  assert.equal(first.kept, true);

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

test('code that changes while the check runs keeps no receipt, and the next call runs again', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  let calls = 0;
  const editing = () => {
    calls += 1;
    write(repo.dir, 'app.js', `edited during run ${calls}\n`);
    return { ok: true };
  };
  const first = check(repo.dir, { dataDir, runCommand: editing });
  assert.equal(first.ran, true);
  assert.equal(first.ok, true);
  assert.equal(first.kept, false);
  assert.equal(first.note, 'The code changed while the check ran: no receipt kept.');
  assert.deepEqual(receiptsIn(dataDir), []);

  const next = check(repo.dir, { dataDir, runCommand: runner(true) });
  assert.equal(next.ran, true, 'nothing was remembered, so it runs');
});

test('a nested repository means the check always runs and keeps no receipt', () => {
  const repo = project();
  const nested = join(repo.dir, 'vendor', 'lib');
  mkdirSync(nested, { recursive: true });
  run('git', ['init', '-q', '-b', 'main'], { cwd: nested });
  run('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: nested });
  const dataDir = tempDir('devkit data ');
  const runCommand = runner(true);
  const first = check(repo.dir, { dataDir, runCommand });
  assert.equal(first.ran, true);
  assert.equal(first.kept, false);
  assert.equal(first.note, 'This project has a submodule or nested repository: the check always runs.');
  assert.deepEqual(receiptsIn(dataDir), []);
  assert.equal(check(repo.dir, { dataDir, runCommand }).ran, true);
  assert.equal(runCommand.calls.length, 2);
});

test('a nested repository with no commits also means the check always runs', () => {
  const repo = project();
  mkdirSync(join(repo.dir, 'scratch'), { recursive: true });
  run('git', ['init', '-q'], { cwd: join(repo.dir, 'scratch') });
  write(repo.dir, 'scratch/f.txt', 'f\n');
  const result = check(repo.dir, { dataDir: tempDir('devkit data '), runCommand: runner(true) });
  assert.equal(result.ran, true);
  assert.equal(result.kept, false);
  assert.match(result.note, /nested repository/);
});

test('a check that never started is not a failure: no receipt', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const result = check(repo.dir, { dataDir, runCommand: () => ({ ok: false, error: 'The check could not start: spawn ENOENT' }) });
  assert.equal(result.ok, false);
  assert.equal(result.kept, false);
  assert.equal(result.note, 'The check could not start: spawn ENOENT');
  assert.deepEqual(receiptsIn(dataDir), []);
});

test('a receipt that cannot be written leaves the run\'s result standing', () => {
  const repo = project();
  const parent = tempDir('devkit data ');
  const dataDir = join(parent, 'a file');
  writeFileSync(dataDir, 'not a folder');
  const result = check(repo.dir, { dataDir, runCommand: runner(true) });
  assert.equal(result.ran, true);
  assert.equal(result.ok, true);
  assert.equal(result.kept, false);
  assert.match(result.note, /^Could not keep the receipt: /);
});

test('called from a subfolder, the check runs at the top of the checkout', () => {
  const repo = project();
  write(repo.dir, 'src/inner/x.js', 'x\n');
  const runCommand = runner(true);
  const result = check(join(repo.dir, 'src', 'inner'), { dataDir: tempDir('devkit data '), runCommand });
  assert.ok(samePath(runCommand.calls[0].cwd, repo.dir));
  assert.equal(result.codeId, codeId(repo.dir));
});

test('a newer receipt written by another session is not replaced by an older verdict', () => {
  const repo = project();
  const dataDir = tempDir('devkit data ');
  const id = codeId(repo.dir);
  const newer = { codeId: id, command: 'npm test', ok: false, seconds: 2, at: '2099-01-01T00:00:00.000Z' };
  write(dataDir, 'checks/o__n.json', JSON.stringify([newer]));
  const result = check(repo.dir, { dataDir, again: true, runCommand: runner(true) });
  assert.equal(result.ok, true, 'this run\'s own result is returned');
  assert.deepEqual(receiptsIn(dataDir), [newer]);
  assert.equal(result.kept, false, 'the entry in the file is not this run\'s');
  assert.equal(result.note, 'A newer result for this code was already recorded: this run\'s result was not kept.');
});

test('a repository whose file listing passes 1 MiB still gets an id and a check', () => {
  // Very long paths (about 1 KB a listing line) keep the file count, and so the
  // time, down: 1,100 files pass 1 MiB. Paths past Windows' 260 need core.longpaths.
  const repo = project();
  repo.git('config', 'core.longpaths', 'true');
  const count = 1100;
  const deep = join(repo.dir, 'd'.repeat(240), 'e'.repeat(240), 'f'.repeat(240));
  mkdirSync(deep, { recursive: true });
  for (let i = 0; i < count; i += 1) {
    writeFileSync(join(deep, `${'g'.repeat(236)}${String(i).padStart(4, '0')}`), '');
  }
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Many files');
  const listing = execFileSync('git', ['ls-tree', '-r', 'HEAD'], { cwd: repo.dir, maxBuffer: 1024 ** 3 });
  assert.ok(listing.length > 1024 * 1024, `the listing is ${listing.length} bytes, not over 1 MiB`);
  const runCommand = runner(true);
  const result = check(repo.dir, { dataDir: tempDir('devkit data '), runCommand });
  assert.equal(result.ran, true);
  assert.equal(result.kept, true);
  assert.equal(runCommand.calls.length, 1);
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
  assert.match(second.stdout, /^Check already passed on this code at \S+ \([\d.]+s\): not run again\. \(Files git ignores are not counted; pass --again if one changed\.\)$/m);
});

test('command line: code changed under the check says no receipt was kept', () => {
  const repo = project('node -e "require(\'fs\').writeFileSync(\'app.js\', String(Date.now()))"');
  const dataDir = tempDir('devkit data ');
  const result = cli(repo.dir, dataDir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^The code changed while the check ran: no receipt kept\.$/m);
  assert.equal(cli(repo.dir, dataDir, '--status').stdout.trim(), 'not run');
});

test('command line: a receipt that cannot be written still exits with the check\'s result', () => {
  const repo = project('node -e "process.exit(0)"');
  const dataDir = join(tempDir('devkit data '), 'a file');
  writeFileSync(dataDir, 'not a folder');
  const result = cli(repo.dir, dataDir);
  assert.equal(result.status, 0);
  assert.match(result.stdout + result.stderr, /Could not keep the receipt: /);
});

test('command line: a nested repository says once that the check always runs', () => {
  const repo = project('node -e "process.exit(0)"');
  const nested = join(repo.dir, 'nested');
  mkdirSync(nested);
  run('git', ['init', '-q', '-b', 'main'], { cwd: nested });
  run('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: nested });
  const dataDir = tempDir('devkit data ');
  const result = cli(repo.dir, dataDir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.match(/This project has a submodule or nested repository: the check always runs\./g)?.length, 1);
  assert.equal(cli(repo.dir, dataDir, '--status').stdout.trim(), 'not run');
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

test('a pass on a clean checkout counts for its commit', () => {
  const repo = project();
  const data = tempDir('devkit data ');
  assert.equal(passedOn(repo.dir, data, 'HEAD'), false);
  check(repo.dir, { dataDir: data, runCommand: runner(true) });
  assert.equal(passedOn(repo.dir, data, 'HEAD'), true);
  assert.equal(passedOn(repo.dir, data, 'HEAD~1'), false);
  const failed = project();
  write(failed.dir, 'app.js', 'other code\n');
  failed.git('commit', '-q', '-am', 'Other code.');
  check(failed.dir, { dataDir: data, runCommand: runner(false) });
  assert.equal(passedOn(failed.dir, data, 'HEAD'), false, 'a failed run is no pass');
});

test('a version commit after a checked commit still finds the checked one', () => {
  const repo = project();
  const data = tempDir('devkit data ');
  check(repo.dir, { dataDir: data, runCommand: runner(true) });
  const checked = repo.git('rev-parse', 'HEAD');
  write(repo.dir, 'package.json', '{ "version": "0.2.0" }\n');
  write(repo.dir, 'CHANGELOG.md', '## 0.2.0\n');
  write(repo.dir, 'plugins/x/.claude-plugin/plugin.json', '{ "version": "0.2.0" }\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'The version is 0.2.0.');
  assert.equal(checkedBase(repo.dir, data, 'HEAD'), checked);
});

test('a code commit after the check finds none', () => {
  const repo = project();
  const data = tempDir('devkit data ');
  check(repo.dir, { dataDir: data, runCommand: runner(true) });
  write(repo.dir, 'app.js', 'two\n');
  repo.git('commit', '-q', '-am', 'A change to the code.');
  write(repo.dir, 'CHANGELOG.md', '## 0.2.0\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'The changelog.');
  assert.equal(checkedBase(repo.dir, data, 'HEAD'), null);
});
