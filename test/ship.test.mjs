import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check } from '../plugins/devkit/scripts/check.mjs';
import { develop } from '../plugins/devkit/scripts/develop.mjs';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { commitOn, ghFake, moveOver, piece, project } from './helpers.mjs';

/** A stand-in for the check and the project's shell commands, answering per command; every call recorded. */
function shell(answers = {}) {
  const calls = [];
  /** For each command, the DEVKIT_ROLE it was run with, if any. */
  const roles = {};
  const runShell = (command, cwd, opts) => {
    calls.push(command);
    roles[command] = opts?.env?.DEVKIT_ROLE;
    return { ok: answers[command] ?? true };
  };
  runShell.calls = calls;
  runShell.roles = roles;
  return runShell;
}

const originRef = (p, ref) => {
  try {
    return run('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: p.bare });
  } catch {
    return null;
  }
};
const originFile = (p, ref, file) => run('git', ['show', `${ref}:${file}`], { cwd: p.bare });

/** Commit `files` on main in the main checkout, which has main checked out. */
function onMain(p, files, message) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(p.dir, file), text);
  p.git('add', '-A');
  p.git('commit', '-q', '-m', message);
}

/** Commit `files` in a checkout and push its branch. */
function inTree(tree, files, message) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(tree, file), text);
  run('git', ['add', '-A'], { cwd: tree });
  run('git', ['commit', '-q', '-m', message], { cwd: tree });
  run('git', ['push', '-q', 'origin', 'HEAD'], { cwd: tree });
}

/** A managed project with a tag v0.1.0 on main, a package.json, and a finished piece on develop whose check passed. */
function releaseReady({ extra = {} } = {}) {
  const p = project({ extra: { commands: { check: 'npm test', ship: 'npm run ship', live: 'npm run live' }, ...extra } });
  onMain(p, { 'package.json': '{\n  "name": "portal",\n  "version": "0.1.0"\n}\n' }, 'The package.');
  p.git('push', '-q', 'origin', 'main');
  p.git('tag', 'v0.1.0', 'main');
  p.git('push', '-q', 'origin', 'v0.1.0');
  p.git('checkout', '-q', 'develop');
  p.git('merge', '-q', '--no-edit', 'main');
  p.git('checkout', '-q', 'main');
  commitOn(p.dir, 'develop', { 'bills.txt': 'bills\n' }, 'The bills list.\n\nReports: #12');
  p.git('push', '-q', 'origin', 'develop');
  const tree = develop(p.dir, {}).worktree;
  run('git', ['merge', '-q', '--ff-only', 'origin/develop'], { cwd: tree });
  check(tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  return { ...p, tree };
}

test('a release: version commit on develop, main fast-forwarded, both pushed, tagged, released and issues closed', () => {
  const p = releaseReady();
  const exec = ghFake();
  const runShell = shell();
  const done = ship(p.dir, p.data, { exec, runShell, runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.match(originFile(p, 'refs/heads/main', 'package.json'), /"version": "0.2.0"/);
  assert.equal(originRef(p, 'refs/tags/v0.2.0^{commit}'), originRef(p, 'refs/heads/main'));
  assert.deepEqual(runShell.calls, ['npm run ship', 'npm run live']);
  assert.ok(exec.calls.some((c) => c.startsWith('gh release create v0.2.0 --repo o/n')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue close 12 --repo o/n')), exec.calls.join('\n'));
  assert.deepEqual(done.shipped, [1, 12]);
});

test('a code commit on develop since its last passing check earns the check, and a failure stops before anything moves', () => {
  const p = releaseReady();
  inTree(p.tree, { 'due.txt': 'due\n' }, 'The due date.\n\nReports: #13');
  const main = originRef(p, 'refs/heads/main');
  const developBefore = originRef(p, 'refs/heads/develop');
  const runCheck = shell({ 'npm test': false });
  assert.throws(() => ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck }), /check failed/);
  assert.deepEqual(runCheck.calls, ['npm test']);
  assert.equal(originRef(p, 'refs/heads/main'), main);
  assert.equal(originRef(p, 'refs/heads/develop'), developBefore);
});

test('a CHANGELOG commit since the check is allowed, with no second run', () => {
  const p = releaseReady();
  inTree(p.tree, { 'CHANGELOG.md': '## 0.2.0\n\nThe bills list.\n' }, 'The changelog for 0.2.0.');
  const runCheck = shell();
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck });
  assert.deepEqual(runCheck.calls, []);
  assert.equal(done.version, 'v0.2.0');
});

test('a patch ships from main and is merged back into develop and checked', () => {
  const p = releaseReady();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  w.git('push', '-q', '-u', 'origin', 'fix/14-total');
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const runCheck = shell();
  const done = ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell: shell(), runCheck });
  assert.equal(done.version, 'v0.1.1');
  assert.equal(originFile(p, 'refs/heads/main', 'fix-14-total.txt'), 'fix/14-total');
  assert.throws(() => originFile(p, 'refs/heads/main', 'bills.txt'), 'no unreleased work in the patch');
  assert.equal(originFile(p, 'refs/heads/develop', 'fix-14-total.txt'), 'fix/14-total', 'merged back into develop');
  assert.equal(runCheck.calls.length, 2, 'once on the patch, once on develop after the merge back');
  assert.equal(originRef(p, 'refs/heads/fix/14-total'), null, 'the patch is swept');
});

