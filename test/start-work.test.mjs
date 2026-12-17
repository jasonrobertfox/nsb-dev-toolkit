import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { planWork, startWork } from '../plugins/devkit/scripts/start-work.mjs';
import { claim, cloneOf, readWork, setState, workFile } from '../plugins/devkit/scripts/lib/work.mjs';
import { recordArchitect } from '../plugins/devkit/scripts/lib/role.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { developAhead, fakeExec, tempRepo } from './helpers.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const SCRIPT = join(ROOT, 'scripts', 'start-work.mjs');
/** A path as the brief prints it: forward slashes. */
const fwd = (p) => p.replace(/\\/g, '/');
/** The brief's lines that hold a command: a code span or a line naming node, git or work.mjs. */
const commandLines = (brief) => brief.split('\n').filter((l) => /`|\bnode\b|\bgit\b|work\.mjs/.test(l));
/** The text of every code span in the brief. */
const codeSpans = (brief) => [...brief.matchAll(/`([^`\n]*)`/g)].map((m) => m[1]);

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

/** A project for `o/n` at `level` with its settings committed, and, unless `remote` is false, a bare origin holding main; `extra` settings beside. */
function project({ remote = true, level = 'managed', extra = {} } = {}) {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level, commands: { check: 'npm test' }, ...extra,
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
function execWith(ghTable = { 'gh issue edit': '', 'gh issue comment': '' }) {
  const gh = fakeExec(ghTable);
  const exec = (cmd, args, opts) => (cmd === 'gh' ? gh(cmd, args, opts) : run(cmd, args, opts));
  exec.calls = gh.calls;
  return exec;
}

// The approved design, and a picked mockup screen, as the release manager hands them over: outside the repo.
const DESIGN_DIR = tempDir('devkit design ');
const DESIGN_NAME = '2026-12-10-bills-list-design.md';
const DESIGN = join(DESIGN_DIR, DESIGN_NAME);
writeFileSync(DESIGN, '# Bills list design\n');
const SCREEN = join(DESIGN_DIR, 'screen-a.html');
writeFileSync(SCREEN, '<p>Bills</p>\n');
const DESIGN_AT = `docs/superpowers/specs/${DESIGN_NAME}`;

const ask = { type: 'feat', issue: 12, title: 'Bills list', issues: [12, 13], paths: ['src/bills'], design: DESIGN };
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
  assert.ok(plan.brief.includes(fwd(join(ROOT, 'BUILDER.md'))), 'the brief points to the builder page');
  assert.ok(!plan.brief.includes('WORK.md'), 'the old work page is gone');
  assert.doesNotMatch(plan.brief, /check\.mjs|only the tests|Reports: #|flaky|\bnever\b/i, 'the brief holds no rule: they are in BUILDER.md');
  assert.doesNotMatch(plan.brief, /\{\{/);
  assert.doesNotMatch(plan.brief, /builds on/, 'a piece cut from main builds on nothing');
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
  assert.throws(
    () => planWork(p.dir, p.data, { ...ask, exec }),
    /feat\/12-bills-list already exists: no worktree has it checked out, and it is not on the board/,
  );
  const tree = join(p.dir, '.claude', 'worktrees', 'elsewhere');
  p.git('worktree', 'add', '-q', tree, 'feat/12-bills-list');
  claim(p.data, 'o/n', { branch: 'feat/12-bills-list', sessionId: null, title: '#12 Bills list' });
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec }), (err) => {
    assert.ok(err.message.toLowerCase().includes(`its worktree is ${realpathSync.native(tree)}`.toLowerCase()), err.message);
    assert.match(err.message, /it is on the board/);
    return true;
  });
  p.git('worktree', 'remove', tree);
  p.git('branch', '-D', 'feat/12-bills-list');
  mkdirSync(join(p.dir, '.claude', 'worktrees', 'feat-12-bills-list'), { recursive: true });
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec }), /already exists/);
});

test('startWork makes the worktree at the main ref, the board entry and the labels, and leaves the main checkout alone', () => {
  const p = project();
  p.git('commit', '-q', '--allow-empty', '-m', 'Local only, not on origin');
  rmSync(join(p.dir, '.git', 'info'), { recursive: true, force: true }); // the exclude file's folder is made when missing
  const before = { branch: p.git('branch', '--show-current'), status: p.git('status', '--porcelain') };
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });

  assert.equal(done.branch, 'feat/12-bills-list');
  assert.deepEqual(done.problems, []);
  assert.ok(existsSync(done.worktree));
  assert.equal(run('git', ['branch', '--show-current'], { cwd: done.worktree }), 'feat/12-bills-list');
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/main'));

  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.branch, 'feat/12-bills-list');
  assert.equal(entry.state, 'building');
  assert.equal(entry.sessionId, null);
  assert.equal(entry.title, '#12 Bills list');
  assert.deepEqual(entry.issues, [12, 13]);
  assert.deepEqual(entry.paths, ['src/bills']);
  assert.equal(entry.clone.toLowerCase(), cloneOf(p.dir).toLowerCase());

  assert.deepEqual(exec.calls.map((c) => c.split(' --')[0]), ['gh issue comment 12', 'gh issue edit 12', 'gh issue edit 13']);
  assert.ok(exec.calls.filter((c) => c.startsWith('gh issue edit')).every((c) => c.includes('--add-label building')));

  assert.equal(p.git('branch', '--show-current'), before.branch);
  assert.equal(p.git('status', '--porcelain'), before.status);
});

