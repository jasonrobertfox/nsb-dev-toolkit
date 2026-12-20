import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closingWords, handOver, nextLines, noteLines, pullRequestBody, relatedCommand, relatedShell } from '../plugins/devkit/scripts/hand-over.mjs';
import { endJob, readWork, startJob } from '../plugins/devkit/scripts/lib/work.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { claimPiece, commitOn, ghFake, piece, project } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'hand-over.mjs');

/** A test runner that records each command and answers `ok`. */
function tests(ok = true) {
  const ran = [];
  const runTest = (command) => {
    ran.push(command);
    return { ok };
  };
  runTest.ran = ran;
  return runTest;
}

const onOrigin = (p, branch) => {
  try {
    return run('git', ['rev-parse', `refs/heads/${branch}`], { cwd: p.bare });
  } catch {
    return null;
  }
};
const entry = (p, branch) => readWork(p.data, 'o/n').find((e) => e.branch === branch);

/**
 * gh as a hand-over meets it: `open` the pull requests already open for the
 * branch, a new one made at #7, the lead issue titled `title`. The body file
 * of each `gh pr create` is kept in `.bodies`, read while it is there.
 */
function gh({ open = [], title = 'The bills list', create = 'https://github.com/o/n/pull/7' } = {}) {
  const fake = ghFake({
    gh: '', 'gh pr list': JSON.stringify(open), 'gh pr create': create, 'gh pr edit': '', 'gh issue view': title,
    'gh issue create': 'https://github.com/o/n/issues/21\n',
  });
  const bodies = [];
  const exec = (cmd, args, opts) => {
    if (cmd === 'gh' && args[0] === 'pr' && ['create', 'edit'].includes(args[1])) bodies.push(readFileSync(args[args.indexOf('--body-file') + 1], 'utf8'));
    return fake(cmd, args, opts);
  };
  exec.calls = fake.calls;
  exec.bodies = bodies;
  return exec;
}

test('hands over: rebases on origin/develop, runs the tests once, pushes, opens its pull request, marks the board and sets to-look', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  commitOn(p.dir, 'develop', { 'other.txt': 'more\n' }, 'Another piece.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const exec = gh();
  const runTest = tests();
  const done = handOver(w.tree, p.data, { tests: ['node --test test/bills.test.mjs'], exec, runTest });
  assert.deepEqual(runTest.ran, ['node --test test/bills.test.mjs']);
  assert.equal(onOrigin(p, 'feat/12-bills'), w.git('rev-parse', 'HEAD'));
  assert.equal(w.git('rev-parse', 'HEAD~1'), run('git', ['rev-parse', 'refs/heads/develop'], { cwd: p.bare }), 'rebased on the latest develop');
  assert.equal(entry(p, 'feat/12-bills').state, 'handed-over');
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 12 --repo o/n --add-label to-look')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr create --repo o/n --base develop --head feat/12-bills --title The bills list --body-file ')),
    exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue view 12 --repo o/n')), 'the title is the lead issue\'s');
  assert.deepEqual(done.pullRequest, { number: 7, url: 'https://github.com/o/n/pull/7', opened: true });
  assert.equal(done.base, 'develop');
  assert.equal(done.patch, false);
  assert.equal('manager' in done || 'architect' in done, false, 'the note names no one to send it to: the pull request is the record');
  assert.deepEqual(done.issues, [12]);
  assert.equal(done.commits.length, 1);
  assert.match(noteLines(done)[0], /^Pull request: https:\/\/github\.com\/o\/n\/pull\/7$/);
});

