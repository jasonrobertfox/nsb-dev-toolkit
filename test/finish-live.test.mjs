import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterMerge } from '../plugins/devkit/scripts/finish.mjs';
import { readWork } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { project } from './helpers.mjs';
import { LIVE, handed, liveProject, mergedByApp, onDevelop, originHas } from './finish-helpers.mjs';

const head = (dir) => run('git', ['rev-parse', 'HEAD'], { cwd: dir });

test('the live folder is fast-forwarded to develop after the merge', () => {
  const p = liveProject();
  const w = handed(p, 'feat/12-bills', { issues: [12] });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']) }).merged[0];
  assert.deepEqual(done.live, { folder: p.live, moved: true, why: null });
  assert.equal(head(p.live), originHas(p, 'refs/heads/develop'));
  assert.ok(existsSync(join(p.live, 'feat-12-bills.txt')));
});

test('the settings are read again from origin\'s develop after the merge, so a live folder set in this very merge is followed', () => {
  const p = liveProject({ liveFolder: null });
  const file = '.claude/dev-toolkit.json';
  const settings = JSON.parse(readFileSync(join(p.dir, file), 'utf8'));
  const w = handed(p, 'feat/12-bills', { issues: [12], files: { [file]: `${JSON.stringify({ ...settings, liveFolder: { path: LIVE } }, null, 2)}\n` } });
  const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']) }).merged[0];
  assert.deepEqual(done.live, { folder: p.live, moved: true, why: null });
  assert.equal(head(p.live), originHas(p, 'refs/heads/develop'));
});

for (const [name, spoil, why] of [
  ['uncommitted changes', (p) => writeFileSync(join(p.live, 'finished.txt'), 'changed by hand\n'), /uncommitted changes/],
  ['a commit of its own', (p) => {
    writeFileSync(join(p.live, 'local.txt'), 'local\n');
    run('git', ['add', 'local.txt'], { cwd: p.live });
    run('git', ['commit', '-q', '-m', 'Local'], { cwd: p.live });
  }, /cannot fast-forward/],
  ['no branch', (p) => run('git', ['checkout', '-q', '--detach'], { cwd: p.live }), /on no branch/],
]) {
  test(`a live folder with ${name} is left as it is, saying why, and the rest still happens`, () => {
    const p = liveProject();
    spoil(p);
    const before = head(p.live);
    const w = handed(p, 'feat/12-bills', { issues: [12] });
    const done = afterMerge(p.dir, p.data, { exec: mergedByApp(p, ['feat/12-bills']) }).merged[0];
    assert.ok(onDevelop(p, 'feat-12-bills.txt'));
    assert.equal(done.live.moved, false);
    assert.match(done.live.why, why);
    assert.equal(head(p.live), before);
    assert.deepEqual(readWork(p.data, 'o/n'), [], 'dropped from the board');
  });
}

test('a live folder on another branch, missing, or of another project is left, saying why; none named, no live result', () => {
  const other = liveProject({ liveBranch: 'other' });
  let w = handed(other, 'feat/12-bills', { issues: [12] });
  assert.match(afterMerge(other.dir, other.data, { exec: mergedByApp(other, ['feat/12-bills']) }).merged[0].live.why, /on other, not develop/);

  const missing = liveProject({ liveFolder: { path: 'no/such/folder' }, liveBranch: null });
  w = handed(missing, 'feat/12-bills', { issues: [12] });
  assert.deepEqual(afterMerge(missing.dir, missing.data, { exec: mergedByApp(missing, ['feat/12-bills']) }).merged[0].live,
    { folder: join(missing.root, 'no', 'such', 'folder'), moved: false, why: 'it is not there' });

  const stranger = project({ develop: false });
  const elsewhere = liveProject({ liveFolder: { path: stranger.dir }, liveBranch: null });
  w = handed(elsewhere, 'feat/12-bills', { issues: [12] });
  assert.match(afterMerge(elsewhere.dir, elsewhere.data, { exec: mergedByApp(elsewhere, ['feat/12-bills']) }).merged[0].live.why, /not a checkout of this project/);

  const none = liveProject({ liveFolder: null, liveBranch: null });
  w = handed(none, 'feat/12-bills', { issues: [12] });
  assert.equal(afterMerge(none.dir, none.data, { exec: mergedByApp(none, ['feat/12-bills']) }).merged[0].live, null);
});