test('a clash with another board entry is reported and the work is made anyway', () => {
  const p = project();
  p.git('branch', 'feat/9-money', 'main');
  claim(p.data, 'o/n', { branch: 'feat/9-money', sessionId: 'x', title: '#9 Money', issues: [9], paths: ['src'] });
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.deepEqual(plan.clashes, [{ branch: 'feat/9-money', shared: ['src'] }]);
  startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.ok(existsSync(plan.worktree), 'a clash never stops the work: the release manager resolves it at merge');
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
  const exec = execWith({ 'gh issue edit 12': new Error('gh: not signed in'), 'gh issue edit 13': '', 'gh issue comment': '' });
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
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'main'));
});

test('a failing worktree step does nothing else', () => {
  const p = project();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  p.git('branch', plan.branch); // made between the plan and the start
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), (err) => {
    assert.match(err.message, /could not make the worktree/);
    assert.doesNotMatch(err.message, /got as far/, 'the branch was there before: this run made nothing');
    return true;
  });
  assert.deepEqual(readWork(p.data, 'o/n'), []);
  assert.deepEqual(exec.calls, []);
});

test('a worktree step that made the branch and then failed names what exists and how to remove it', () => {
  const p = project();
  const plain = execWith();
  const exec = (cmd, args, opts) => {
    const out = plain(cmd, args, opts);
    if (cmd === 'git' && args[0] === 'worktree' && args[1] === 'add') throw new Error('git worktree add failed: checkout interrupted');
    return out;
  };
  exec.calls = plain.calls;
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), (err) => {
    assert.match(err.message, /got as far as making the branch feat\/12-bills-list and the worktree /);
    assert.ok(err.message.includes(`git worktree remove --force "${plan.worktree}"`), err.message);
    assert.match(err.message, /git branch -D feat\/12-bills-list/);
    return true;
  });
  assert.ok(existsSync(plan.worktree), 'nothing was removed: the text is for Jason');
  assert.deepEqual(readWork(p.data, 'o/n'), []);
  assert.deepEqual(exec.calls, []);
});

test('a board write that fails after the worktree names what exists and how to finish or remove it', () => {
  const p = project();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  writeFileSync(join(p.data, 'work'), 'a file where the board folder should be');
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), (err) => {
    assert.match(err.message, /the branch feat\/12-bills-list and the worktree .* now exist/);
    assert.match(err.message, /work\.mjs" claim feat\/12-bills-list --session <session id>/);
    assert.match(err.message, /git worktree remove --force/);
    assert.doesNotMatch(err.message, /\$\{/, 'a script prints no variable a session cannot fill');
    assert.ok(err.message.includes(`node "${fwd(join(ROOT, 'scripts', 'work.mjs'))}" claim`), err.message);
    assert.ok(err.message.includes(`--data "${fwd(p.data)}"`), err.message);
    return true;
  });
  assert.ok(existsSync(plan.worktree));
  assert.deepEqual(exec.calls, [], 'no labels were set');
});

test('planWork refuses when the board cannot be read, never passing it as clear', () => {
  const p = project();
  mkdirSync(workFile(p.data, 'o/n'), { recursive: true }); // a folder where the board file should be
  assert.throws(() => planWork(p.dir, p.data, { ...ask, exec: execWith() }), /could not read the board/);
  assert.throws(() => planWork(p.dir, p.data, { ...ask, paths: [], exec: execWith() }), /could not read the board/);
});

test('planWork refuses a path with a line break or control character before planning anything', () => {
  const p = project();
  const exec = execWith();
  for (const bad of ['src/a\nb', 'src/\u0007bell', 'src/\u001b[31mred', '']) {
    assert.throws(() => planWork(p.dir, p.data, { ...ask, paths: ['src/ok', bad], exec }), /line breaks or control characters/);
  }
  assert.equal(existsSync(join(p.data, 'work')), false, 'the board was not even read');
});

test('planWork plans while another session holds the board\'s lock for a moment', () => {
  const p = project();
  p.git('branch', 'feat/3-gone', 'main');
  claim(p.data, 'o/n', { branch: 'feat/3-gone', sessionId: 'x', title: '#3 Gone', clone: cloneOf(p.dir) });
  p.git('branch', '-D', 'feat/3-gone'); // so reading the board wants to tidy it
  writeFileSync(`${workFile(p.data, 'o/n')}.lock`, 'another-session');
  const plan = planWork(p.dir, p.data, { ...ask, exec: execWith() });
  assert.equal(plan.branch, 'feat/12-bills-list');
  assert.deepEqual(readWork(p.data, 'o/n').map((e) => e.branch), ['feat/3-gone'], 'the tidy waits for the lock');
});