test('the pull request\'s title and body: --title, one Reports line per issue, the walkthrough and the follow-ups Jason kept, each new one filed as a plain issue', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12, 13], message: 'The bills list.\n\nReports: #12, #13' });
  const exec = gh();
  handOver(w.tree, p.data, {
    tests: ['none'], title: 'Bills and due dates', walkthrough: 'https://claude.ai/code/artifact/abc', followUps: ['#20', 'The empty list needs a picture'],
    exec, runTest: tests(),
  });
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr create --repo o/n --base develop --head feat/12-bills --title Bills and due dates --body-file')));
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue view')), false, 'a title given is not looked up');
  // The pull request is opened first, then each follow-up is filed and listed in its body.
  assert.deepEqual(exec.bodies, [
    'Reports: #12\nReports: #13\n\nWalkthrough: https://claude.ai/code/artifact/abc\n\n## Follow-ups\n\nNone.\n',
    'Reports: #12\nReports: #13\n\nWalkthrough: https://claude.ai/code/artifact/abc\n\n## Follow-ups\n\n- #20\n- #21 The empty list needs a picture\n',
  ]);
  // A follow-up in words is filed as a plain issue, with no milestone and no label, linked back to the pull request Jason kept it from (#102); #20 is only linked.
  const filed = exec.calls.filter((c) => c.startsWith('gh issue create'));
  assert.deepEqual(filed, ['gh issue create --repo o/n --title The empty list needs a picture --body Kept by Jason from #12: https://github.com/o/n/pull/7']);
  assert.ok(exec.calls.indexOf(filed[0]) > exec.calls.findIndex((c) => c.startsWith('gh pr create')), 'filed once the pull request is open');
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr edit 7 --repo o/n --body-file ')), exec.calls.join('\n'));
  assert.equal(pullRequestBody({ issues: [12], followUps: [] }), 'Reports: #12\n\n## Follow-ups\n\nNone.\n');
  for (const n of [12, 13]) assert.ok(exec.calls.some((c) => c.startsWith(`gh issue edit ${n} --repo o/n --add-label to-look`)));
});

test("the pull request's title and the follow-ups' link are the lead issue's: the board's first, not the lowest", () => {
  const p = project();
  const w = piece(p, 'feat/48-lighter', { issues: [48, 43, 44], message: 'The lighter workflow.\n\nReports: #48, #43, #44' });
  const exec = gh();
  handOver(w.tree, p.data, { tests: ['none'], followUps: ['The empty list needs a picture'], exec, runTest: tests() });
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue view 48 --repo o/n')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue create') && c.endsWith('Kept by Jason from #48: https://github.com/o/n/pull/7')), exec.calls.join('\n'));
});

test('a pull request already open is kept, its body not rewritten', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const exec = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5' }] });
  const done = handOver(w.tree, p.data, { tests: ['none'], exec, runTest: tests() });
  assert.deepEqual(done.pullRequest, { number: 5, url: 'https://github.com/o/n/pull/5', opened: false });
  assert.equal(exec.calls.some((c) => c.startsWith('gh pr create') || c.startsWith('gh pr edit')), false, exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr list --repo o/n --head feat/12-bills --state open --json number,url,body')));
});

test('a pull request that cannot be opened stops the hand-over after the push, saying to run it again, with no follow-up filed', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const exec = gh({ create: new Error('HTTP 502') });
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], followUps: ['The empty list needs a picture'], exec, runTest: tests() }),
    /feat\/12-bills is pushed, but its pull request could not be opened.*HTTP 502.*run this again/s);
  assert.equal(entry(p, 'feat/12-bills').state, 'building', 'not handed over yet');
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue create')), false, exec.calls.join('\n'));
});

test('a rerun with the pull request open files no follow-up it already lists, and files and lists a new one', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const body = 'Reports: #12\n\n## Follow-ups\n\n- #21 The empty list needs a picture\n';
  const again = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body }] });
  handOver(w.tree, p.data, { tests: ['none'], followUps: ['The empty list needs a picture', '#20'], exec: again, runTest: tests() });
  assert.equal(again.calls.some((c) => c.startsWith('gh issue create')), false, again.calls.join('\n'));
  assert.deepEqual(again.bodies, ['Reports: #12\n\n## Follow-ups\n\n- #21 The empty list needs a picture\n- #20\n']);
  // Listed already, in full: nothing is filed and the body is left as it is.
  const same = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body }] });
  handOver(w.tree, p.data, { tests: ['none'], followUps: ['The empty list needs a picture'], exec: same, runTest: tests() });
  assert.equal(same.calls.some((c) => c.startsWith('gh issue create') || c.startsWith('gh pr edit')), false, same.calls.join('\n'));
});

