import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { notes, shipped } from '../plugins/devkit/scripts/release-notes.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'release-notes.mjs');

/** A temp repo on the toolkit, its settings naming the repo nsb/demo. */
function project() {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'), { recursive: true });
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.1.0', project: 'demo', repo: 'nsb/demo', level: 'basics', commands: { check: 'npm test' },
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  repo.commit = (message) => {
    repo.git('commit', '-q', '--allow-empty', '-m', message);
    return repo.git('rev-parse', 'HEAD');
  };
  return repo;
}

/**
 * git runs for real; gh answers from `issues` (number → { title, labels } or an Error).
 * Every call is recorded as [cmd, ...args].
 */
function execWith(issues = {}) {
  const calls = [];
  const exec = (cmd, args, opts) => {
    calls.push([cmd, ...args]);
    if (cmd !== 'gh') return run(cmd, args, opts);
    const n = Number(args[2]);
    const answer = issues[n];
    if (!answer) throw new Error(`gh: issue ${n} not found`);
    if (answer instanceof Error) throw answer;
    return JSON.stringify({ number: n, title: answer.title, labels: (answer.labels ?? []).map((name) => ({ name })) });
  };
  exec.calls = calls;
  return exec;
}

test('from defaults to the latest version tag before to, the same before and after to is tagged', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.git('tag', 'v0.0.9', 'HEAD~1');
  repo.git('tag', 'not-a-version');
  repo.commit('Add the menu\n\nReports: #3');
  // A higher version on a branch that is not part of HEAD does not count.
  repo.git('checkout', '-q', '-b', 'side');
  repo.commit('Side work');
  repo.git('tag', 'v9.0.0');
  repo.git('checkout', '-q', 'main');
  repo.commit('Tidy the code');

  const before = shipped(repo.dir, {}, execWith());
  assert.equal(before.from, 'v0.1.0');
  assert.equal(before.to, 'HEAD');
  assert.deepEqual(before.commits.map((c) => c.subject), ['Add the menu', 'Tidy the code']);

  repo.git('tag', 'v0.2.0');
  const after = shipped(repo.dir, {}, execWith());
  assert.equal(after.from, 'v0.1.0');
  assert.deepEqual(after.commits, before.commits);
});

test('a version tag without the leading v is read too, as next-version reads it', () => {
  const repo = project();
  repo.git('tag', '0.1.0');
  repo.commit('Add the menu\n\nReports: #3');
  const got = shipped(repo.dir, {}, execWith());
  assert.equal(got.from, '0.1.0');
  assert.deepEqual(got.commits.map((c) => c.subject), ['Add the menu']);
});

test('plainText\'s description sits directly on it', () => {
  const source = readFileSync(SCRIPT, 'utf8');
  assert.match(source, /\*\/\nexport const plainText/);
});

test('with no earlier version tag, from is null and the whole history counts', () => {
  const repo = project();
  repo.commit('Add the menu');
  repo.git('tag', 'v0.1.0');
  const got = shipped(repo.dir, {}, execWith());
  assert.equal(got.from, null);
  assert.deepEqual(got.commits.map((c) => c.subject), ['First commit', 'Settings', 'Add the menu']);
  assert.equal(notes(repo.dir, {}, execWith()).split('\n')[0], 'First release.');
});

test('an explicit from and to are used as given', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('One');
  repo.git('tag', 'v0.2.0');
  repo.commit('Two');
  const got = shipped(repo.dir, { from: 'v0.1.0', to: 'v0.2.0' }, execWith());
  assert.equal(got.from, 'v0.1.0');
  assert.equal(got.to, 'v0.2.0');
  assert.deepEqual(got.commits.map((c) => c.subject), ['One']);
});

test('issues come from every Reports line, several numbers on one, ascending, no repeats', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  const a = repo.commit('Add the menu and the footer\n\nReports: #12, #15\nReports: #3');
  const b = repo.commit('Fix the footer again\n\nReports: #15');
  const c = repo.commit('Write about reports: #99 in passing\n\nNo report line here.');
  const got = shipped(repo.dir, {}, execWith());
  assert.deepEqual(got.issues, [3, 12, 15]);
  assert.deepEqual(got.commits, [
    { sha: a, subject: 'Add the menu and the footer', issues: [3, 12, 15] },
    { sha: b, subject: 'Fix the footer again', issues: [15] },
    { sha: c, subject: 'Write about reports: #99 in passing', issues: [] },
  ]);
  assert.deepEqual(got.unreferenced, [{ sha: c, subject: 'Write about reports: #99 in passing' }]);
});

test('merge commits are not listed as unreferenced', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.git('checkout', '-q', '-b', 'feat/4-x');
  const work = repo.commit('Add x\n\nReports: #4');
  repo.git('checkout', '-q', 'main');
  repo.commit('Plain change');
  repo.git('merge', '--no-ff', '-q', '-m', 'Merge feat/4-x', 'feat/4-x');
  const got = shipped(repo.dir, {}, execWith());
  assert.ok(got.commits.some((c) => c.subject === 'Merge feat/4-x'));
  assert.deepEqual(got.unreferenced.map((c) => c.subject), ['Plain change']);
  assert.ok(got.commits.some((c) => c.sha === work));
});