test('startWork\'s board entry is seen at once, since its branch exists', () => {
  const p = project();
  const exec = execWith();
  startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(readWork(p.data, 'o/n')[0].seen, true);
});

test('a title with quotes, $(…) and backticks never lands inside a command, and the branch is a clean slug', () => {
  const p = project();
  const title = 'x" $(touch pwned) `y`';
  const plan = planWork(p.dir, p.data, { ...ask, title, exec: execWith() });
  assert.match(plan.branch, /^feat\/12-[a-z0-9-]+$/);
  // The raw title's dangerous parts; its slug, made of letters, digits and hyphens, is harmless.
  const raw = /\$\(touch|x"|`y`|touch pwned/;
  // The data folder's random name can end in x, and then its closing quote reads as the title's x".
  const masked = (s) => s.replaceAll(fwd(p.data), '<data>');
  for (const line of commandLines(plan.brief).filter((l) => /\bnode\b|work\.mjs/.test(l))) {
    assert.doesNotMatch(masked(line), raw, line);
  }
  for (const span of codeSpans(plan.brief)) assert.doesNotMatch(masked(span), raw, span);
  assert.ok(plan.brief.includes(title), 'the title is still there, in prose');
  const claimLine = commandLines(plan.brief).find((l) => /work\.mjs" claim/.test(l));
  assert.ok(claimLine.includes(`claim ${plan.branch} --session <your session id> --cwd .`), claimLine);
  assert.doesNotMatch(claimLine, /--title/);
});

// The approved design

test('a managed piece starts only with its approved design; a basics one may start without', () => {
  const managed = project();
  assert.throws(() => planWork(managed.dir, managed.data, { ...ask, design: undefined, exec: execWith() }), /starts with its approved design: give it with --design <file>/);
  const basics = project({ level: 'basics' });
  const plan = planWork(basics.dir, basics.data, { ...ask, design: undefined, exec: execWith() });
  assert.equal(plan.design, null);
  assert.match(plan.brief, /Your design is not written yet: write it with Jason by `superpowers:brainstorming`/);
});

test('planWork refuses a design or mockup that is missing, not markdown, oddly named or named twice', () => {
  const p = project();
  const exec = execWith();
  const file = (name) => { const at = join(tempDir('devkit odd '), name); writeFileSync(at, 'x\n'); return at; };
  const cases = [
    [{ design: file('notes.txt') }, /must be a \.md file/],
    [{ design: join(DESIGN_DIR, 'gone.md') }, /is not there/],
    [{ design: file('bills list.md') }, /letters, digits/],
    [{ design: file("it's.md") }, /letters, digits/],
    [{ design: file('a`b.md') }, /letters, digits/],
    [{ mockups: [join(DESIGN_DIR, 'gone.html')] }, /is not there/],
    [{ mockups: [file(DESIGN_NAME)] }, /both named/],
  ];
  for (const [given, error] of cases) {
    assert.throws(() => planWork(p.dir, p.data, { ...ask, ...given, exec }), error, JSON.stringify(given));
  }
  const basics = project({ level: 'basics' });
  assert.throws(() => planWork(basics.dir, basics.data, { ...ask, design: undefined, mockups: [SCREEN], exec }), /a mockup goes with its design/);
  assert.equal(existsSync(join(p.data, 'work')), false, 'the board was not even read');
});

test('startWork commits the design and its mockup on the new branch, on top of the main ref', () => {
  const p = project();
  const exec = execWith();
  const done = startWork(planWork(p.dir, p.data, { ...ask, mockups: [SCREEN], exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/main'));
  const shown = run('git', ['show', '--name-only', '--format=%B', 'HEAD'], { cwd: done.worktree });
  assert.ok(shown.startsWith('The approved design for Bills list.\n\nReports: #12\n'), shown);
  assert.ok(shown.split('\n').includes(DESIGN_AT), shown);
  assert.ok(shown.split('\n').includes('docs/superpowers/specs/screen-a.html'), shown);
  const line = `Your approved design is \`${DESIGN_AT}\`, committed on this branch, with its mockup beside it (\`screen-a.html\`); read it first, whole.`;
  assert.ok(done.brief.includes(line), done.brief);
  assert.ok(existsSync(DESIGN) && existsSync(SCREEN), 'a design from outside the repo is left where it was');
});

test('startWork pushes the branch and links the design from the issue', () => {
  const p = project();
  const exec = execWith();
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  const pushed = p.git('ls-remote', 'origin', 'refs/heads/feat/12-bills-list').split(/\s/)[0];
  assert.equal(pushed, run('git', ['rev-parse', 'HEAD'], { cwd: done.worktree }));
  const comment = `gh issue comment 12 --repo o/n --body The approved design: https://github.com/o/n/blob/feat/12-bills-list/${DESIGN_AT}`;
  assert.ok(exec.calls.includes(comment), exec.calls.join('\n'));
  assert.deepEqual(done.problems, []);
});

test('a draft in a checkout of the repo moves onto the branch; a tracked file or one outside the repo stays', () => {
  // In the main checkout, untracked: moved.
  const main = project();
  write(main.dir, DESIGN_AT, '# Draft\n');
  const exec = execWith();
  const done = startWork(planWork(main.dir, main.data, { ...ask, design: join(main.dir, DESIGN_AT), exec }), { projectDir: main.dir, dataDir: main.data, exec });
  assert.equal(existsSync(join(main.dir, DESIGN_AT)), false, 'the draft left the main checkout');
  assert.equal(readFileSync(join(done.worktree, DESIGN_AT), 'utf8'), '# Draft\n');
  assert.equal(main.git('status', '--porcelain'), '');

  // In another worktree of the repo, untracked: moved.
  const other = project();
  const tree = join(other.dir, '.claude', 'worktrees', 'feat-1-other');
  other.git('worktree', 'add', '-q', '-b', 'feat/1-other', tree, 'main');
  write(tree, DESIGN_AT, '# Draft\n');
  startWork(planWork(other.dir, other.data, { ...ask, design: join(tree, DESIGN_AT), exec }), { projectDir: other.dir, dataDir: other.data, exec });
  assert.equal(existsSync(join(tree, DESIGN_AT)), false, 'the draft left the other worktree');

  // Tracked in the main checkout: stays.
  const tracked = project();
  write(tracked.dir, 'docs/kept-design.md', '# Kept\n');
  tracked.git('add', '-A');
  tracked.git('commit', '-q', '-m', 'A design already on main');
  startWork(planWork(tracked.dir, tracked.data, { ...ask, design: join(tracked.dir, 'docs/kept-design.md'), exec }), { projectDir: tracked.dir, dataDir: tracked.data, exec });
  assert.ok(existsSync(join(tracked.dir, 'docs/kept-design.md')), 'a tracked file is never removed');
});

test('with origin and GitHub out of reach, the push and the link are named problems and the rest still happens', () => {
  const p = project({ remote: false });
  const exec = execWith({ 'gh issue edit': '', 'gh issue comment': new Error('gh: not signed in') });
  const done = startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  const all = done.problems.join('\n');
  assert.ok(done.problems.some((m) => /fetch/.test(m)), all);
  assert.ok(done.problems.some((m) => /push/.test(m)), all);
  assert.ok(done.problems.some((m) => /#12/.test(m) && /not signed in/.test(m)), all);
  assert.equal(readWork(p.data, 'o/n')[0].branch, 'feat/12-bills-list');
  const labels = exec.calls.filter((c) => c.startsWith('gh issue edit')).map((c) => c.split(' --')[0]);
  assert.deepEqual(labels, ['gh issue edit 12', 'gh issue edit 13']);
});

// A piece that builds on another

/** `feat/9-money`, a piece adding src/bills/money.js, on the board with src/bills in `state`, pushed unless `push` is false. */
function builtOn(p, { state = 'handed-over', push = true } = {}) {
  p.git('checkout', '-q', '-b', 'feat/9-money', 'main');
  write(p.dir, 'src/bills/money.js', 'm\n');
  p.git('add', '-A');
  p.git('commit', '-q', '-m', 'Money');
  p.git('checkout', '-q', 'main');
  if (push) p.git('push', '-q', 'origin', 'feat/9-money');
  claim(p.data, 'o/n', { branch: 'feat/9-money', sessionId: 'x', title: '#9 Money', issues: [9], paths: ['src/bills'], clone: cloneOf(p.dir) });
  if (state === 'handed-over') setState(p.data, 'o/n', 'feat/9-money', 'handed-over');
}

test('a piece cut from a handed-over piece starts from its pushed branch, and that branch is no clash', () => {
  const p = project();
  builtOn(p);
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, from: 'feat/9-money', exec });
  assert.deepEqual(plan.clashes, []);
  assert.equal(plan.from, 'feat/9-money');
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills', '--design', DESIGN, '--from', 'feat/9-money', '--dry-run');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Your piece builds on `feat\/9-money`/);
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/feat/9-money'));
  assert.ok(done.brief.includes('You answer #12, #13. Your piece builds on `feat/9-money`: your branch starts from it, '
    + 'and when you hand over you rebase on `origin/feat/9-money`, not `origin/main`.'), done.brief);
});

test('a piece waits for the piece it builds on to be handed over', () => {
  const p = project();
  builtOn(p, { state: 'building' });
  assert.throws(() => planWork(p.dir, p.data, { ...ask, from: 'feat/9-money', exec: execWith() }),
    /feat\/9-money is still building: a piece that builds on it waits until it is handed over/);
});

test('a piece is cut only from a branch origin has', () => {
  const p = project();
  builtOn(p, { push: false });
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, from: 'feat/9-money', exec });
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), /origin has no feat\/9-money/);
  assert.equal(existsSync(plan.worktree), false);
  assert.equal(p.git('branch', '--list', 'feat/12-bills-list'), '');
  assert.equal(readWork(p.data, 'o/n').length, 1);
  assert.deepEqual(exec.calls, []);
});

test('a from that is no branch name, or is main, is refused', () => {
  const p = project();
  for (const from of ['main', 'feat/9 money', 'x"y', '-x']) {
    assert.throws(() => planWork(p.dir, p.data, { ...ask, from, exec: execWith() }), /another piece's branch/, from);
  }
});

// A project with a develop branch, and a patch

/** A managed project naming develop, with develop on origin one commit ahead of main (unless `pushed` is false). */
function withDevelop({ pushed = true } = {}) {
  const p = project();
  write(p.dir, '.claude/dev-toolkit.json', JSON.stringify({
    toolkit: '0.1.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, branches: { develop: 'develop' },
  }));
  p.git('commit', '-q', '-am', 'Develop named');
  p.git('push', '-q', 'origin', 'main');
  p.git('branch', 'develop', 'main');
  if (pushed) {
    const tree = join(tempDir('devkit develop '), 'd');
    p.git('worktree', 'add', '-q', tree, 'develop');
    write(tree, 'landed.txt', 'a finished piece\n');
    run('git', ['add', '-A'], { cwd: tree });
    run('git', ['commit', '-q', '-m', 'A finished piece'], { cwd: tree });
    p.git('push', '-q', 'origin', 'develop');
    p.git('worktree', 'remove', tree);
  }
  return p;
}

test('in a project with develop, new work starts from origin/develop and the brief says to rebase on it', () => {
  const p = withDevelop();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.equal(plan.base, 'develop');
  assert.equal(plan.patch, false);
  assert.ok(plan.brief.includes('You answer #12, #13. Your branch starts from `origin/develop`, and when you hand over you rebase on `origin/develop`.'), plan.brief);
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/develop'), 'the design sits on top of develop');
});

test('a patch starts from origin/main, never develop, and its brief says so', () => {
  const p = withDevelop();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, type: 'fix', title: 'Bill total', patch: true, exec });
  assert.equal(plan.base, 'main');
  assert.equal(plan.patch, true);
  assert.ok(plan.brief.includes('This is a patch: your branch starts from `origin/main` and you rebase on it when you hand over, '
    + 'never on `origin/develop`, so it carries no unreleased work.'), plan.brief);
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/main'));
  const r = cli(p, '--type', 'fix', '--issue', '14', '--title', 'Due date', '--paths', 'src/due', '--design', DESIGN, '--patch', '--dry-run');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /This is a patch/);
});