test('what was dropped as a matter of taste is noted in the pull request and files nothing (#102)', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const exec = gh();
  handOver(w.tree, p.data, { tests: ['none'], dropped: ['`rows` could be named `bills`'], exec, runTest: tests() });
  assert.deepEqual(exec.bodies, ['Reports: #12\n\n## Follow-ups\n\nNone.\n\n## Dropped\n\n- `rows` could be named `bills`\n']);
  assert.equal(exec.calls.some((c) => c.startsWith('gh issue create') || c.startsWith('gh pr edit')), false, exec.calls.join('\n'));
  assert.equal(pullRequestBody({ issues: [12], dropped: ['A name'] }), 'Reports: #12\n\n## Follow-ups\n\nNone.\n\n## Dropped\n\n- A name\n');
  assert.equal(pullRequestBody({ issues: [12] }), 'Reports: #12\n\n## Follow-ups\n\nNone.\n', 'no heading with nothing dropped');
});

test('a rerun with the pull request open notes what is newly dropped once, beside the follow-ups Jason kept since', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const body = 'Reports: #12\n\n## Follow-ups\n\nNone.\n\n## Dropped\n\n- A name\n';
  const again = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body }] });
  handOver(w.tree, p.data, { tests: ['none'], followUps: ['The empty list needs a picture'], dropped: ['A name', 'A comment\'s wording'], exec: again, runTest: tests() });
  assert.deepEqual(again.bodies, ['Reports: #12\n\n## Follow-ups\n\n- #21 The empty list needs a picture\n\n## Dropped\n\n- A name\n- A comment\'s wording\n']);
  assert.deepEqual(again.calls.filter((c) => c.startsWith('gh issue create')),
    ['gh issue create --repo o/n --title The empty list needs a picture --body Kept by Jason from #12: https://github.com/o/n/pull/5']);
  // A body with no Dropped heading gets one at its end; one that lists it all is left as it is.
  const bare = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body: 'Reports: #12\n\n## Follow-ups\n\n- #20\n' }] });
  handOver(w.tree, p.data, { tests: ['none'], dropped: ['A name'], exec: bare, runTest: tests() });
  assert.deepEqual(bare.bodies, ['Reports: #12\n\n## Follow-ups\n\n- #20\n\n## Dropped\n\n- A name\n']);
  // What Jason keeps after all leaves the dropped list.
  const kept = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body: `${body}- A comment's wording\n` }] });
  handOver(w.tree, p.data, { tests: ['none'], followUps: ['A name'], exec: kept, runTest: tests() });
  assert.deepEqual(kept.bodies, ['Reports: #12\n\n## Follow-ups\n\n- #21 A name\n\n## Dropped\n\n- A comment\'s wording\n']);
  const same = gh({ open: [{ number: 5, url: 'https://github.com/o/n/pull/5', body }] });
  handOver(w.tree, p.data, { tests: ['none'], dropped: ['A name'], exec: same, runTest: tests() });
  assert.equal(same.calls.some((c) => c.startsWith('gh pr edit')), false, same.calls.join('\n'));
});

test('the command line takes --dropped, and what it prints next is the one message a piece ends in, its facts kept out of chat (#98)', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const cli = spawnSync(process.execPath, [SCRIPT, '--test', 'none', '--dropped', 'A name', '--dry-run', '--cwd', w.tree, '--data', p.data], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const next = nextLines().join(' ');
  for (const word of [/the result running/, /short list[^.]*file it or let it go/, /"Merge it" button/, /never a question in words/, /record, not for chat/, /finish\.mjs/]) {
    assert.match(next, word);
  }
  assert.doesNotMatch(next, /tell (Jason|him)|in one line/i);
});

