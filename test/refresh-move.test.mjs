import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { move } from '../plugins/devkit/scripts/refresh.mjs';
import { hookStatus } from '../plugins/devkit/scripts/git-hook.mjs';
import { readArchitect, readRole, takeRole } from '../plugins/devkit/scripts/lib/role.mjs';
import { SECTION_END, filledAgentsSection, filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { settingsFrom } from '../plugins/devkit/scripts/lib/settings.mjs';
import { commitOn, project } from './helpers.mjs';

// refresh.mjs --move: the Architect, holding the release role, moves its project to Architect, builders and Integrator.

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'refresh.mjs');
const HOLDER = 'arch-1';
const TITLE = 'P Architect · RC v0.2.0';

const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A project (`o/n`, "Portal") whose release role `HOLDER` holds. */
function held(opts) {
  const p = project(opts);
  takeRole(p.data, opts?.extra?.repo ?? 'o/n', { sessionId: HOLDER, title: TITLE });
  return p;
}
const originSha = (p, branch) => spawnSync('git', ['rev-parse', '-q', '--verify', `refs/heads/${branch}`], { cwd: p.bare, encoding: 'utf8' }).stdout.trim();
const originFile = (p, branch, file) => {
  const r = spawnSync('git', ['show', `${branch}:${file}`], { cwd: p.bare, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
};
const worktrees = (p) => p.git('worktree', 'list', '--porcelain').split(/\r?\n/).filter((l) => l.startsWith('worktree ')).length;
/** Everything a move may change, to compare before and after. */
const state = (p) => ({
  main: originSha(p, 'main'), develop: originSha(p, 'develop'), head: p.git('rev-parse', 'HEAD'), status: p.git('status', '--porcelain'),
  branches: p.git('branch', '--list'), hook: hookStatus(p.dir, p.data).state, role: readRole(p.data, 'o/n'),
  architect: readArchitect(p.data, 'o/n'), worktrees: worktrees(p),
});
const cli = (p, ...args) => spawnSync(process.execPath, [SCRIPT, '--move', '--cwd', p.dir, ...args], { encoding: 'utf8' });

test('a move is refused without --as or --data, and when --as does not hold the release role; nothing is changed', () => {
  const p = held();
  const before = state(p);
  assert.throws(() => move(p.dir, { data: p.data, apply: true }), /--as <id>/);
  assert.throws(() => move(p.dir, { as: 'someone-else', data: p.data, apply: true }), /someone-else does not hold the release role/);
  assert.throws(() => move(p.dir, { as: HOLDER, apply: true }), /--data/);
  const run = cli(p, '--as', 'someone-else', '--data', p.data);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /does not hold the release role/);
  assert.deepEqual(state(p), before);
});

test('a dry run lists every step of the move and changes nothing', () => {
  const p = held();
  const before = state(p);
  const run = cli(p, '--as', HOLDER, '--data', p.data, '--dry-run');
  assert.equal(run.status, 0, run.stderr);
  const out = run.stdout;
  for (const step of [/would change \.claude\/dev-toolkit\.json: roles "split", acronym "P"/, /would change CLAUDE\.md, made with the toolkit's section/,
    /would change AGENTS\.md, made with the toolkit's section/, /would install the push guard's git hook/, /would record the Architect: P Architect · RC v0\.2\.0/,
    /would commit on develop and push it to origin as arch-1/]) {
    assert.match(out, step);
  }
  assert.equal(out.trim().split('\n').at(-1),
    'The sections reach main with the next release: until then, in a checkout whose AGENTS.md lacks the section, the rules are on origin/develop.');
  assert.deepEqual(state(p), before);
});

test('a project with develop moves in one commit on origin/develop, pushed through the hook as the role holder', () => {
  const p = held();
  const before = state(p);
  const done = move(p.dir, { as: HOLDER, data: p.data, apply: true });
  assert.equal(done.branch, 'develop');
  assert.equal(p.git('rev-list', '--count', `${before.develop}..origin/develop`), '1', 'one commit');
  assert.equal(p.git('log', '-1', '--format=%s', 'origin/develop').split('\n').length, 1, 'one sentence');
  assert.equal(p.git('log', '-1', '--format=%B', 'origin/develop').trim().split('\n').length, 1);
  const text = originFile(p, 'develop', '.claude/dev-toolkit.json');
  const settings = settingsFrom(text);
  assert.equal(settings.roles, 'split');
  assert.equal(JSON.parse(text).acronym, 'P');
  assert.equal(JSON.parse(text).level, 'managed', 'the rest of the file is kept');
  assert.equal(originFile(p, 'develop', 'CLAUDE.md'), filledSection(settings));
  assert.equal(originFile(p, 'develop', 'AGENTS.md'), filledAgentsSection(settings));
  assert.equal(hookStatus(p.dir, p.data).state, 'installed');
  assert.deepEqual([readArchitect(p.data, 'o/n')?.sessionId, readArchitect(p.data, 'o/n')?.title], [HOLDER, TITLE]);
  assert.equal(readRole(p.data, 'o/n')?.sessionId, HOLDER, 'the role is the caller\'s to drop');
  assert.deepEqual([p.git('rev-parse', 'HEAD'), p.git('status', '--porcelain'), worktrees(p)], [before.head, before.status, before.worktrees],
    'the checkout it ran in is untouched and no worktree is left');
  assert.equal(p.git('rev-parse', 'develop'), p.git('rev-parse', 'origin/develop'), 'the local develop is current');
  assert.equal(originSha(p, 'main'), before.main, 'main lags until the next release');
  // The hook now guards develop: a plain push of it is refused.
  commitOn(p.dir, 'develop', { 'more.txt': 'more\n' }, 'More.');
  const push = spawnSync('git', ['push', '-q', 'origin', 'develop'], { cwd: p.dir, encoding: 'utf8', env: { ...process.env, DEVKIT_ROLE: '' } });
  assert.notEqual(push.status, 0, 'a push without the role is refused');
});

test("where develop is checked out, the move commits there; a checkout with changes, or a develop ahead of origin's, stops it", () => {
  const p = held();
  const tree = join(mkdtempSync(join(tmpdir(), 'devkit move develop ')), 'd');
  dirs.push(dirname(tree));
  p.git('worktree', 'add', '-q', tree, 'develop');
  writeFileSync(join(tree, 'finished.txt'), 'changed\n');
  const before = state(p);
  assert.throws(() => move(p.dir, { as: HOLDER, data: p.data, apply: true }), /has changes/);
  assert.deepEqual(state(p), before);
  spawnSync('git', ['checkout', '--', 'finished.txt'], { cwd: tree });
  move(p.dir, { as: HOLDER, data: p.data, apply: true });
  assert.equal(spawnSync('git', ['rev-parse', 'HEAD'], { cwd: tree, encoding: 'utf8' }).stdout.trim(), originSha(p, 'develop'));
  assert.ok(existsSync(join(tree, 'AGENTS.md')));

  const ahead = held();
  commitOn(ahead.dir, 'develop', { 'mine.txt': 'unpushed\n' }, 'Unpushed.');
  const was = state(ahead);
  assert.throws(() => move(ahead.dir, { as: HOLDER, data: ahead.data, apply: true }), /develop has commits origin\/develop lacks/);
  assert.deepEqual(state(ahead), was);
});

test('a project with only main moves on main, in the checkout it runs in, and gets no develop', () => {
  const p = held({ develop: false, level: 'basics' });
  const before = state(p);
  const run = cli(p, '--as', HOLDER, '--data', p.data);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /reach main with the next release/, 'moved on main, it is there already');
  assert.equal(p.git('rev-list', '--count', `${before.main}..origin/main`), '1');
  assert.equal(p.git('rev-parse', 'HEAD'), originSha(p, 'main'), 'the checkout on main has the commit');
  assert.equal(originSha(p, 'develop'), '', 'no develop is made');
  const settings = settingsFrom(originFile(p, 'main', '.claude/dev-toolkit.json'));
  assert.equal(settings.branches.develop, null);
  assert.match(originFile(p, 'main', 'AGENTS.md'), /cut from `origin\/main`/);
});