test('a patch runs commands.patch where the project names one, else commands.ship', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  w.git('push', '-q', '-u', 'origin', 'fix/14-total');
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell, runCheck: shell() });
  assert.deepEqual(runShell.calls, ['npm run patch']);
});

test('a basics ship that needs a merge commit checks it before main is pushed', () => {
  const p = project({ develop: false, level: 'basics' });
  const w = piece(p, 'feat/12-bills', { base: 'main', issues: [12] });
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  onMain(p, { 'other.txt': 'other\n' }, 'Other work.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'main');
  const main = originRef(p, 'refs/heads/main');
  assert.throws(() => ship(p.dir, p.data, { branch: 'feat/12-bills', exec: ghFake(), runShell: shell(), runCheck: shell({ 'npm test': false }) }), /check failed/);
  assert.equal(originRef(p, 'refs/heads/main'), main, 'nothing pushed');
  inTree(w.tree, { 'fix.txt': 'fixed\n' }, 'The fix for the failing check.\n\nReports: #12');
  w.git('push', '-q', 'origin', 'feat/12-bills');
  const runCheck = shell();
  const done = ship(p.dir, p.data, { branch: 'feat/12-bills', kind: 'release', exec: ghFake(), runShell: shell(), runCheck });
  assert.deepEqual(runCheck.calls, ['npm test']);
  assert.equal(done.version, 'v0.1.0');
  assert.equal(run('git', ['rev-list', '--count', '--merges', 'refs/heads/main'], { cwd: p.bare }), '1');
});

test('a failing commands.live stops before the tag', () => {
  const p = releaseReady();
  assert.throws(() => ship(p.dir, p.data, { exec: ghFake(), runShell: shell({ 'npm run live': false }), runCheck: shell() }), /npm run live/);
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
});

test('--dry-run changes nothing and lists the steps', () => {
  const p = releaseReady();
  const main = originRef(p, 'refs/heads/main');
  const runShell = shell();
  const done = ship(p.dir, p.data, { dryRun: true, exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.ok(done.steps.length >= 5, done.steps.join('\n'));
  assert.equal(originRef(p, 'refs/heads/main'), main);
  assert.deepEqual(runShell.calls, []);
  assert.match(readFileSync(join(p.tree, 'package.json'), 'utf8'), /"version": "0.1.0"/);
});

test('a second run after the tag was made here and never pushed ships the same version', () => {
  const p = releaseReady();
  p.git('tag', 'v0.2.0', 'main');
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), originRef(p, 'refs/heads/main'));
  assert.equal(originRef(p, 'refs/tags/v0.3.0'), null);
});

test('a plugin that keeps a lower version of its own is left alone', () => {
  const p = releaseReady();
  for (const name of ['kit', 'panel']) mkdirSync(join(p.tree, 'plugins', name, '.claude-plugin'), { recursive: true });
  inTree(p.tree, {
    'plugins/kit/.claude-plugin/plugin.json': '{ "name": "kit", "version": "0.1.0" }\n',
    'plugins/panel/.claude-plugin/plugin.json': '{ "name": "panel", "version": "0.0.3" }\n',
  }, 'Two plugins.\n\nReports: #12');
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.match(originFile(p, 'refs/heads/main', 'plugins/kit/.claude-plugin/plugin.json'), /"version": "0\.2\.0"/);
  assert.match(originFile(p, 'refs/heads/main', 'plugins/panel/.claude-plugin/plugin.json'), /"version": "0\.0\.3"/);
});

test("a plugin's Codex manifest takes the version with its Claude manifest", () => {
  const p = releaseReady();
  for (const dir of ['.claude-plugin', '.codex-plugin']) mkdirSync(join(p.tree, 'plugins', 'kit', dir), { recursive: true });
  inTree(p.tree, {
    'plugins/kit/.claude-plugin/plugin.json': '{ "name": "kit", "version": "0.1.0" }\n',
    'plugins/kit/.codex-plugin/plugin.json': '{ "name": "kit", "version": "0.1.0", "skills": "./skills/" }\n',
  }, 'A plugin for both.\n\nReports: #12');
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.match(originFile(p, 'refs/heads/main', 'plugins/kit/.claude-plugin/plugin.json'), /"version": "0\.2\.0"/);
  assert.match(originFile(p, 'refs/heads/main', 'plugins/kit/.codex-plugin/plugin.json'), /"version": "0\.2\.0"/);
});

test('a release stops before anything is pushed when main holds work develop lacks', () => {
  const p = releaseReady();
  onMain(p, { 'hot.txt': 'a fix never merged back\n' }, 'A fix on main.\n\nReports: #30');
  p.git('push', '-q', 'origin', 'main');
  const before = originRef(p, 'refs/heads/develop');
  assert.throws(() => ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() }), /cannot fast-forward/);
  assert.equal(originRef(p, 'refs/heads/develop'), before);
});