test('the hand-back names every job on the branch, ended or running, and the note lists them', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  startJob(p.data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'task 3', log: 'C:/logs/run 3.log', ref: 'thread-3' });
  endJob(p.data, 'o/n', 'feat/12-bills', { ref: 'thread-3', result: 'ok' });
  startJob(p.data, 'o/n', 'feat/12-bills', { agent: 'codex', task: 'task 4' });
  const done = handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() });
  assert.deepEqual(done.jobs, [
    { agent: 'codex', task: 'task 3', result: 'ok', log: 'C:/logs/run 3.log', ref: 'thread-3' },
    { agent: 'codex', task: 'task 4', result: null, log: null, ref: null },
  ]);
  const lines = noteLines(done);
  const at = lines.indexOf('Jobs:');
  assert.ok(at > 0, lines.join('\n'));
  assert.equal(lines[at + 1], '  codex: task 3, ok, log C:/logs/run 3.log, ref thread-3');
  assert.equal(lines[at + 2], '  codex: task 4, running');
});

test('a hand-back with no jobs says so in the note', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const done = handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() });
  assert.deepEqual(done.jobs, []);
  assert.ok(noteLines(done).includes('Jobs: none'));
});

test('a patch rebases on origin/main, opens its pull request into main and says it is a patch', () => {
  const p = project();
  const w = piece(p, 'fix/14-total', { base: 'main', issues: [14] });
  const exec = gh();
  const done = handOver(w.tree, p.data, { tests: ['none'], exec, runTest: tests() });
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr create --repo o/n --base main --head fix/14-total') && c.includes(' --draft')),
    'its pull request goes into main, as a draft the Merge button cannot merge');
  assert.match(exec.bodies[0], /^Ships with ship\.mjs --branch on Jason's yes\.$/m);
  assert.equal(done.patch, true);
  assert.equal(done.base, 'main');
  assert.equal(existsSync(join(w.tree, 'finished.txt')), false, 'no unreleased work from develop');
  assert.equal(w.git('rev-parse', 'HEAD~1'), p.git('rev-parse', 'origin/main'));
});

test('refuses a commit with no Reports line, naming it, and pushes nothing', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { message: 'The bills list.' });
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: ghFake(), runTest: tests() }),
    (err) => /Reports: #n/.test(err.message) && err.message.includes(w.git('rev-parse', '--short', 'HEAD')) && /The bills list\./.test(err.message));
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test('refuses a commit that reports an issue the branch does not answer, naming it, and pushes nothing', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  writeFileSync(join(w.tree, 'menu.txt'), 'menu\n');
  w.git('add', '-A');
  w.git('commit', '-q', '-m', 'The menu fix.\n\nReports: #30');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() }),
    (err) => err.message.includes(`${w.git('rev-parse', '--short', 'HEAD')} "The menu fix."`)
      && /reports #30, which this branch does not answer \(it answers #12\): move that work to its own branch/.test(err.message));
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test('refuses closing words in a commit body', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { message: 'The bills list.\n\nFixes #12\nReports: #12' });
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: ghFake(), runTest: tests() }), /closing word/);
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(closingWords('Closes #3'), true);
  assert.equal(closingWords('resolved #3'), true);
  assert.equal(closingWords('The fix for #3.\n\nReports: #3'), false);
});

test('a rebase that stops on a conflict is aborted and nothing is pushed', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { files: { 'shared.txt': 'mine\n' } });
  commitOn(p.dir, 'develop', { 'shared.txt': 'theirs\n' }, 'Theirs.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: ghFake(), runTest: tests() }),
    (err) => /conflict/.test(err.message) && /shared\.txt/.test(err.message));
  assert.equal(existsSync(join(run('git', ['rev-parse', '--git-dir'], { cwd: w.tree }), 'rebase-merge')), false, 'the rebase is aborted');
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test('refuses with uncommitted changes, and on main or develop', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  writeFileSync(join(w.tree, 'loose.txt'), 'not committed\n');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: ghFake(), runTest: tests() }), /uncommitted|commit everything/i);
  assert.throws(() => handOver(p.dir, p.data, { tests: ['none'], exec: ghFake(), runTest: tests() }), /main/);
});

