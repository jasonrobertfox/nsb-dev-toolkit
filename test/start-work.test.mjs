import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planWork, startWork } from '../plugins/devkit/scripts/start-work.mjs';
import { claim, readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { fakeExec, tempRepo } from './helpers.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const SCRIPT = join(ROOT, 'scripts', 'start-work.mjs');
const CHECK = 'node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"';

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

/** A project for `o/n` with its settings committed, and, unless `remote` is false, a bare origin holding main. */
function project({ remote = true } = {}) {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  if (remote) {
    const bare = tempDir('devkit origin ');
    run('git', ['init', '-q', '--bare', '-b', 'main', bare]);
    repo.git('remote', 'add', 'origin', bare);
    repo.git('push', '-q', 'origin', 'main');
  }
  return { ...repo, root: realpathSync.native(repo.dir), data: tempDir() };
}

/** Git goes to the real runner; gh to a fake table. */
function execWith(ghTable = { 'gh issue edit': '' }) {
  const gh = fakeExec(ghTable);
  const exec = (cmd, args, opts) => (cmd === 'gh' ? gh(cmd, args, opts) : run(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}

const ask = { type: 'feat', issue: 12, title: 'Bills list', issues: [12, 13], paths: ['src/bills'] };
const sameDir = (a, b) => assert.equal(realpathSync.native(a).toLowerCase(), realpathSync.native(b).toLowerCase());

test('planWork names the branch, the worktree, the title and the brief, and makes nothing', () => {
  const p = project();
  const before = p.git('status', '--porcelain');
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.equal(plan.branch, 'feat/12-bills-list');
  assert.equal(plan.worktree.toLowerCase(), join(p.root, '.claude', 'worktrees', 'feat-12-bills-list').toLowerCase());
  assert.equal(plan.sessionTitle, '#12 Bills list');
  assert.deepEqual(plan.clashes, []);
  assert.match(plan.brief, /#12, #13/);
  assert.match(plan.brief, /src\/bills/);
  assert.match(plan.brief, /feat\/12-bills-list/);
  assert.ok(plan.brief.includes(CHECK), 'the brief names the check');
  assert.doesNotMatch(plan.brief, /\{\{/);
  assert.equal(existsSync(plan.worktree), false);
  assert.throws(() => p.git('rev-parse', '--verify', '--quiet', 'refs/heads/feat/12-bills-list'));
  assert.equal(p.git('status', '--porcelain'), before);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('planWork from inside another worktree puts the new one under the main checkout', () => {
  const p = project();
  const other = join(p.dir, '.claude', 'worktrees', 'feat-1-other');
  p.git('worktree', 'add', '-q', '-b', 'feat/1-other', other, 'main');
  const plan = planWork(other, p.data, { ...ask, exec: execWith() });
  assert.equal(plan.worktree.toLowerCase(), join(p.root, '.claude', 'worktrees', 'feat-12-bills-list').toLowerCase());
});

test('planWork refuses a bad type, a bad issue, and a branch or worktree that exists', () => {
  const p = project();
  const exec = execWith();
  assert.throws(() => planWork(p.dir, p.data, { ...ask, type: 'feature', exec }), /feat, fix or chore/);
  for (const issue of [0, -1, 1.5, 'x']) {
    assert.throws(() => planWork(p.dir, p.data, { ...ask, issue, exec }), /positive whole number/, String(issue));
  }
  p.git('branch', 'feat/12-bills-list');
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec }), /feat\/12-bills-list already exists/);
  p.git('branch', '-D', 'feat/12-bills-list');
  mkdirSync(join(p.dir, '.claude', 'worktrees', 'feat-12-bills-list'), { recursive: true });
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec }), /already exists/);
});

test('startWork makes the worktree at the main ref, the board entry and the labels, and leaves the main checkout alone', () => {
  const p = project();
  p.git('commit', '-q', '--allow-empty', '-m', 'Local only, not on origin');
  const before = { branch: p.git('branch', '--show-current'), status: p.git('status', '--porcelain') };
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });

  assert.equal(done.branch, 'feat/12-bills-list');
  assert.deepEqual(done.problems, []);
  assert.ok(existsSync(done.worktree));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: done.worktree }), 'feat/12-bills-list');
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), p.git('rev-parse', 'origin/main'));

  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.branch, 'feat/12-bills-list');
  assert.equal(entry.state, 'building');
  assert.equal(entry.sessionId, null);
  assert.equal(entry.title, '#12 Bills list');
  assert.deepEqual(entry.issues, [12, 13]);
  assert.deepEqual(entry.paths, ['src/bills']);

  assert.deepEqual(exec.calls.map((c) => c.split(' --')[0]), ['gh issue edit 12', 'gh issue edit 13']);
  assert.ok(exec.calls.every((c) => c.includes('--add-label building')));

  assert.equal(p.git('branch', '--show-current'), before.branch);
  assert.equal(p.git('status', '--porcelain'), before.status);
});

