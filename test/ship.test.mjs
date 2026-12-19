import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { check } from '../plugins/devkit/scripts/check.mjs';
import { develop } from '../plugins/devkit/scripts/develop.mjs';
import { ship } from '../plugins/devkit/scripts/ship.mjs';
import { readWork, setState } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { install } from '../plugins/devkit/scripts/git-hook.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { commitOn, fakeExec, ghFake, piece, project } from './helpers.mjs';

/** A stand-in for the check and the project's shell commands, answering per command; every call recorded. */
function shell(answers = {}) {
  const calls = [];
  /** For each command, the DEVKIT_PUSH it was run with, if any. */
  const pushes = {};
  const runShell = (command, cwd, opts) => {
    calls.push(command);
    pushes[command] = opts?.env?.DEVKIT_PUSH;
    return { ok: answers[command] ?? true };
  };
  runShell.calls = calls;
  runShell.pushes = pushes;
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

/** Commit `files` in the release checkout, on no branch, and push them to origin's develop. */
function inTree(tree, files, message) {
  for (const [file, text] of Object.entries(files)) writeFileSync(join(tree, file), text);
  run('git', ['add', '-A'], { cwd: tree });
  run('git', ['commit', '-q', '-m', message], { cwd: tree });
  run('git', ['push', '-q', 'origin', 'HEAD:refs/heads/develop'], { cwd: tree });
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
  const tree = develop(p.dir).worktree;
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
  assert.ok(exec.calls.includes('gh api repos/o/n/milestones --jq .[] | [.number, .title] | @tsv'), 'its milestone is looked for');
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

test('a patch ships from main and is merged back into develop and checked', () => {
  const p = releaseReady();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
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

test("a patch's draft pull request is closed after deployment unless GitHub marked it merged", () => {
  const p = releaseReady();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const exec = ghFake({ gh: '', 'gh pr list': JSON.stringify([{ number: 9 }]) });
  ship(p.dir, p.data, { branch: 'fix/14-total', exec, runShell: shell(), runCheck: shell() });
  assert.ok(exec.calls.includes('gh pr list --repo o/n --head fix/14-total --base main --state open --json number'), exec.calls.join('\n'));
  assert.ok(exec.calls.includes('gh pr close 9 --repo o/n --comment Shipped in v0.1.1.'), exec.calls.join('\n'));

  const q = releaseReady();
  const v = piece(q, 'fix/15-tax', { base: 'main', issues: [15] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/15-tax'], { cwd: v.tree, ...asToolkitPush('hand-over.mjs') });
  const merged = ghFake({ gh: '', 'gh pr list': '[]' });
  ship(q.dir, q.data, { branch: 'fix/15-tax', exec: merged, runShell: shell(), runCheck: shell() });
  assert.equal(merged.calls.some((c) => c.startsWith('gh pr close')), false, 'GitHub marked it merged: nothing to close');
});

test('a patch runs commands.patch where the project names one, else commands.ship', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell, runCheck: shell() });
  assert.deepEqual(runShell.calls, ['npm run patch']);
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

test('live gets the pushed version commit and deployment branch without push permission', () => {
  const p = releaseReady({ extra: { branches: { develop: 'develop', production: 'production' } } });
  const runShell = (command, cwd, opts) => {
    if (command === 'npm run live') {
      assert.equal(opts?.env?.DEVKIT_SHIP_SHA, originRef(p, 'refs/heads/main'));
      assert.equal(opts.env.DEVKIT_SHIP_BRANCH, 'production');
      assert.equal(opts.env.DEVKIT_PUSH, undefined);
      const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH');
      assert.equal(opts.env[path], process.env[path]);
      assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
    }
    return { ok: true };
  };
  ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
});

test('a failing commands.live stops before the tag, release and closures', () => {
  const p = releaseReady();
  const exec = ghFake();
  assert.throws(() => ship(p.dir, p.data, { exec, runShell: shell({ 'npm run live': false }), runCheck: shell() }),
    /npm run live.*nothing.*tagged.*published.*closed/i);
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
  assert.deepEqual(exec.calls, []);
});

function patchReady(files) {
  const p = releaseReady({ extra: { commands: { check: 'npm test', patch: 'npm run patch', live: 'npm run live' } } });
  const branch = 'fix/14-total';
  const w = piece(p, branch, { base: 'main', issues: [14], files });
  run('git', ['push', '-q', '-u', 'origin', branch], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', branch, 'handed-over');
  return { ...p, branch };
}

test('a failed patch deploy leaves its pull request, branch, issues and milestone alone', () => {
  const p = patchReady();
  const exec = ghFake({ gh: '', 'gh pr list': '[{"number":9}]' });
  const runShell = shell({ 'npm run live': false });
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec, runShell, runCheck: shell() }), /npm run live/);
  assert.deepEqual(runShell.calls, ['npm run patch', 'npm run live']);
  assert.deepEqual(exec.calls, []);
  assert.ok(originRef(p, 'refs/heads/fix/14-total'));
  assert.equal(originRef(p, 'refs/tags/v0.1.1'), null);
});

test('a fresh patch checkout installs locked dependencies before its check', () => {
  const p = patchReady({ 'package-lock.json': '{}\n' });
  const calls = [];
  const record = (command, cwd, opts) => {
    calls.push({ command, cwd: realpathSync.native(cwd), push: opts?.env?.DEVKIT_PUSH });
    return { ok: true };
  };
  ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell: record, runCheck: record });
  assert.deepEqual(calls.slice(0, 2).map((c) => c.command), ['npm ci', 'npm test']);
  assert.equal(calls[0].cwd, calls[1].cwd);
  assert.equal(calls[0].push, undefined);
});

test('a failed patch install stops before a check or a push', () => {
  const p = patchReady({ 'package-lock.json': '{}\n' });
  const before = originRef(p, 'refs/heads/main');
  const runCheck = shell();
  const runShell = shell({ 'npm ci': false });
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck }), /npm ci.*nothing was pushed/);
  assert.deepEqual(runCheck.calls, []);
  assert.equal(originRef(p, 'refs/heads/main'), before);
});

