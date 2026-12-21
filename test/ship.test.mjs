import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { fakeExec, ghFake, piece, project } from './helpers.mjs';
import { inTree, onMain, originFile, originRef, patchReady, releaseReady, shell } from './ship-helpers.mjs';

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
  assert.ok(exec.calls.includes('gh api repos/o/n/milestones --jq .[] | [.number, .title] | @tsv --paginate'), 'its milestone is looked for, on every page');
  // The version commit keeps the commit message's form: it reports the issues it ships.
  assert.equal(run('git', ['log', '-1', '--format=%B', 'refs/heads/main'], { cwd: p.bare }).trim(), 'The version is 0.2.0.\n\nReports: #1, #12');
});

test('the release\'s milestone is closed, in every project', () => {
  const p = releaseReady();
  const gh = fakeExec({ 'gh api repos/o/n/milestones --jq': '4\tv0.2.0\n5\tv0.3.0', gh: '' });
  const exec = (cmd, args, opts) => (cmd === 'gh' ? gh(cmd, args, opts) : run(cmd, args, opts));
  ship(p.dir, p.data, { exec, runShell: shell(), runCheck: shell() });
  assert.ok(gh.calls.includes('gh api -X PATCH repos/o/n/milestones/4 -f state=closed'), gh.calls.join('\n'));
});

test('a project with no develop is told to make develop, with or without --branch, and nothing moves', () => {
  const p = project({ develop: false });
  const w = piece(p, 'feat/12-bills', { base: 'main', issues: [12] });
  run('git', ['push', '-q', '-u', 'origin', 'feat/12-bills'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  const main = originRef(p, 'refs/heads/main');
  for (const branch of [undefined, 'feat/12-bills']) {
    assert.throws(() => ship(p.dir, p.data, { branch, exec: ghFake(), runShell: shell(), runCheck: shell() }), /no develop branch: make one on origin from main/);
  }
  assert.equal(originRef(p, 'refs/heads/main'), main);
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

test('a release ships the version Jason names, and closes the milestone of that name', () => {
  const p = releaseReady();
  const main = originRef(p, 'refs/heads/main');
  const dry = ship(p.dir, p.data, { version: 'v1.0.0', dryRun: true, exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(dry.version, 'v1.0.0');
  assert.ok(dry.steps.includes('close the milestone v1.0.0'), dry.steps.join('\n'));
  assert.equal(originRef(p, 'refs/heads/main'), main, 'the dry run moves nothing');

  const exec = ghFake({ gh: '', 'gh api repos/o/n/milestones --jq': '7\tv1.0.0\n8\tv1.1.0' });
  const done = ship(p.dir, p.data, { version: '1.0.0', exec, runShell: shell(), runCheck: shell() });
  assert.equal(done.version, 'v1.0.0', 'a version without its v takes one');
  assert.equal(originRef(p, 'refs/tags/v1.0.0^{commit}'), originRef(p, 'refs/heads/main'));
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
  assert.match(originFile(p, 'refs/heads/main', 'package.json'), /"version": "1.0.0"/);
  assert.ok(exec.calls.includes('gh api -X PATCH repos/o/n/milestones/7 -f state=closed'), exec.calls.join('\n'));
  assert.ok(!exec.calls.includes('gh api -X PATCH repos/o/n/milestones/8 -f state=closed'));
});

test('a patch with a named version needs no earlier tag', () => {
  const p = patchReady();
  run('git', ['push', '-q', 'origin', ':refs/tags/v0.1.0'], { cwd: p.dir, ...asToolkitPush('ship.mjs') });
  const dry = ship(p.dir, p.data, { branch: p.branch, version: 'v0.1.1', dryRun: true, exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(dry.version, 'v0.1.1');
});

test('a named version that is not vX.Y.Z, or is already tagged on origin, stops before anything moves', () => {
  const p = releaseReady();
  const main = originRef(p, 'refs/heads/main');
  assert.throws(() => ship(p.dir, p.data, { version: 'v1.0', exec: ghFake(), runShell: shell(), runCheck: shell() }),
    /^Error: v1\.0 is not a version: name it as vX\.Y\.Z$/);
  assert.throws(() => ship(p.dir, p.data, { version: 'v0.1.0', exec: ghFake(), runShell: shell(), runCheck: shell() }),
    /^Error: v0\.1\.0 is already tagged on origin: name another version$/);
  assert.equal(originRef(p, 'refs/heads/main'), main);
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

test('the ship\'s pushes and its ship command carry DEVKIT_PUSH, for clones that still hold the old push hook', () => {
  const p = releaseReady();
  const runShell = shell();
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.equal(originRef(p, 'refs/tags/v0.2.0^{commit}'), originRef(p, 'refs/heads/main'));
  assert.equal(runShell.pushes['npm run ship'], 'ship.mjs', 'the ship command may push a live branch itself');
  assert.equal(runShell.pushes['npm run live'], undefined, 'the live check is not given it');
});

test("shipping the toolkit says when its main checkout, which every session loads, is not at the shipped commit", () => {
  const p = releaseReady();
  mkdirSync(join(p.tree, 'plugins', 'devkit', '.claude-plugin'), { recursive: true });
  inTree(p.tree, { 'plugins/devkit/.claude-plugin/plugin.json': '{}\n' }, 'The plugin.\n\nReports: #12');
  writeFileSync(join(p.dir, 'README.md'), 'an edit nobody committed\n');
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.ok(done.problems.some((x) => /main checkout .* is not at v0\.2\.0: every session still loads the toolkit it holds/.test(x)), done.problems.join('\n'));
});

test('a release runs the full check first, and a failure stops it before anything moves', () => {
  const p = releaseReady();
  inTree(p.tree, { 'due.txt': 'due\n' }, 'The due date.\n\nReports: #13');
  const main = originRef(p, 'refs/heads/main');
  const failing = shell({ 'npm test': false });
  assert.throws(() => ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: failing }), /full check, npm test, failed: nothing was pushed/);
  assert.deepEqual(failing.calls, ['npm test']);
  assert.equal(originRef(p, 'refs/heads/main'), main);
});

test('--no-check skips the full check: a judgment for an internal tool, named in the dry run', () => {
  const p = releaseReady();
  const runCheck = shell();
  const dry = ship(p.dir, p.data, { noCheck: true, dryRun: true, exec: ghFake(), runShell: shell(), runCheck });
  assert.ok(dry.steps.includes('skip the full check, npm test (--no-check)'), dry.steps.join('\n'));
  const done = ship(p.dir, p.data, { noCheck: true, exec: ghFake(), runShell: shell(), runCheck });
  assert.equal(done.version, 'v0.2.0');
  assert.deepEqual(runCheck.calls, []);
});

test('a release whose commits name no issue still ships: broad work on develop is versioned like any other (#123)', () => {
  const p = releaseReady();
  inTree(p.tree, { 'tidy.txt': 'tidy\n' }, 'The layout is tidied.');
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), originRef(p, 'refs/heads/main'));
});

test('with nothing new since the last version, the ship stops before it touches a file (#123)', () => {
  const p = releaseReady();
  ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  const runCheck = shell();
  assert.throws(() => ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck }), /nothing has changed since v0\.2\.0[^\n]*nothing was pushed/);
  assert.equal(run('git', ['status', '--porcelain'], { cwd: p.tree }), '', 'no half-written version left behind');
  assert.deepEqual(runCheck.calls, [], 'nor a check run for nothing');
});