test('a failing test stops the hand-over before the push', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['node --test test/bills.test.mjs'], exec: ghFake(), runTest: tests(false) }),
    /node --test test\/bills\.test\.mjs/);
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test('without --test it refuses, and --test none hands over saying no tests ran', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  assert.throws(() => handOver(w.tree, p.data, { tests: [], exec: ghFake(), runTest: tests() }), /--test/);
  const r = spawnSync(process.execPath, [SCRIPT, '--cwd', w.tree, '--data', p.data], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--test/);
  const runTest = tests();
  const done = handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest });
  assert.deepEqual(runTest.ran, []);
  assert.deepEqual(done.tests, []);
});

test('without --test, a project with commands.related runs it once on the files the branch changed, its deleted ones left out', () => {
  const p = project({ extra: { commands: { check: 'npm test', related: 'npx vitest related --run {files}' } } });
  commitOn(p.dir, 'develop', { 'old.txt': 'old\n' }, 'An old file.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const w = piece(p, 'feat/12-bills', { files: { 'src/bills.js': 'bills\n', 'src/my bills.js': 'mine\n', 'src/café.js': 'café\n' } });
  w.git('rm', '-q', 'old.txt');
  w.git('commit', '-q', '-m', 'Drop the old file.\n\nReports: #12');
  commitOn(p.dir, 'develop', { 'other.txt': 'more\n' }, 'Another piece.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const runTest = tests();
  const done = handOver(w.tree, p.data, { tests: [], exec: gh(), runTest });
  assert.deepEqual(runTest.ran, ['npx vitest related --run "src/bills.js" "src/café.js" "src/my bills.js"'], 'only the branch\'s own files, not develop\'s, named as they are');
  assert.deepEqual(done.tests, runTest.ran);
});

test('related tests receive each changed file literally through the project shell', () => {
  const related = 'node record.cjs before {files} middle "{files}" after';
  const p = project({ extra: { commands: { check: 'npm test', related } } });
  const files = {
    ' leading space.js': '',
    'src/$HOME and `echo text`.js': '',
    'src/%OS% and !OS!.js': '',
    'src/café & bills.js': '',
    'record.cjs': "require('node:fs').writeFileSync('args.json', JSON.stringify(process.argv.slice(2)))",
  };
  if (process.platform !== 'win32') files['src/quote" and\na newline.js'] = '';
  const w = piece(p, 'feat/12-bills', { files });
  handOver(w.tree, p.data, { tests: [], exec: gh() });
  const args = JSON.parse(readFileSync(join(w.tree, 'args.json'), 'utf8'));
  const expected = Object.keys(files).sort();
  assert.deepEqual(args, ['before', ...expected, 'middle', ...expected, 'after']);
});

test('related test names containing JavaScript replacement patterns stay literal in the hand-over note', () => {
  const file = "src/$$ $& $` $' {files}.js";
  assert.equal(relatedCommand('t {files} then "{files}"', [file]), `t "${file}" then "${file}"`);
});

test('related tests pass paths as positional arguments to sh and refuse unquotable Windows paths', () => {
  const files = ['src/$HOME.js', 'src/`echo text`.js', 'src/quote" and\na newline.js'];
  const sh = relatedShell("t '{files}'", files, 'linux');
  assert.deepEqual(sh.args, ['-c', 't "$@"', 'sh', ...files]);
  for (const name of ['bad"name', 'bad\nname', 'bad\rname']) {
    assert.throws(() => relatedShell('t {files}', [name], 'win32'), /--test/);
  }
});

test('--test wins over commands.related; a branch that changed no file still there runs none', () => {
  const p = project({ extra: { commands: { check: 'npm test', related: 'npx vitest related --run {files}' } } });
  const w = piece(p, 'feat/12-bills');
  const given = tests();
  handOver(w.tree, p.data, { tests: ['node --test test/bills.test.mjs'], exec: gh(), runTest: given });
  assert.deepEqual(given.ran, ['node --test test/bills.test.mjs']);

  const q = project({ extra: { commands: { check: 'npm test', related: 'npx vitest related --run {files}' } } });
  const v = piece(q, 'chore/14-tidy', { files: { 'gone.txt': 'x\n' }, issues: [14] });
  v.git('rm', '-q', 'gone.txt');
  v.git('commit', '-q', '-m', 'Take it out again.\n\nReports: #14');
  const none = tests();
  const done = handOver(v.tree, q.data, { tests: [], exec: gh(), runTest: none });
  assert.deepEqual(none.ran, []);
  assert.deepEqual(done.tests, []);
});

test('a related command too long for the shell stops the hand-over, asking for --test, rather than failing as tests', () => {
  assert.equal(relatedCommand('t {files}', ['a.js', 'b.js'], 20), 't "a.js" "b.js"');
  assert.throws(() => relatedCommand('t {files}', ['a.js', 'b.js'], 10), /2 changed files[\s\S]*too long for the shell[\s\S]*--test/);
  assert.equal(relatedCommand('t {files}', []), null);
});

test('without --test or commands.related it refuses, naming both', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  assert.throws(() => handOver(w.tree, p.data, { tests: [], exec: ghFake(), runTest: tests() }), /--test[\s\S]*commands\.related/);
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
});

test('a branch already pushed has origin/develop merged in, not a rebase, and is pushed again with no force', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  const pushed = w.git('rev-parse', 'HEAD');
  commitOn(p.dir, 'develop', { 'other.txt': 'more\n' }, 'Another piece.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const exec = gh();
  const done = handOver(w.tree, p.data, { tests: ['none'], exec, runTest: tests() });
  assert.equal(onOrigin(p, 'feat/12-bills'), w.git('rev-parse', 'HEAD'));
  assert.equal(w.git('rev-parse', 'HEAD^1'), pushed, 'the pushed commits are kept as they were');
  assert.equal(w.git('rev-parse', 'HEAD^2'), run('git', ['rev-parse', 'refs/heads/develop'], { cwd: p.bare }), 'develop merged in');
  assert.deepEqual(done.commits.map((c) => c.subject), ['The work on feat/12-bills.'], 'the merge commit is skipped by the check');
  assert.equal(done.merged, true);
  assert.match(noteLines(done)[1], /^Branch: feat\/12-bills, origin\/develop merged in$/);
});

test('a branch pushed with a commit past the form hands over: what is pushed is done, and only new commits are checked (#89)', () => {
  const long = `${'An old first line written before the limit came in, '.repeat(3).trim()}.\n\nReports: #12`;
  const p = project();
  const w = piece(p, 'feat/12-bills', { message: long });
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  commitOn(p.dir, 'develop', { 'other.txt': 'more\n' }, 'Another piece.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  const done = handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() });
  assert.equal(onOrigin(p, 'feat/12-bills'), w.git('rev-parse', 'HEAD'));
  assert.equal(done.commits.length, 1);

  writeFileSync(join(w.tree, 'more.txt'), 'more\n');
  w.git('add', '-A');
  w.git('commit', '-q', '--no-verify', '-m', long);
  const before = onOrigin(p, 'feat/12-bills');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() }),
    (err) => /^nothing was pushed/.test(err.message) && err.message.includes(w.git('rev-parse', '--short', 'HEAD')) && /past 100/.test(err.message)
      && err.message.split('\n').length === 2);
  assert.equal(onOrigin(p, 'feat/12-bills'), before);
});