test('a clash with another board entry refuses and makes nothing; with force it goes ahead', () => {
  const p = project();
  p.git('branch', 'feat/9-money', 'main');
  claim(p.data, 'o/n', { branch: 'feat/9-money', sessionId: 'x', title: '#9 Money', issues: [9], paths: ['src'] });
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.deepEqual(plan.clashes, [{ branch: 'feat/9-money', shared: ['src'] }]);
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), /feat\/9-money/);
  assert.equal(existsSync(plan.worktree), false);
  assert.equal(readWork(p.data, 'o/n').length, 1);
  assert.deepEqual(exec.calls, []);

  startWork(plan, { projectDir: p.dir, dataDir: p.data, exec, force: true });
  assert.ok(existsSync(plan.worktree));
  assert.equal(readWork(p.data, 'o/n').length, 2);
});

test('an unfinished branch touching the same folder is a clash', () => {
  const p = project();
  p.git('checkout', '-q', '-b', 'feat/5-other', 'main');
  write(p.dir, 'src/bills/old.js', 'o\n');
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'Other work');
  p.git('checkout', '-q', 'main');
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.deepEqual(plan.clashes, [{ branch: 'feat/5-other', shared: ['src/bills/old.js'] }]);
});

test('a failing label call still returns, with the failure named', () => {
  const p = project();
  const exec = execWith({ 'gh issue edit 12': new Error('gh: not signed in'), 'gh issue edit 13': '' });
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.ok(existsSync(done.worktree));
  assert.equal(done.problems.length, 1);
  assert.match(done.problems[0], /#12/);
  assert.match(done.problems[0], /not signed in/);
});

test('a failing fetch still makes the worktree from the local main', () => {
  const p = project({ remote: false });
  const exec = execWith();
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.match(done.problems[0], /fetch/);
  sameDir(dirname(dirname(dirname(done.worktree))), p.dir);
  assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }), p.git('rev-parse', 'main'));
});

test('a failing worktree step does nothing else', () => {
  const p = project();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  p.git('branch', plan.branch); // made between the plan and the start
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), /worktree/);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
  assert.deepEqual(exec.calls, []);
});

// The command line

function cli(p, ...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
}

test('--dry-run prints the plan and makes nothing, in a folder with a space', () => {
  const p = project();
  assert.match(p.dir, / /);
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--issues', '12,13', '--paths', 'src/bills', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  const [folder, branch, title] = r.stdout.split('\n');
  assert.match(folder, /feat-12-bills-list$/);
  assert.equal(branch, 'feat/12-bills-list');
  assert.equal(title, '#12 Bills list');
  assert.ok(r.stdout.includes(CHECK));
  assert.equal(existsSync(folder), false);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('the command line with a clash prints it and exits 2, having made nothing', () => {
  const p = project();
  p.git('branch', 'feat/9-money', 'main');
  claim(p.data, 'o/n', { branch: 'feat/9-money', sessionId: 'x', title: '#9 Money', issues: [9], paths: ['src/bills/x.js'] });
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills');
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout + r.stderr, /feat\/9-money/);
  assert.equal(existsSync(join(p.dir, '.claude', 'worktrees', 'feat-12-bills-list')), false);
  assert.equal(readWork(p.data, 'o/n').length, 1);
});

test('the command line refuses bad arguments plainly', () => {
  const p = project();
  for (const args of [['--issue', '12', '--title', 'x'], ['--type', 'feat', '--title', 'x'], ['--type', 'feat', '--issue', '12']]) {
    const r = cli(p, ...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.ok(r.stderr.trim());
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  }
});

test('the brief template is under 30 lines and never pushes main', () => {
  const text = readFileSync(join(ROOT, 'templates', 'work-brief.md'), 'utf8');
  assert.ok(text.split('\n').length < 30, 'the brief is 30 lines or more');
  for (const p of ['{{title}}', '{{branch}}', '{{issues}}', '{{paths}}', '{{check}}', 'Reports: #', 'hand-over', 'release manager']) {
    assert.ok(text.includes(p), `the brief lacks ${p}`);
  }
  assert.doesNotMatch(text, /git push origin main/);
  assert.match(text, /focused tests/);
  assert.match(text, /never merge/i);
});