test('notes: what is new, the fixes, and what else changed, each section only when it has lines', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Add the menu\n\nReports: #3');
  repo.commit('Fix the crash\n\nReports: #7');
  repo.commit('Rename a file');
  const exec = execWith({ 3: { title: 'A main menu', labels: ['enhancement'] }, 7: { title: 'The app crashes', labels: ['bug'] } });
  const text = notes(repo.dir, { version: 'v0.2.0' }, exec);
  assert.equal(text, [
    'Changes since v0.1.0.',
    '',
    "## What's new",
    '',
    '- A main menu (#3)',
    '',
    '## Fixes',
    '',
    '- The app crashes (#7)',
    '',
    '## Also changed',
    '',
    '- Rename a file',
    '',
  ].join('\n'));
  assert.ok(exec.calls.some((c) => c.join(' ') === 'gh issue view 3 --repo nsb/demo --json number,title,labels'));

  const onlyFix = project();
  onlyFix.git('tag', 'v0.1.0');
  onlyFix.commit('Fix the crash\n\nReports: #7');
  const fixText = notes(onlyFix.dir, {}, exec);
  assert.ok(!fixText.includes("What's new"));
  assert.ok(!fixText.includes('Also changed'));
  assert.ok(fixText.includes('## Fixes'));
});

test('an issue gh cannot read is listed by its number under What\'s new, and nothing fails', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Add the menu\n\nReports: #3');
  const text = notes(repo.dir, {}, execWith({ 3: new Error('gh: not signed in') }));
  assert.match(text, /## What's new\n\n- #3\n/);
});

test('also changed lists at most 20 subjects, then how many more', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  for (let i = 1; i <= 23; i += 1) repo.commit(`Change ${i}`);
  const text = notes(repo.dir, {}, execWith());
  assert.ok(text.includes('- Change 20\n'));
  assert.ok(!text.includes('- Change 21'));
  assert.ok(text.includes('- and 3 more\n'));
});

test('a hostile issue title goes into the Markdown only, on one line, and into no command', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Add it\n\nReports: #5');
  const title = 'Run $(rm -rf /) and `whoami`\nthen more';
  const exec = execWith({ 5: { title } });
  const text = notes(repo.dir, {}, exec);
  assert.ok(text.includes('- Run $(rm -rf /) and \\`whoami\\` then more (#5)\n'), text);
  for (const call of exec.calls) {
    for (const arg of call) assert.ok(!arg.includes('rm -rf') && !arg.includes('whoami'), `a command carried the title: ${call.join(' ')}`);
  }
});

test('Markdown and HTML in a title render as plain text: no mention, no image, no tag, no code', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Add it\n\nReports: #6');
  const title = 'Hi @someone ![x](http://evil.test/a.png) <details> `code *bold* _it_ [l] # h | t ~s~ a\\b';
  const text = notes(repo.dir, {}, execWith({ 6: { title } }));
  const line = text.split('\n').find((l) => l.endsWith('(#6)'));
  assert.equal(line, '- Hi &#64;someone !\\[x\\](http://evil.test/a.png) \\<details\\> \\`code \\*bold\\* \\_it\\_ \\[l\\] \\# h \\| t \\~s\\~ a\\\\b (#6)');
});

test('commit subjects under Also changed are escaped like titles', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Thanks @name for <details> and [x](http://evil.test/)');
  const text = notes(repo.dir, {}, execWith());
  assert.ok(text.includes('- Thanks &#64;name for \\<details\\> and \\[x\\](http://evil.test/)\n'), text);
});

test('with its settings file missing or invalid, notes lists issues by number and asks gh nothing', () => {
  for (const settings of [null, '{ not json']) {
    const repo = project();
    if (settings === null) repo.git('rm', '-q', '.claude/dev-toolkit.json');
    else writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), settings);
    repo.git('commit', '-q', '-a', '-m', 'Settings changed');
    repo.git('tag', 'v0.1.0');
    repo.commit('Add it\n\nReports: #8');
    const exec = execWith({ 8: { title: 'Never read' } });
    const text = notes(repo.dir, {}, exec);
    assert.match(text, /## What's new\n\n- #8\n/);
    assert.ok(!exec.calls.some((c) => c[0] === 'gh'), 'gh was called');
  }
});

test('the command line prints the Markdown, the JSON, and writes --out', () => {
  const repo = project();
  repo.git('tag', 'v0.1.0');
  repo.commit('Rename a file');
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, ...args], { encoding: 'utf8' });

  const plain = cli();
  assert.equal(plain.status, 0, plain.stderr);
  assert.ok(plain.stdout.startsWith('Changes since v0.1.0.\n'));

  const json = cli('--json');
  assert.equal(json.status, 0, json.stderr);
  assert.equal(JSON.parse(json.stdout).from, 'v0.1.0');

  const out = join(repo.dir, 'notes folder', 'not made yet', 'notes.md');
  const written = cli('--out', out);
  assert.equal(written.status, 0, written.stderr);
  assert.equal(readFileSync(out, 'utf8'), notes(repo.dir, {}, execWith()));

  const wrong = cli('--nonsense');
  assert.notEqual(wrong.status, 0);
});