test('a merge of origin/develop that stops on a conflict is undone and nothing is pushed', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { files: { 'shared.txt': 'mine\n' } });
  w.git('push', '-q', '-u', 'origin', 'feat/12-bills');
  const pushed = w.git('rev-parse', 'HEAD');
  commitOn(p.dir, 'develop', { 'shared.txt': 'theirs\n' }, 'Theirs.\n\nReports: #2');
  p.git('push', '-q', 'origin', 'develop');
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() }),
    (err) => /merge of origin\/develop stopped on a conflict/.test(err.message) && /shared\.txt/.test(err.message));
  assert.equal(w.git('rev-parse', 'HEAD'), pushed, 'the merge is undone');
  assert.equal(w.git('status', '--porcelain'), '');
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test('--dry-run moves nothing and says what it would do', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills');
  const head = w.git('rev-parse', 'HEAD');
  const done = handOver(w.tree, p.data, { tests: ['none'], dryRun: true, exec: ghFake(), runTest: tests() });
  assert.equal(done.base, 'develop');
  assert.equal(w.git('rev-parse', 'HEAD'), head);
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
  assert.equal(entry(p, 'feat/12-bills').state, 'building');
});

test("the piece's untracked .superpowers folder does not stop a hand-over, and other untracked work does", () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  mkdirSync(join(w.tree, '.superpowers', 'sdd'), { recursive: true });
  writeFileSync(join(w.tree, '.superpowers', 'sdd', 'ledger.md'), 'Task 1 done\n');
  const done = handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() });
  assert.equal(done.branch, 'feat/12-bills');
  assert.equal(onOrigin(p, 'feat/12-bills'), w.git('rev-parse', 'HEAD'));

  const v = piece(p, 'feat/13-totals', { issues: [13] });
  writeFileSync(join(v.tree, 'left-out.txt'), 'not committed\n');
  assert.throws(() => handOver(v.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() }), /uncommitted changes/);
});

