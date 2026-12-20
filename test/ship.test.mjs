import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check } from '../plugins/devkit/scripts/check.mjs';
import { rolloutShipped, ship } from '../plugins/devkit/scripts/ship.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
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

test('a project with no develop is sent to refresh.mjs --pr, with or without --branch, and nothing moves', () => {
  const p = project({ develop: false });
  const w = piece(p, 'feat/12-bills', { base: 'main', issues: [12] });
  run('git', ['push', '-q', '-u', 'origin', 'feat/12-bills'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  const main = originRef(p, 'refs/heads/main');
  for (const branch of [undefined, 'feat/12-bills']) {
    assert.throws(() => ship(p.dir, p.data, { branch, exec: ghFake(), runShell: shell(), runCheck: shell() }), /no develop branch: run refresh\.mjs --pr/);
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

test('with the push guard\'s hook in the clone, its pushes and the ship command carry DEVKIT_PUSH', () => {
  const p = releaseReady();
  install(p.dir);
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  const runShell = shell();
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.equal(originRef(p, 'refs/tags/v0.2.0^{commit}'), originRef(p, 'refs/heads/main'));
  assert.equal(runShell.pushes['npm run ship'], 'ship.mjs', 'the ship command may push a live branch itself');
  assert.equal(runShell.pushes['npm run live'], undefined, 'the live check is not given it');
});

test('shipping the toolkit rolls the release out to every project, from the shipped code; any other project has no rollout', () => {
  const plain = releaseReady();
  const none = [];
  const done = ship(plain.dir, plain.data, { exec: ghFake(), runShell: shell(), runCheck: shell(), rollout: (sha) => none.push(sha) && [] });
  assert.deepEqual(none, [], 'a project that is not the toolkit has no rollout');
  assert.deepEqual(done.rollout, []);

  const p = releaseReady();
  mkdirSync(join(p.tree, 'plugins', 'devkit', 'scripts'), { recursive: true });
  inTree(p.tree, { 'plugins/devkit/scripts/rollout.mjs': '// the rollout\n' }, 'The rollout.\n\nReports: #12');
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  const dry = ship(p.dir, p.data, { dryRun: true, exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.ok(dry.steps.includes('refresh every project on the toolkit from the shipped code (rollout.mjs), listing what stops'), dry.steps.join('\n'));
  const asked = [];
  const shipped = ship(p.dir, p.data, {
    exec: ghFake(), runShell: shell(), runCheck: shell(),
    rollout: (sha, top) => { asked.push([sha, top]); return ['Toolkit v0.2.0 rolled out to 1 project:', '  keep: already current']; },
  });
  assert.deepEqual(asked.map(([sha, top]) => [sha, top.split(/[\\/]/).pop()]), [[originRef(p, 'refs/heads/main'), p.dir.split(/[\\/]/).pop()]]);
  assert.deepEqual(shipped.rollout, ['Toolkit v0.2.0 rolled out to 1 project:', '  keep: already current']);
  assert.deepEqual(shipped.problems, []);
});

test("shipping the toolkit says when its main checkout, which every session loads, is not at the shipped commit", () => {
  const p = releaseReady();
  mkdirSync(join(p.tree, 'plugins', 'devkit', 'scripts'), { recursive: true });
  inTree(p.tree, { 'plugins/devkit/scripts/rollout.mjs': '// the rollout\n' }, 'The rollout.\n\nReports: #12');
  check(p.tree, { dataDir: p.data, runCommand: () => ({ ok: true }) });
  writeFileSync(join(p.dir, 'README.md'), 'an edit nobody committed\n');
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell(), rollout: () => [] });
  assert.ok(done.problems.some((x) => /main checkout .* is not at v0\.2\.0: every session still loads the toolkit it holds/.test(x)), done.problems.join('\n'));
});

test("the rollout runs the shipped commit's own rollout.mjs from a throwaway checkout, taken away after", () => {
  const p = releaseReady();
  mkdirSync(join(p.tree, 'plugins', 'devkit', 'scripts'), { recursive: true });
  inTree(p.tree, { 'plugins/devkit/scripts/rollout.mjs': "console.log('rolled out with', process.argv.slice(2).join(' '));\n" }, 'The rollout.\n\nReports: #12');
  const sha = run('git', ['rev-parse', 'HEAD'], { cwd: p.tree });
  const before = p.git('worktree', 'list');
  assert.deepEqual(rolloutShipped(sha, p.dir), ['rolled out with --pr']);
  assert.equal(p.git('worktree', 'list'), before);
  inTree(p.tree, { 'plugins/devkit/scripts/rollout.mjs': "console.error('no projects folder'); process.exit(1);\n" }, 'A broken rollout.\n\nReports: #12');
  assert.deepEqual(rolloutShipped(run('git', ['rev-parse', 'HEAD'], { cwd: p.tree }), p.dir), ['the rollout stopped: no projects folder']);
});