test('a patch is a fix, and is never also built on another piece', () => {
  const p = withDevelop();
  assert.throws(() => planWork(p.dir, p.data, { ...ask, patch: true, exec: execWith() }), /a patch is a fix: give --type fix/);
  builtOn(p);
  assert.throws(() => planWork(p.dir, p.data, { ...ask, type: 'fix', patch: true, from: 'feat/9-money', exec: execWith() }),
    /a patch starts from main, so it cannot also build on feat\/9-money/);
});

test('develop named but not on origin yet: nothing is made, and it says who makes it', () => {
  const p = withDevelop({ pushed: false });
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.throws(() => startWork(plan, { projectDir: p.dir, dataDir: p.data, exec }), /origin has no develop yet: the release manager makes it with develop\.mjs/);
  assert.equal(existsSync(plan.worktree), false);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('develop is no piece to build on', () => {
  const p = withDevelop();
  assert.throws(() => planWork(p.dir, p.data, { ...ask, from: 'develop', exec: execWith() }), /another piece's branch/);
});

// A project whose refresh onto develop has not reached main yet

/**
 * A managed project whose main checkout's settings name no develop, while
 * origin's develop holds settings that do, and a finished piece in src/bills.
 */
function refreshedOntoDevelop() {
  const p = project();
  developAhead(p, {
    '.claude/dev-toolkit.json': {
      toolkit: '0.2.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop' },
    },
    'src/bills/landed.txt': 'a finished piece\n',
  }, { push: true });
  return p;
}

test('a project refreshed onto develop: new work starts from origin/develop with no --from and no force', () => {
  const p = refreshedOntoDevelop();
  assert.equal(JSON.parse(readFileSync(join(p.dir, '.claude/dev-toolkit.json'), 'utf8')).branches, undefined, 'the main checkout names no develop');
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  assert.equal(plan.base, 'develop');
  assert.deepEqual(plan.clashes, [], 'develop itself is not other work in flight');
  assert.ok(plan.brief.includes('Your branch starts from `origin/develop`, and when you hand over you rebase on `origin/develop`.'), plan.brief);
  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(run('git', ['rev-parse', 'HEAD~1'], { cwd: done.worktree }), p.git('rev-parse', 'origin/develop'), 'the design sits on top of develop');
  assert.ok(existsSync(join(done.worktree, 'src/bills/landed.txt')), 'the piece already on develop is there');
});

test('in that state develop is no piece to build on, and a patch still starts from origin/main', () => {
  const p = refreshedOntoDevelop();
  assert.throws(() => planWork(p.dir, p.data, { ...ask, from: 'develop', exec: execWith() }), /another piece's branch/);
  const plan = planWork(p.dir, p.data, { ...ask, type: 'fix', title: 'Bill total', patch: true, exec: execWith() });
  assert.equal(plan.base, 'main');
  assert.ok(plan.brief.includes('never on `origin/develop`, so it carries no unreleased work.'), plan.brief);
});

// The command line

test('--dry-run with a design makes, copies and moves nothing', () => {
  const p = project();
  write(p.dir, DESIGN_AT, '# Draft\n');
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills', '--design', join(p.dir, DESIGN_AT), '--mockup', SCREEN, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Your approved design is \`${DESIGN_AT}\``), r.stdout);
  assert.ok(existsSync(join(p.dir, DESIGN_AT)), 'the draft is still there');
  assert.equal(p.git('branch', '--list', 'feat/12-bills-list'), '');
  assert.equal(existsSync(join(p.dir, '.claude', 'worktrees', 'feat-12-bills-list')), false);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

function cli(p, ...args) {
  return spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
}

test('--dry-run prints the plan and makes nothing, in a folder with a space', () => {
  const p = project();
  assert.match(p.dir, / /);
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--issues', '12,13', '--paths', 'src/bills', '--design', DESIGN, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  const [folder, branch, title] = r.stdout.split('\n');
  assert.match(folder, /feat-12-bills-list$/);
  assert.equal(branch, 'feat/12-bills-list');
  assert.equal(title, '#12 Bills list');
  assert.match(r.stdout, /You answer #12, #13\./);
  assert.equal(existsSync(folder), false);
  assert.deepEqual(readWork(p.data, 'o/n'), []);
});

test('the command line with a clash names it and goes on; --force is still accepted', () => {
  const p = project();
  p.git('branch', 'feat/9-money', 'main');
  claim(p.data, 'o/n', { branch: 'feat/9-money', sessionId: 'x', title: '#9 Money', issues: [9], paths: ['src/bills/x.js'] });
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills', '--design', DESIGN);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Shares files with other work in flight[^\n]*release manager resolves it at merge/);
  assert.match(r.stderr, /feat\/9-money: src\/bills\/x\.js/);
  assert.ok(existsSync(join(p.dir, '.claude', 'worktrees', 'feat-12-bills-list')));
  assert.equal(readWork(p.data, 'o/n').length, 2);
  const again = cli(p, '--type', 'feat', '--issue', '14', '--title', 'Bills total', '--paths', 'src/bills', '--design', DESIGN, '--force', '--dry-run');
  assert.equal(again.status, 0, again.stderr);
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

test('the brief template is its piece and a pointer to the builder page, with no rule of its own', () => {
  const text = readFileSync(join(ROOT, 'templates', 'work-brief.md'), 'utf8');
  assert.ok(text.trimEnd().split('\n').length <= 15, 'the brief is over 15 lines');
  for (const p of ['{{title}}', '{{branch}}', '{{issues}}', '{{base}}', '{{paths}}', '{{design}}', '{{rules}}', '{{standard}}', '{{claim}}']) {
    assert.ok(text.includes(p), `the brief lacks ${p}`);
  }
  assert.doesNotMatch(text, /check\.mjs|Reports: #|flaky|\bnever\b|superpowers:/i, 'a rule lives in BUILDER.md or STANDARD.md, not in the brief');
  assert.ok(!text.includes('WORK.md'), 'the template names no old work page');
  assert.doesNotMatch(text, /\$\{/, 'the brief is printed by a script: no variable is filled in it');
  // Only the branch (a slug) goes into a command line; the title, issues and paths stay in prose.
  for (const line of commandLines(text)) assert.doesNotMatch(line, /\{\{(title|issues|paths)\}\}/, line);
});

test('the printed brief holds real paths, names the standard, and no variable a session cannot fill', () => {
  const p = project();
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--paths', 'src/bills', '--design', DESIGN, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /\$\{/);
  assert.ok(r.stdout.includes(`node "${fwd(join(ROOT, 'scripts', 'work.mjs'))}" claim feat/12-bills-list`), r.stdout);
  assert.ok(r.stdout.includes(`--data "${fwd(p.data)}"`), r.stdout);
  assert.ok(r.stdout.includes(fwd(join(ROOT, 'STANDARD.md'))), 'the brief names the standard by its real path');
  assert.ok(r.stdout.includes(fwd(join(ROOT, 'BUILDER.md'))), 'the brief names the builder page by its real path');
});

test('with no paths named, the brief says to claim the area on the board, not to message the release manager', () => {
  const p = project();
  const plan = planWork(p.dir, p.data, { ...ask, paths: [], exec: execWith() });
  const area = plan.brief.split('\n').find((l) => l.startsWith('Your area is'));
  assert.ok(area.includes(`node "${fwd(join(ROOT, 'scripts', 'work.mjs'))}" claim feat/12-bills-list --session <your session id> --paths`), area);
  assert.doesNotMatch(area, /release manager/);
  assert.doesNotMatch(plan.brief, /\$\{/);
});

test('the claim command in the brief runs as printed, from a plugin and a data folder with a space', async () => {
  const pluginDir = join(tempDir('devkit plugin '), 'devkit');
  cpSync(ROOT, pluginDir, { recursive: true });
  const copy = await import(pathToFileURL(join(pluginDir, 'scripts', 'start-work.mjs')).href);
  const p = project();
  assert.match(pluginDir, / /);
  assert.match(p.data, / /);
  const exec = execWith();
  const done = copy.startWork(copy.planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.doesNotMatch(done.brief, /\$\{/);
  const command = codeSpans(done.brief).find((span) => /work\.mjs" claim/.test(span));
  assert.ok(command.startsWith(`node "${fwd(join(pluginDir, 'scripts', 'work.mjs'))}"`), command);
  const r = spawnSync(command.replace('<your session id>', 'session-7'), { cwd: done.worktree, shell: true, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(readWork(p.data, 'o/n')[0].sessionId, 'session-7');
});

test('the board entry names the base the work was cut from', () => {
  const p = withDevelop();
  const exec = execWith();
  const entryOf = (branch) => readWork(p.data, 'o/n').find((e) => e.branch === branch);
  startWork(planWork(p.dir, p.data, { ...ask, exec }), { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(entryOf('feat/12-bills-list').base, 'develop');
  startWork(planWork(p.dir, p.data, { ...ask, issue: 14, issues: [], paths: ['src/due'], type: 'fix', title: 'Bill total', patch: true, exec }),
    { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(entryOf('fix/14-bill-total').base, 'main');
  const q = project();
  builtOn(q);
  startWork(planWork(q.dir, q.data, { ...ask, from: 'feat/9-money', exec }), { projectDir: q.dir, dataDir: q.data, exec });
  assert.equal(readWork(q.data, 'o/n').find((e) => e.branch === 'feat/12-bills-list').base, 'feat/9-money');
});

// A project whose roles are split: a builder starts from the Architect's intent

const INTENT_NAME = '2026-12-17-bills-intent.md';
const INTENT = join(DESIGN_DIR, INTENT_NAME);
writeFileSync(INTENT, '# Bills: the intent\n');
const INTENT_AT = `docs/superpowers/specs/${INTENT_NAME}`;
const ARCHITECT = { sessionId: 'arch-1', title: 'PO Architect · RC v0.3.0' };
const intentAsk = { type: 'feat', issue: 12, title: 'Bills list', paths: ['src/bills'], intent: INTENT };

/** A split project, Portal (PO), with the Architect recorded unless `architect` is false. */
function splitProject({ architect = true, builders } = {}) {
  const p = project({ extra: { roles: 'split', acronym: 'PO', ...(builders ? { builders } : {}) } });
  if (architect) recordArchitect(p.data, 'o/n', ARCHITECT);
  return p;
}

test('split: a piece starts from its intent, committed and linked as the design is, and the brief says so', () => {
  const p = splitProject();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...intentAsk, exec });
  assert.equal(plan.sessionTitle, 'PO Builder #12 · Bills list');
  assert.equal(plan.branch, 'feat/12-bills-list');
  assert.equal(plan.intent.target, INTENT_AT);
  assert.equal(plan.design, null);
  assert.equal(plan.looks, 'on-develop');
  assert.deepEqual(plan.architect, ARCHITECT);
  assert.ok(plan.brief.includes(`\`${INTENT_AT}\``), plan.brief);
  assert.match(plan.brief, /superpowers:brainstorming/);
  assert.match(plan.brief, /Jason looks at it on develop, after it is merged\./);
  assert.ok(plan.brief.includes('Your Architect is "PO Architect · RC v0.3.0" (arch-1)'), plan.brief);
  assert.ok(plan.brief.includes(fwd(join(ROOT, 'BUILDER.md'))), 'a builder\'s rules are BUILDER.md');
  assert.ok(!plan.brief.includes('WORK.md'));
  assert.doesNotMatch(plan.brief, /\{\{|\n\n\n/);

  const done = startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.deepEqual(done.problems, []);
  assert.equal(readFileSync(join(done.worktree, INTENT_AT), 'utf8'), '# Bills: the intent\n');
  assert.match(run('git', ['log', '-1', '--format=%s'], { cwd: done.worktree }), /^The intent for Bills list\.$/);
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue comment 12') && c.includes(`The piece's intent: https://github.com/o/n/blob/feat/12-bills-list/${INTENT_AT}`)), exec.calls.join('\n'));
  const [entry] = readWork(p.data, 'o/n');
  assert.equal(entry.title, 'PO Builder #12 · Bills list');
  assert.equal(entry.looks, 'on-develop');
  assert.equal(entry.sessionId, null);
});

test('split: a finished design still starts a piece; both, or neither, is refused, and a mockup needs a design', () => {
  const p = splitProject();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...intentAsk, intent: undefined, design: DESIGN, exec });
  assert.equal(plan.design.target, DESIGN_AT);
  assert.equal(plan.intent, null);
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, design: DESIGN, exec }), /--intent or --design, not both/);
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, intent: undefined, exec }), /starts with its intent.*--intent <file>/);
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, mockups: [SCREEN], exec }), /mockup goes with its design/);
});

test('split: --looks before-merge reaches the brief and the board; another word is refused', () => {
  const p = splitProject();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...intentAsk, looks: 'before-merge', exec });
  assert.match(plan.brief, /Jason looks at it before it is merged\./);
  startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(readWork(p.data, 'o/n')[0].looks, 'before-merge');
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, issue: 14, looks: 'later', exec }), /--looks must be before-merge or on-develop/);
});

test('split: the Architect comes from the role record, --architect wins, and with neither it is refused', () => {
  const p = splitProject({ architect: false });
  const exec = execWith();
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, exec }), /no Architect is recorded: give --architect <id>/);
  const given = planWork(p.dir, p.data, { ...intentAsk, architect: 'arch-9', exec });
  assert.deepEqual(given.architect, { sessionId: 'arch-9', title: null });
  assert.ok(given.brief.includes('Your Architect is session arch-9'), given.brief);
  recordArchitect(p.data, 'o/n', ARCHITECT);
  assert.deepEqual(planWork(p.dir, p.data, { ...intentAsk, architect: 'arch-1', exec }).architect, ARCHITECT);
});

test('split: a piece the Architect starts for itself is claimed with its id, and the brief says it is its own', () => {
  const p = splitProject();
  const exec = execWith();
  const plan = planWork(p.dir, p.data, { ...intentAsk, session: 'arch-1', exec });
  assert.ok(plan.brief.includes('This piece is the Architect\'s own'), plan.brief);
  assert.doesNotMatch(plan.brief, /go to it/);
  startWork(plan, { projectDir: p.dir, dataDir: p.data, exec });
  assert.equal(readWork(p.data, 'o/n')[0].sessionId, 'arch-1');
});

test('split: past the builders cap, counting every open piece, it is refused, naming them, unless --over-cap', () => {
  const p = splitProject({ builders: 2 });
  for (const [b, n] of [['feat/1-a', 1], ['feat/2-b', 2]]) {
    p.git('checkout', '-q', '-b', b, 'main');
    p.git('commit', '-q', '--allow-empty', '-m', `Work on ${b}`);
    p.git('checkout', '-q', 'main');
    claim(p.data, 'o/n', { branch: b, sessionId: 's', title: `#${n}`, issues: [n], clone: cloneOf(p.dir) });
  }
  setState(p.data, 'o/n', 'feat/2-b', 'handed-over');
  const exec = execWith();
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, exec }), /2 pieces are open \(feat\/1-a, feat\/2-b\) and the cap is 2: give --over-cap to start one more/);
  const plan = planWork(p.dir, p.data, { ...intentAsk, overCap: true, exec });
  assert.equal(plan.branch, 'feat/12-bills-list');
});