for (const kind of ['release', 'patch']) {
  test(`a ${kind} ships in a clean worktree when main has staged and unstaged edits to the version file`, () => {
    const p = kind === 'patch' ? patchReady() : releaseReady();
    const file = join(p.dir, 'package.json');
    const head = p.git('rev-parse', 'HEAD');
    writeFileSync(file, '{"name":"staged"}\n');
    p.git('add', '--', 'package.json');
    writeFileSync(file, '{"name":"local"}\n');
    const status = p.git('status', '--porcelain');
    const calls = [];
    const runShell = (command, cwd, opts) => {
      const sha = originRef(p, 'refs/heads/main');
      assert.equal(dirname(realpathSync.native(cwd)), realpathSync.native(join(p.dir, '.claude', 'worktrees')));
      assert.equal(run('git', ['rev-parse', 'HEAD'], { cwd }), sha);
      assert.equal(run('git', ['status', '--porcelain'], { cwd }), '');
      if (command === 'npm run live') {
        assert.equal(opts.env.DEVKIT_SHIP_SHA, sha);
        assert.equal(opts.env.DEVKIT_SHIP_BRANCH, 'main');
        assert.equal(opts.env.DEVKIT_PUSH, undefined);
      } else assert.equal(opts.env.DEVKIT_PUSH, 'ship.mjs');
      calls.push(command);
      return { ok: true };
    };
    const done = ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck: shell() });
    assert.deepEqual(calls, [kind === 'patch' ? 'npm run patch' : 'npm run ship', 'npm run live']);
    assert.deepEqual(done.problems, []);
    assert.equal(originRef(p, `refs/tags/${done.version}`), originRef(p, 'refs/heads/main'));
    assert.equal(JSON.parse(originFile(p, 'refs/heads/main', 'package.json')).version, done.version.slice(1));
    assert.equal(p.git('rev-parse', 'HEAD'), head);
    assert.equal(p.git('status', '--porcelain'), status);
    assert.equal(p.git('show', ':package.json'), '{"name":"staged"}');
    assert.equal(readFileSync(file, 'utf8'), '{"name":"local"}\n');
  });
}

test('untracked files keep a patch out of main and its temporary checkout is removed after failure', () => {
  const p = patchReady();
  writeFileSync(join(p.dir, 'draft.txt'), 'local only');
  let folder;
  const runShell = (command, cwd) => {
    assert.equal(command, 'npm run patch');
    folder = cwd;
    assert.equal(existsSync(join(cwd, 'draft.txt')), false);
    writeFileSync(join(cwd, 'failed-build.log'), 'output from the failed patch');
    return { ok: false };
  };
  assert.throws(() => ship(p.dir, p.data, { branch: p.branch, exec: ghFake(), runShell, runCheck: shell() }),
    /npm run patch failed.*nothing was tagged/);
  assert.equal(existsSync(folder), false);
  assert.equal(readFileSync(join(p.dir, 'draft.txt'), 'utf8'), 'local only');
});