test('with --as its pushes and the ship command run as the release role holder, through the push guard\'s hook', () => {
  const p = releaseReady();
  moveOver(p);
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  const runShell = shell();
  const done = ship(p.dir, p.data, { as: 'integrator-1', exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.equal(originRef(p, 'refs/tags/v0.2.0^{commit}'), originRef(p, 'refs/heads/main'));
  assert.equal(runShell.roles['npm run ship'], 'integrator-1', 'the ship command may push a live branch itself');
  assert.equal(runShell.roles['npm run live'], undefined, 'the live check is not given the role');
});

test('in a moved project it refuses anyone but the release role holder before anything moves; a dry run is not refused', () => {
  const p = releaseReady();
  moveOver(p);
  const mainBefore = originRef(p, 'refs/heads/main');
  const go = (as, more = {}) => ship(p.dir, p.data, { as, exec: ghFake(), runShell: shell(), runCheck: shell(), ...more });
  assert.throws(() => go(undefined), /run this with --as <id>/);
  assert.throws(() => go('architect-1'), /architect-1 does not hold the release role/);
  assert.throws(() => go('architect-1', { branch: 'fix/20-typo' }), /architect-1 does not hold the release role/);
  assert.equal(originRef(p, 'refs/heads/main'), mainBefore, 'nothing shipped');
  assert.equal(go(undefined, { dryRun: true }).version, 'v0.2.0');
});

test('a patch runs commands.patch, and its merge back into develop, as the release role holder', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  moveOver(p);
  const fix = piece(p, 'fix/20-typo', { base: 'main', issues: [20] });
  fix.git('push', '-q', '-u', 'origin', 'fix/20-typo');
  setState(p.data, 'o/n', 'fix/20-typo', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/20-typo', as: 'integrator-1', exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(runShell.roles['npm run patch'], 'integrator-1');
  assert.equal(originRef(p, 'refs/heads/main'), p.git('rev-parse', 'main'));
  assert.ok(run('git', ['merge-base', '--is-ancestor', 'refs/heads/main', 'refs/heads/develop'], { cwd: p.bare }) === '', 'main is merged back into develop');
});

test('split: a release ships from the Integrator\'s checkout, on no branch, and a patch merges back into develop there', () => {
  const p = releaseReady();
  moveOver(p);
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  const done = ship(p.dir, p.data, { as: 'integrator-1', exec: ghFake(), runShell: shell(), runCheck: shell() });
  const integrate = join(p.dir, '.claude', 'worktrees', 'integrate');
  assert.throws(() => run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: integrate }), 'the Integrator\'s checkout holds no branch');
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.match(originFile(p, 'refs/heads/develop', 'package.json'), /"version": "0.2.0"/);

  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  w.git('push', '-q', '-u', 'origin', 'fix/14-total');
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const patch = ship(p.dir, p.data, { branch: 'fix/14-total', as: 'integrator-1', exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(patch.version, 'v0.2.1');
  assert.deepEqual(patch.problems, []);
  assert.equal(originFile(p, 'refs/heads/develop', 'fix-14-total.txt'), 'fix/14-total', 'merged back into develop');
});
