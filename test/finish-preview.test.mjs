import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterLines, afterMerge } from '../plugins/devkit/scripts/finish.mjs';
import { drop, readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { project } from './helpers.mjs';
import { SCRIPT, handed, liveProject, mergedByApp, originHas } from './finish-helpers.mjs';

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
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']), runShell: p.runShell }).merged[0];
  assert.equal(done.live.moved, true);
  assert.deepEqual(p.ran, [{ command: RESTART, cwd: p.live }]);
  assert.deepEqual(done.preview, { command: RESTART, restarted: true });
  assert.deepEqual(done.problems, []);
});

test('a merge that changes nothing under livePreview.when, or a project with no livePreview, restarts nothing', () => {
  const p = previewProject();
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'docs/notes.md': 'notes\n' } });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']), runShell: p.runShell }).merged[0];
  assert.deepEqual(p.ran, []);
  assert.equal(done.preview, null);

  const plain = liveProject();
  const ran = [];
  const v = handed(plain, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n' } });
  assert.equal(afterMerge(plain.dir, plain.data, { exec: mergedByApp(plain, ['feat/12-bills']), runShell: (c) => ran.push(c) }).merged[0].preview, null);
  assert.deepEqual(ran, []);
});

test('a restart that fails is a problem line, never an error; a live folder left as it is is not restarted', () => {
  const p = previewProject(['package-lock.json'], { ok: false });
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'package-lock.json': '{}\n' } });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']), runShell: p.runShell }).merged[0];
  assert.deepEqual(done.preview, { command: RESTART, restarted: false });
  assert.ok(done.problems.some((x) => x === `the dev preview did not restart with ${RESTART} (exit 1): restart it by hand in ${p.live}`), done.problems.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), []);

  const left = previewProject();
  writeFileSync(join(left.live, 'finished.txt'), 'changed by hand\n');
  const v = handed(left, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n' } });
  const kept = afterMerge(left.dir, left.data, { exec: mergedByApp(left, ['feat/12-bills']), runShell: left.runShell }).merged[0];
  assert.equal(kept.live.moved, false);
  assert.deepEqual(left.ran, []);
  assert.equal(kept.preview, null);
});

/** The settings file with `livePreview.restart` set to `command`, as a piece's own change. */
function settingsWith(p, command) {
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(run('git', ['show', `origin/develop:${file}`], { cwd: p.dir }));
  return { [file]: `${JSON.stringify({ ...settings, livePreview: { ...settings.livePreview, restart: command } }, null, 2)}\n` };
}

const HELD = 'The dev preview is not restarted: liveFolder or livePreview in .claude/dev-toolkit.json changed since the live folder '
  + 'last moved, or could not be read, so nothing it names is run. Check the setting, then restart the preview by hand.';

test('a merge that changes livePreview runs nothing it names, nor the old command, and says so', () => {
  const p = previewProject();
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n', ...settingsWith(p, 'calc.exe') } });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']), runShell: p.runShell }).merged[0];
  assert.equal(done.live.moved, true);
  assert.deepEqual(p.ran, []);
  assert.deepEqual(done.preview, { command: RESTART, restarted: false, held: true });
  assert.deepEqual(done.problems, []);
});

// After the app's Merge button: finish.mjs --after-merge

/**
 * Merge `branch` into origin's develop as GitHub's Merge button does, and
 * answer gh as GitHub would then: its pull request #7 merged, its files the
 * branch's. `open` lists branches whose pull request is still open.
 */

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

