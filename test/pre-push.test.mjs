import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { judge, pushedBranches, settingsCopies } from '../plugins/devkit/hooks/pre-push.mjs';
import { asToolkitPush } from '../plugins/devkit/scripts/lib/protected-push.mjs';
import { developAhead, project } from './helpers.mjs';

const ZERO = '0'.repeat(40);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
/** git's ref lines on a pre-push hook's stdin: each remote ref pushed to, as an update. */
const lines = (...remoteRefs) => remoteRefs.map((ref) => `refs/heads/x ${A} ${ref} ${B}`).join('\n');
const deleting = (ref) => `(delete) ${ZERO} ${ref} ${B}`;

const split = { project: 'Portal', repo: 'o/n', branches: { develop: 'develop' } };

test('the hook imports nothing from the toolkit: it is copied into a hooks folder and runs from there', () => {
  const text = readFileSync(new URL('../plugins/devkit/hooks/pre-push.mjs', import.meta.url), 'utf8');
  const imports = [...text.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const from of imports) assert.match(from, /^node:/);
});

test('pushedBranches reads the remote branches from git\'s ref lines, tags left out', () => {
  const text = [lines('refs/heads/main', 'refs/tags/v1.0.0'), deleting('refs/heads/feat/1-x'), ''].join('\n');
  assert.deepEqual(pushedBranches(text), ['main', 'feat/1-x']);
  assert.deepEqual(pushedBranches(''), []);
});

test('a tag and a branch that is no piece pass; a piece branch, pushed or deleted, goes only through the toolkit\'s scripts', () => {
  for (const refs of [lines('refs/tags/v1.2.0'), lines('refs/heads/spike'), deleting('refs/heads/wip/x')]) {
    assert.deepEqual(judge({ refs, copies: [split], env: {} }), { allow: true });
  }
  for (const refs of [lines('refs/heads/feat/12-due'), lines('refs/heads/fix/14-total'), lines('refs/heads/chore/9-tidy'), deleting('refs/heads/feat/12-due')]) {
    const verdict = judge({ refs, copies: [split], env: {} });
    assert.equal(verdict.allow, false, refs);
    assert.match(verdict.reason, /push(es)? through \/devkit:hand-over/);
    assert.match(verdict.reason, /never set DEVKIT_PUSH by hand/i);
    assert.deepEqual(judge({ refs, copies: [split], env: asToolkitPush('hand-over.mjs').env }), { allow: true });
  }
  assert.deepEqual(judge({ refs: lines('refs/heads/feat/12-due'), copies: [null], env: {} }), { allow: true }, 'a clone not on the toolkit');
});

test('main, develop and production are refused without DEVKIT_PUSH, saying finish.mjs merges, on the Merge it button, and ship.mjs releases', () => {
  for (const branch of ['main', 'develop', 'production']) {
    const verdict = judge({ refs: lines(`refs/heads/${branch}`), copies: [split], env: {} });
    assert.equal(verdict.allow, false, branch);
    assert.match(verdict.reason, new RegExp(`\\b${branch}\\b`));
    assert.match(verdict.reason, /pull request with the "Merge it" button its session offers, or Jason's "merge it": finish\.mjs merges it/);
    assert.match(verdict.reason, /ship\.mjs/);
    assert.match(verdict.reason, /never set DEVKIT_PUSH by hand/i);
    assert.match(verdict.reason, /--no-verify/);
    assert.doesNotMatch(verdict.reason, /release role|--as/);
  }
});

test('a push carrying DEVKIT_PUSH, as the toolkit\'s scripts set it, passes; an empty one, or the old DEVKIT_ROLE, does not', () => {
  const refs = lines('refs/heads/develop');
  assert.deepEqual(judge({ refs, copies: [split], env: asToolkitPush('ship.mjs').env }), { allow: true });
  assert.equal(asToolkitPush('ship.mjs').env.DEVKIT_PUSH, 'ship.mjs');
  // Windows may spell it Path. A plain copy of process.env is case-sensitive.
  const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH');
  assert.ok(path);
  assert.equal(asToolkitPush('ship.mjs').env[path], process.env[path], 'the rest of the environment is kept');
  assert.equal(judge({ refs, copies: [split], env: { DEVKIT_PUSH: '' } }).allow, false);
  assert.equal(judge({ refs, copies: [split], env: { DEVKIT_ROLE: 'integrator-1' } }).allow, false);
});

test('a clone with no settings passes every push', () => {
  const refs = lines('refs/heads/main', 'refs/heads/develop');
  for (const copies of [[], [null], [null, null, null]]) {
    assert.deepEqual(judge({ refs, copies, env: {} }), { allow: true });
  }
});

test('any copy of the settings guards: the main checkout\'s or origin\'s develop\'s when the folder has none', () => {
  const refs = lines('refs/heads/main');
  assert.equal(judge({ refs, copies: [null, split], env: {} }).allow, false);
  assert.equal(judge({ refs, copies: [null, null, split], env: {} }).allow, false);
});

test('a deletion of main is a push to main', () => {
  assert.equal(judge({ refs: deleting('refs/heads/main'), copies: [split], env: {} }).allow, false);
});

test('a live branch named in the settings is guarded as well as the usual names', () => {
  const trunk = { ...split, branches: { main: 'trunk', develop: 'integration', production: 'live' } };
  for (const branch of ['trunk', 'integration', 'live', 'main']) {
    assert.equal(judge({ refs: lines(`refs/heads/${branch}`), copies: [trunk], env: {} }).allow, false, branch);
  }
  assert.equal(judge({ refs: lines('refs/heads/spike'), copies: [trunk], env: {} }).allow, true);
});

test('settingsCopies reads the folder\'s own, the main checkout\'s from a worktree, and origin\'s develop\'s', () => {
  const p = project();
  const settingsFile = join(p.dir, '.claude', 'dev-toolkit.json');
  const own = JSON.parse(readFileSync(settingsFile, 'utf8'));
  assert.equal(settingsCopies(p.dir)[0].repo, 'o/n');

  // A worktree: its own copy, and the main checkout's (changed there, uncommitted).
  p.git('worktree', 'add', '-q', '-b', 'feat/2-old', join(p.dir, '.claude', 'worktrees', 'old'), 'main');
  writeFileSync(settingsFile, JSON.stringify({ ...own, project: 'Portal, main checkout' }));
  const fromWorktree = settingsCopies(join(p.dir, '.claude', 'worktrees', 'old'));
  assert.equal(fromWorktree[0].project, 'Portal');
  assert.equal(fromWorktree[1].project, 'Portal, main checkout');

  // A change committed on develop only: origin's develop's copy.
  const q = project({ develop: false });
  developAhead(q, { '.claude/dev-toolkit.json': { ...own, project: 'Portal on develop' } }, { push: true });
  assert.equal(settingsCopies(q.dir)[2].project, 'Portal on develop');
});

test('settingsCopies skips a copy that cannot be read', () => {
  const p = project();
  writeFileSync(join(p.dir, '.claude', 'dev-toolkit.json'), '{ not json');
  assert.doesNotThrow(() => settingsCopies(p.dir));
  assert.equal(settingsCopies(p.dir)[0], null);
});