test('a base origin does not have is refused, with nothing pushed: a piece never builds on another (#46)', () => {
  const p = project();
  const w = piece(p, 'feat/15-on-top', { issues: [15] });
  claimPiece(p, 'feat/15-on-top', { issues: [15], base: 'feat/10-under', tree: w.tree });
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec: gh(), runTest: tests() }),
    /origin has no feat\/10-under to rebase on: nothing was pushed/);
  assert.equal(onOrigin(p, 'feat/15-on-top'), null);
});

test('the command line names no one to send the note to', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const done = handOver(w.tree, p.data, { tests: ['none'], dryRun: true, exec: gh() });
  assert.equal(done.pullRequest, null);
  const cli = spawnSync(process.execPath, [SCRIPT, '--test', 'none', '--dry-run', '--cwd', w.tree, '--data', p.data], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /open its pull request/);
  assert.doesNotMatch(cli.stdout, /Architect|release manager|Send this note/);
});

test('a project with no develop is sent to refresh.mjs --pr, and nothing is pushed', () => {
  const q = project({ develop: false });
  const w = piece(q, 'feat/12-bills', { base: 'main', issues: [12] });
  assert.throws(() => handOver(w.tree, q.data, { tests: ['none'], exec: gh() }), /no develop branch: run refresh\.mjs --pr/);
  assert.equal(onOrigin(q, 'feat/12-bills'), null);
});

test('the hand-over says it waits on Jason\'s look and his "merge it", and names no level', () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const done = handOver(w.tree, p.data, { tests: ['none'], dryRun: true, exec: gh() });
  assert.equal('level' in done, false);
});

test("origin that can't say whether the branch was pushed stops the hand-over, with nothing rebased or pushed", () => {
  const p = project();
  const w = piece(p, 'feat/12-bills', { issues: [12] });
  const head = w.git('rev-parse', 'HEAD');
  const fake = gh();
  const exec = (cmd, args, opts) => {
    if (cmd === 'git' && args[0] === 'ls-remote') throw new Error('fatal: unable to access origin');
    return fake(cmd, args, opts);
  };
  assert.throws(() => handOver(w.tree, p.data, { tests: ['none'], exec, runTest: tests() }), /origin can't be reached: nothing was pushed/);
  assert.equal(w.git('rev-parse', 'HEAD'), head);
  assert.equal(onOrigin(p, 'feat/12-bills'), null);
});