test('local settings cannot turn off live or substitute a different ship command', () => {
  const p = releaseReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  const local = JSON.parse(readFileSync(file, 'utf8'));
  local.commands = { check: 'npm test', ship: 'local only', live: null };
  writeFileSync(file, JSON.stringify(local));
  const runShell = shell({ 'npm run live': false });
  const exec = ghFake();
  assert.throws(() => ship(p.dir, p.data, { exec, runShell, runCheck: shell() }), /npm run live/);
  assert.deepEqual(runShell.calls, ['npm run ship', 'npm run live']);
  assert.equal(originRef(p, 'refs/tags/v0.2.0'), null);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(local));
});

test('the dry run and ship use the live check introduced by the release', () => {
  const p = releaseReady();
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(readFileSync(join(p.tree, file), 'utf8'));
  settings.commands.live = 'node tools/live.mjs workflow deploy.yml';
  inTree(p.tree, { [file]: JSON.stringify(settings) }, 'The deploy checks its commit.\n\nReports: #12');
  const runShell = shell();
  const opts = { exec: ghFake(), runShell, runCheck: shell() };
  const plan = ship(p.dir, p.data, { ...opts, dryRun: true });
  assert.ok(plan.steps.some((step) => step.includes('workflow deploy.yml')));
  ship(p.dir, p.data, opts);
  assert.deepEqual(runShell.calls, ['npm run ship', settings.commands.live]);
});

test('an unfinished local edit to the settings file does not prevent a release', () => {
  const p = releaseReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  writeFileSync(file, '{"commands":');
  const runShell = shell();
  ship(p.dir, p.data, { exec: ghFake(), runShell, runCheck: shell() });
  assert.deepEqual(runShell.calls, ['npm run ship', 'npm run live']);
  assert.equal(readFileSync(file, 'utf8'), '{"commands":');
});

test('patch notes and cleanup stay with the committed repository when main names another one locally', () => {
  const p = patchReady();
  const file = join(p.dir, '.claude', 'dev-toolkit.json');
  const local = JSON.parse(readFileSync(file, 'utf8'));
  local.repo = 'elsewhere/local';
  writeFileSync(file, JSON.stringify(local));
  const exec = ghFake();
  const done = ship(p.dir, p.data, { branch: p.branch, exec, runShell: shell(), runCheck: shell() });
  assert.deepEqual(done.problems, []);
  assert.ok(exec.calls.some((call) => call.startsWith('gh issue view 14 --repo o/n ')), exec.calls.join('\n'));
  assert.ok(exec.calls.every((call) => !call.includes('elsewhere/local')));
  assert.deepEqual(readWork(p.data, 'o/n'), []);
  assert.equal(originRef(p, 'refs/heads/fix/14-total'), null);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(local));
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

test('a patch runs commands.patch, and its merge back into develop, carrying DEVKIT_PUSH', () => {
  const p = releaseReady({ extra: { commands: { check: 'npm test', ship: 'npm run ship', patch: 'npm run patch' } } });
  install(p.dir);
  const fix = piece(p, 'fix/20-typo', { base: 'main', issues: [20] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/20-typo'], { cwd: fix.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/20-typo', 'handed-over');
  const runShell = shell();
  ship(p.dir, p.data, { branch: 'fix/20-typo', exec: ghFake(), runShell, runCheck: shell() });
  assert.equal(runShell.pushes['npm run patch'], 'ship.mjs');
  assert.equal(originRef(p, 'refs/heads/main'), p.git('rev-parse', 'main'));
  assert.ok(run('git', ['merge-base', '--is-ancestor', 'refs/heads/main', 'refs/heads/develop'], { cwd: p.bare }) === '', 'main is merged back into develop');
});

test('a release ships from the release checkout, on no branch, and a patch merges back into develop there', () => {
  const p = releaseReady();
  install(p.dir);
  const done = ship(p.dir, p.data, { exec: ghFake(), runShell: shell(), runCheck: shell() });
  const release = join(p.dir, '.claude', 'worktrees', 'release');
  assert.throws(() => run('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: release }), 'the release checkout holds no branch');
  assert.equal(done.version, 'v0.2.0');
  assert.equal(originRef(p, 'refs/heads/main'), originRef(p, 'refs/heads/develop'), 'main is develop');
  assert.match(originFile(p, 'refs/heads/develop', 'package.json'), /"version": "0.2.0"/);

  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  run('git', ['push', '-q', '-u', 'origin', 'fix/14-total'], { cwd: w.tree, ...asToolkitPush('hand-over.mjs') });
  setState(p.data, 'o/n', 'fix/14-total', 'handed-over');
  const patch = ship(p.dir, p.data, { branch: 'fix/14-total', exec: ghFake(), runShell: shell(), runCheck: shell() });
  assert.equal(patch.version, 'v0.2.1');
  assert.deepEqual(patch.problems, []);
  assert.equal(originFile(p, 'refs/heads/develop', 'fix-14-total.txt'), 'fix/14-total', 'merged back into develop');
});