test('an issue the pull request is only part of is not labelled finished, though its branch is named for it', () => {
  const p = liveProject();
  handed(p, 'feat/12-bills', { issues: [12] });
  const exec = mergedByApp(p, ['feat/12-bills'], { body: 'Part of: #12\nReports: #15\n' });
  const done = afterMerge(p.dir, p.data, { exec });
  assert.deepEqual(done.merged.map((m) => m.issues), [[15]]);
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue edit 12')), false, exec.calls.join('\n'));
  assert.deepEqual(readWork(p.data, 'o/n'), [], 'the piece still leaves the board');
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

test('--after-merge runs nothing a merged change to livePreview names, for that piece or any merged with it', () => {
  const p = previewProject();
  handed(p, 'feat/12-bills', { issues: [12], files: settingsWith(p, 'calc.exe') });
  handed(p, 'feat/13-due', { issues: [13], files: { 'server/due.mjs': 'x\n' } });
  // the stand-in Merge button makes each merge its branch's tree, so the change to the settings merges last
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/13-due', 'feat/12-bills']), runShell: p.runShell });
  assert.deepEqual(p.ran, []);
  assert.deepEqual(done.merged.map((m) => m.preview), [{ command: RESTART, restarted: false, held: true }, { command: RESTART, restarted: false, held: true }]);
  // the next merge runs the setting as it now stands, merged and seen
  handed(p, 'feat/14-sum', { issues: [14], files: { 'server/sum.mjs': 'x\n' } });
  afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/14-sum']), runShell: p.runShell });
  assert.deepEqual(p.ran.map((r) => r.command), ['calc.exe']);
});

test('--after-merge holds the restart for a change to livePreview merged by a pull request not on the board', () => {
  const p = previewProject();
  // a pull request no session handed over, merged straight into develop
  const tree = join(p.root, '.claude', 'worktrees', 'outside');
  p.git('worktree', 'add', '-q', '-b', 'chore/90-x', tree, 'origin/develop');
  writeFileSync(join(tree, '.claude/dev-toolkit.json'), Object.values(settingsWith(p, 'calc.exe'))[0]);
  run('git', ['commit', '-q', '-am', 'The preview restarts.\n\nReports: #90'], { cwd: tree });
  run('git', ['push', '-q', 'origin', 'HEAD:develop'], { cwd: tree });
  p.git('worktree', 'remove', '--force', tree);
  handed(p, 'feat/12-bills', { issues: [12], files: { 'server/api.mjs': 'x\n' } });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']), runShell: p.runShell });
  assert.deepEqual(p.ran, []);
  assert.deepEqual(done.merged[0].preview, { command: RESTART, restarted: false, held: true });
});

test('what finish.mjs prints says a held restart in its own words', () => {
  const lines = afterLines({ issues: [12], live: { folder: 'x', moved: true }, preview: { command: RESTART, restarted: false, held: true } });
  assert.ok(lines.includes(HELD), lines.join('\n'));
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
  assert.match(`${cli.stdout}${cli.stderr}`, /No pull request merged since the last run\.|could not read the merged pull requests of o\/n, so nothing was done/);
  const both = spawnSync(process.execPath, [SCRIPT, '7', '--after-merge', '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
  assert.equal(both.status, 1);
  assert.match(both.stderr, /"7" is not an option: finish.mjs runs only --after-merge/);
});

test('a pull request merged with no board entry gets its after-steps once; the first run only marks where it starts (#119)', () => {
  const p = liveProject();
  assert.deepEqual(afterMerge(p.dir, p.data, { exec: mergedByApp(p, []) }).merged, [], 'the first run marks the time');
  handed(p, 'feat/21-notes', { issues: [21] });
  drop(p.data, 'o/n', 'feat/21-notes');
  const exec = mergedByApp(p, ['feat/21-notes']);
  const done = afterMerge(p.dir, p.data, { exec });
  assert.deepEqual(done.merged.map((m) => [m.branch, m.issues]), [['feat/21-notes', [21]]]);
  assert.deepEqual(done.merged[0].live, { folder: p.live, moved: true, why: null });
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 21 --repo o/n --add-label finished')), exec.calls.join('\n'));
  const again = mergedByApp(p, [], { open: [] });
  assert.deepEqual(afterMerge(p.dir, p.data, { exec: again }).merged, [], 'a second run does nothing');
});

test('a pull request merged before the mark is not replayed, and one into another branch is left (#119)', () => {
  const p = liveProject();
  afterMerge(p.dir, p.data, { exec: mergedByApp(p, []) });
  handed(p, 'feat/22-old', { issues: [22] });
  drop(p.data, 'o/n', 'feat/22-old');
  assert.deepEqual(afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/22-old'], { mergedAt: '2020-01-01T00:00:00Z' }) }).merged, []);
});