test("the toolkit's own repo is told its toolkit is plugins/devkit", () => {
  const p = held({ extra: { repo: 'o/nsb-dev-toolkit', project: 'NSB dev toolkit', acronym: 'Devkit' } });
  move(p.dir, { as: HOLDER, data: p.data, apply: true });
  const agents = originFile(p, 'develop', 'AGENTS.md');
  assert.ok(agents.includes('`plugins/devkit`'), agents);
  assert.match(agents, /## How NSB dev toolkit is worked on/);
  assert.equal(JSON.parse(originFile(p, 'develop', '.claude/dev-toolkit.json')).acronym, 'Devkit', 'an acronym already written is kept');
});

test("a section holding the project's own line stops the move before anything changes; --drop goes on", () => {
  const p = held();
  const own = `# Portal\n\n${filledSection({ project: 'Portal', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop' } }).replace(SECTION_END, `- Our own rule.\n${SECTION_END}`)}`;
  commitOn(p.dir, 'develop', { 'CLAUDE.md': own }, 'Our CLAUDE.md.');
  p.git('push', '-q', 'origin', 'develop');
  p.git('fetch', '-q', 'origin');
  const before = state(p);
  const stopped = move(p.dir, { as: HOLDER, data: p.data, apply: true });
  assert.deepEqual(stopped.extra.map((e) => [e.file, e.text]), [['CLAUDE.md', '- Our own rule.']]);
  assert.deepEqual(state(p), before, 'nothing changed: no commit, no hook, no Architect');
  const run = cli(p, '--as', HOLDER, '--data', p.data);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /CLAUDE\.md's section has lines the toolkit's template does not have; nothing written:/);
  move(p.dir, { as: HOLDER, data: p.data, apply: true, drop: true });
  assert.doesNotMatch(originFile(p, 'develop', 'CLAUDE.md'), /Our own rule/);
  assert.match(originFile(p, 'develop', 'CLAUDE.md'), /^# Portal\n/, 'the rest of the file kept');
});

test('a second move has nothing to do and commits nothing', () => {
  const p = held();
  move(p.dir, { as: HOLDER, data: p.data, apply: true });
  const sha = originSha(p, 'develop');
  const again = cli(p, '--as', HOLDER, '--data', p.data);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(again.stdout.trim(), 'nothing to move: Portal has moved');
  assert.equal(originSha(p, 'develop'), sha);
});