test('split: the cap is 3 when the settings name none', () => {
  const p = splitProject();
  for (const n of [1, 2, 3]) {
    p.git('branch', `feat/${n}-x`, 'main');
    claim(p.data, 'o/n', { branch: `feat/${n}-x`, sessionId: 's', title: `#${n}`, issues: [n], clone: cloneOf(p.dir) });
  }
  assert.throws(() => planWork(p.dir, p.data, { ...intentAsk, exec: execWith() }), /cap is 3/);
});

test('a project that has not moved refuses each new option, and its brief is as before', () => {
  const p = project();
  const exec = execWith();
  for (const [more, flag] of [[{ intent: INTENT }, '--intent'], [{ looks: 'on-develop' }, '--looks'], [{ architect: 'a' }, '--architect'],
    [{ overCap: true }, '--over-cap'], [{ session: 's' }, '--session']]) {
    assert.throws(() => planWork(p.dir, p.data, { ...ask, ...more, exec }), new RegExp(`${flag} is for a project whose roles are split`), flag);
  }
  const plan = planWork(p.dir, p.data, { ...ask, exec });
  const template = readFileSync(join(ROOT, 'templates', 'work-brief.md'), 'utf8');
  const lines = plan.brief.trimEnd().split('\n');
  assert.equal(lines.length, template.trimEnd().split('\n').length);
  assert.ok(lines.at(-1).endsWith('--data "' + fwd(p.data) + '"`.'), lines.at(-1));
  assert.ok(lines.some((l) => l === `Your approved design is \`${DESIGN_AT}\`, committed on this branch; read it first, whole.`), plan.brief);
});

test('split: the command line takes --intent, --looks, --architect, --session and --over-cap', () => {
  const p = splitProject();
  const r = cli(p, '--type', 'feat', '--issue', '12', '--title', 'Bills list', '--intent', INTENT, '--looks', 'before-merge',
    '--architect', 'arch-1', '--session', 'arch-1', '--over-cap', '--dry-run', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.sessionTitle, 'PO Builder #12 · Bills list');
  assert.equal(out.looks, 'before-merge');
  assert.equal(out.session, 'arch-1');
  assert.deepEqual(out.architect, ARCHITECT);
  assert.equal(out.intent.target, INTENT_AT);
});
