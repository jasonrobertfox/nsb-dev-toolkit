import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { judge, pushedBranches, settingsCopies } from '../plugins/devkit/hooks/pre-push.mjs';
import { takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { developAhead, project } from './helpers.mjs';

const ZERO = '0'.repeat(40);
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
/** git's ref lines on a pre-push hook's stdin: each remote ref pushed to, as an update. */
const lines = (...remoteRefs) => remoteRefs.map((ref) => `refs/heads/x ${A} ${ref} ${B}`).join('\n');
const deleting = (ref) => `(delete) ${ZERO} ${ref} ${B}`;

const split = { project: 'Portal', repo: 'o/n', roles: 'split', branches: { develop: 'develop' } };
const holder = { sessionId: 'integrator-1', title: 'ABC Integrator · v1.2.0' };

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

test('a feature branch, a tag and a deleted feature branch pass, with no settings and no role read', () => {
  for (const refs of [lines('refs/heads/feat/12-due'), lines('refs/tags/v1.2.0'), deleting('refs/heads/feat/12-due')]) {
    assert.deepEqual(judge({ refs, copies: [split], role: null, env: {} }), { allow: true });
  }
});

test('main, develop and production are refused without DEVKIT_ROLE, naming the holder', () => {
  for (const branch of ['main', 'develop', 'production']) {
    const verdict = judge({ refs: lines(`refs/heads/${branch}`), copies: [split], role: holder, env: {} });
    assert.equal(verdict.allow, false, branch);
    assert.match(verdict.reason, new RegExp(`\\b${branch}\\b`));
    assert.match(verdict.reason, /ABC Integrator · v1\.2\.0/);
    assert.match(verdict.reason, /--as/);
  }
});

test('a DEVKIT_ROLE that is not the holder\'s is refused; the holder\'s passes', () => {
  const refs = lines('refs/heads/develop');
  assert.equal(judge({ refs, copies: [split], role: holder, env: { DEVKIT_ROLE: 'architect-1' } }).allow, false);
  assert.equal(judge({ refs, copies: [split], role: holder, env: { DEVKIT_ROLE: '' } }).allow, false);
  assert.deepEqual(judge({ refs, copies: [split], role: holder, env: { DEVKIT_ROLE: 'integrator-1' } }), { allow: true });
});

test('with no holder the live push is refused, saying none holds the release role', () => {
  const verdict = judge({ refs: lines('refs/heads/main'), copies: [split], role: null, env: { DEVKIT_ROLE: 'anyone' } });
  assert.equal(verdict.allow, false);
  assert.match(verdict.reason, /no session holds the release role/i);
});

test('a project that has not moved, or has no settings, passes every push', () => {
  const refs = lines('refs/heads/main', 'refs/heads/develop');
  for (const copies of [[], [null], [{ ...split, roles: undefined }], [{ ...split, roles: 'release-manager' }]]) {
    assert.deepEqual(judge({ refs, copies, role: null, env: {} }), { allow: true });
  }
});

test('any copy saying split guards: the main checkout\'s or origin\'s develop\'s when the folder\'s own does not', () => {
  const refs = lines('refs/heads/main');
  assert.equal(judge({ refs, copies: [{ ...split, roles: undefined }, split], role: null, env: {} }).allow, false);
  assert.equal(judge({ refs, copies: [null, null, split], role: null, env: {} }).allow, false);
});

test('a deletion of main is a push to main', () => {
  assert.equal(judge({ refs: deleting('refs/heads/main'), copies: [split], role: holder, env: {} }).allow, false);
});

test('a live branch named in the settings is guarded as well as the usual names', () => {
  const trunk = { ...split, branches: { main: 'trunk', develop: 'integration', production: 'live' } };
  for (const branch of ['trunk', 'integration', 'live', 'main']) {
    assert.equal(judge({ refs: lines(`refs/heads/${branch}`), copies: [trunk], role: null, env: {} }).allow, false, branch);
  }
  assert.equal(judge({ refs: lines('refs/heads/feat/1-x'), copies: [trunk], role: null, env: {} }).allow, true);
});

test('settingsCopies reads the folder\'s own, the main checkout\'s from a worktree, and origin\'s develop\'s', () => {
  const p = project();
  const settingsFile = join(p.dir, '.claude', 'dev-toolkit.json');
  const own = JSON.parse(readFileSync(settingsFile, 'utf8'));
  assert.equal(settingsCopies(p.dir)[0].repo, 'o/n');

  // A worktree cut before the move: its own copy lacks roles, the main checkout's has it (uncommitted there).
  p.git('worktree', 'add', '-q', '-b', 'feat/2-old', join(p.dir, '.claude', 'worktrees', 'old'), 'main');
  writeFileSync(settingsFile, JSON.stringify({ ...own, roles: 'split' }));
  const fromWorktree = settingsCopies(join(p.dir, '.claude', 'worktrees', 'old'));
  assert.equal(fromWorktree[0].roles, undefined);
  assert.equal(fromWorktree[1].roles, 'split');

  // The move committed on develop only: origin's develop's copy says split.
  const q = project({ develop: false });
  developAhead(q, { '.claude/dev-toolkit.json': { ...own, roles: 'split' } }, { push: true });
  assert.ok(settingsCopies(q.dir).some((copy) => copy?.roles === 'split'));
});

test('settingsCopies skips a copy that cannot be read', () => {
  const p = project();
  writeFileSync(join(p.dir, '.claude', 'dev-toolkit.json'), '{ not json');
  assert.doesNotThrow(() => settingsCopies(p.dir));
  assert.equal(settingsCopies(p.dir)[0], null);
});

// The role file is read where role.mjs writes it.
test('readHolder finds the role role.mjs takes', async () => {
  const { readHolder } = await import('../plugins/devkit/hooks/pre-push.mjs');
  const p = project();
  assert.equal(readHolder(p.data, 'o/n'), null);
  takeRole(p.data, 'o/n', { sessionId: 'integrator-1', title: 'T' });
  assert.equal(readHolder(p.data, 'o/n').sessionId, 'integrator-1');
  assert.equal(readHolder(p.data, 'not a repo'), null);
});
