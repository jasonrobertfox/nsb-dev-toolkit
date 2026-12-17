import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planWork } from '../plugins/devkit/scripts/start-work.mjs';
import { validateSettings } from '../plugins/devkit/scripts/lib/settings.mjs';
import { ghFake, project } from './helpers.mjs';

// The rules are pinned by their size, the commands they name and a few words
// that must never come back, not by their phrases: a change of wording
// touches one file. Each rule lives in one page; the CLAUDE.md section is
// the one copy allowed, for cloud sessions.

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(REPO, 'plugins', 'devkit');

/** A file's text, by its path inside the plugin folder (or inside `root`). */
export function read(relPath, root = PLUGIN) {
  return readFileSync(join(root, relPath), 'utf8');
}

const FIRST_SKILLS = ['start-feature', 'hand-over', 'release-manager', 'adopt', 'improve-toolkit', 'cleanup', 'dashboard'];
const SKILLS = [...FIRST_SKILLS, 'ask', 'refresh', 'roadmap'];
const PAGES = ['STANDARD.md', 'WORK.md', 'RELEASE.md', 'BUILDER.md'];
/** The old release manager's own files, kept whole until every project has moved: counted apart in the one-place test. */
const OLD_RELEASE = ['RELEASE.md', 'skills/release-manager/SKILL.md'];
const SECTION = 'templates/claude-md-section.md';
const BRIEF = 'templates/work-brief.md';
/** Every file a session reads as rules. */
const RULE_FILES = [...PAGES, ...SKILLS.map((s) => `skills/${s}/SKILL.md`), 'skills/ask/mockups.md', BRIEF, SECTION];

/** Words, as `wc -w` counts them. */
const words = (text) => text.split(/\s+/).filter(Boolean).length;
const lines = (text) => text.trimEnd().split(/\r?\n/).length;

/** The `key: value` pairs of a file's leading `---` block; indented lines continue the value above. */
function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!block) return null;
  const fields = {};
  let key = null;
  for (const line of block[1].split(/\r?\n/)) {
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (pair) {
      key = pair[1];
      fields[key] = pair[2];
    } else if (key && /^\s+\S/.test(line)) {
      fields[key] += ` ${line.trim()}`;
    }
  }
  return fields;
}

/** A brief as start-work prints it for a managed piece, in a temp project. */
function renderedBrief() {
  const p = project();
  const folder = mkdtempSync(join(tmpdir(), 'devkit design '));
  const design = join(folder, '2026-12-11-bills-list-design.md');
  writeFileSync(design, '# Bills list\n');
  try {
    return planWork(p.dir, p.data, { type: 'feat', issue: 12, title: 'Bills list', paths: ['src/bills'], design, exec: ghFake() }).brief;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('a builder reads at most 3,150 words of the toolkit, half of the 6,303 a work session read before', () => {
  const reading = [renderedBrief(), read('STANDARD.md'), read('BUILDER.md'), read(SECTION), read('skills/hand-over/SKILL.md')];
  const total = reading.reduce((sum, text) => sum + words(text), 0);
  assert.ok(total <= 3150, `a builder reads ${total} words`);
});

test('a work session in a project that has not moved reads at most 3,500 words: the builder\'s and its differences', () => {
  const reading = [renderedBrief(), read('STANDARD.md'), read('BUILDER.md'), read('WORK.md'), read(SECTION), read('skills/hand-over/SKILL.md')];
  const total = reading.reduce((sum, text) => sum + words(text), 0);
  assert.ok(total <= 3500, `a work session reads ${total} words`);
});

test('each page and skill stays under its cap', () => {
  const caps = { 'STANDARD.md': 70, 'WORK.md': 30, 'RELEASE.md': 100, 'BUILDER.md': 60, [SECTION]: 20, [BRIEF]: 15 };
  for (const [file, cap] of Object.entries(caps)) assert.ok(lines(read(file)) <= cap, `${file} is over ${cap} lines`);
  for (const name of SKILLS) {
    const cap = { 'release-manager': 60, adopt: 55 }[name] ?? 45; // adopt is many one-off steps, read once per project
    assert.ok(lines(read(`skills/${name}/SKILL.md`)) <= cap, `${name} is over ${cap} lines`);
  }
});

test('every script, skill and page a rule file names exists', () => {
  for (const file of RULE_FILES) {
    const text = read(file);
    for (const [, script] of text.matchAll(/scripts\/([\w./-]+?\.mjs)/g)) {
      assert.ok(existsSync(join(PLUGIN, 'scripts', script)), `${file} names scripts/${script}, which does not exist`);
    }
    for (const [, skill] of text.matchAll(/\/devkit:([\w-]+)/g)) {
      assert.ok(SKILLS.includes(skill), `${file} names /devkit:${skill}, which does not exist`);
    }
    for (const [, page] of text.matchAll(/\b([A-Z]+\.md)\b/g)) {
      if (['CLAUDE.md', 'CHANGELOG.md', 'README.md', 'DEPLOYMENT.md', 'SKILL.md'].includes(page)) continue;
      assert.ok(existsSync(join(PLUGIN, page)), `${file} names ${page}, which is not a page`);
    }
  }
});

test('words that must never come back', () => {
  // No role requires a model: the session that starts another picks it by the work.
  const banned = [/\blanded\b/i, /`handed-over`/, /`in-release`/, /release\/vX\.Y/, /Keep sweep/i, /--force\b/, /oneAtATime[^\n]*says in one line/,
    /\bFable\b/, /\bOpus\b/, /\bSonnet\b/, /\bruns on (the )?(strongest|newest|latest)/i];
  for (const file of RULE_FILES) {
    const text = read(file);
    for (const word of banned) assert.doesNotMatch(text, word, `${file} says ${word}`);
  }
});

test('each rule lives in one place', () => {
  // One rule each, as the audit counts them most often (D1 to D26); the section is the one copy allowed.
  const rules = {
    'never pushing main (D1)': /never push(es)? `main`/i,
    "a work session's tests (D3)": /only the tests for what (you|it) touch/i,
    'a clash at merge (D4)': /resolves? (any|the|a) clash/i,
    'fast-forward only (D5)': /never (by )?stash/i,
    "waiting for Jason's OK on the plan (D6)": /wait(s)? for (Jason's|his) OK/i,
    'the one note (D7)': /only message/i,
    'the Reports line (D8)': /`Reports: #n`/,
    'the decision card (D10)': /two to four, lettered/i,
    'no "done" from Jason (D11)': /no "done" from Jason/i,
    'a flaky test (D15)': /\bflaky\b/i,
    'finish what you find (D16)': /not a fence/i,
    'a builder starts its own dev servers (D26)': /starts? (its|your) own dev servers?/i,
    'a different feature filed without asking': /no milestone and no label/i,
  };
  // The old release manager's files are kept whole until every project has moved, so they are counted apart.
  for (const [rule, pattern] of Object.entries(rules)) {
    for (const files of [RULE_FILES.filter((f) => !OLD_RELEASE.includes(f)), OLD_RELEASE]) {
      const where = files.filter((file) => file !== SECTION && pattern.test(read(file)));
      assert.ok(where.length <= 1, `${rule} is written in ${where.join(', ')}`);
    }
  }
});

test('"one question at a time" is only in the two section templates', () => {
  // How to ask Jason is his own instructions' to say (#27); the sections carry it for a session without them.
  const sections = [SECTION, 'templates/agents-md-section.md'];
  for (const file of RULE_FILES.filter((f) => !sections.includes(f))) {
    assert.doesNotMatch(read(file), /one question at a time/i, `${file} says how many questions to ask`);
  }
  assert.doesNotMatch(read('README.md', REPO), /one question at a time/i, 'the README says how many questions to ask');
});

test("how to ask Jason is his own instructions' to say", () => {
  const standard = read('STANDARD.md');
  assert.doesNotMatch(standard, /^## Asking Jason/m);
  assert.equal(standard.split('\n').filter((l) => /own instructions[^\n]*\/devkit:ask/.test(l)).length, 1, 'one pointer line');
  const ask = read('skills/ask/SKILL.md').replace(/^---[\s\S]*?\n---\r?\n/, '').trim();
  assert.match(ask.split('\n').find((l) => l && !l.startsWith('#')), /own instructions/);
  const section = read(SECTION);
  assert.match(section, /own instructions[^\n]*win/);
  assert.match(section, /one question at a time[^\n]*two to four lettered options/);
});

test('the ask skill has a fourth size, a page of decisions', () => {
  const text = read('skills/ask/SKILL.md');
  for (const word of [/\*\*Page of decisions\*\*/, /templates\/roadmap\.html/, /numbered/, /lettered/, /answered in one line/]) {
    assert.match(text, word);
  }
});

test('the old way is headed as the way of a project that has not moved', { todo: 'the new pages and skills land first' }, () => {
  const heads = { 'RELEASE.md': /ARCHITECT\.md[^\n]*INTEGRATOR\.md/, 'WORK.md': /BUILDER\.md/, 'skills/release-manager/SKILL.md': /\/devkit:architect/ };
  for (const [file, next] of Object.entries(heads)) {
    const body = read(file).replace(/^---[\s\S]*?\n---\r?\n/, '');
    const first = body.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#'));
    assert.match(first, /`roles`/, `${file} does not say which projects it is for`);
    assert.match(first, /not moved/, `${file} is not headed as the old way`);
    assert.match(first, next, `${file} does not name the new way`);
  }
});

test('the work and release pages each say what they change in superpowers, in one table', () => {
  for (const page of ['WORK.md', 'RELEASE.md', 'BUILDER.md']) {
    const text = read(page);
    assert.match(text, /^## Superpowers/m, `${page} has no superpowers section`);
    assert.match(text, /^\| .*\| .*\|$/m, `${page} has no table`);
  }
});

test('every skill has its frontmatter, its name and the words a person would say', () => {
  assert.deepEqual(readdirSync(join(PLUGIN, 'skills')).sort(), [...SKILLS].sort(), 'the skills, and no others');
  const triggers = {
    'start-feature': ['start a feature', 'new feature', 'fix #'],
    'hand-over': ['hand over', 'ready to ship'],
    'release-manager': ['release manager', 'start a release manager', 'ship the release', 'plan the work', 'next release', 'this is the release session', 'release session'],
    ask: ['AskUserQuestion', 'next-step box', 'screen', 'layout', 'where something sits', 'never ASCII art'],
    refresh: ['the toolkit has been updated', 'refresh yourself', 'use the latest rules', 'refresh to the latest toolkit'],
    adopt: ['bring this project up to standard', 'integrate our best practices toolkit', 'adopt the toolkit', 'new project'],
    'improve-toolkit': ['improve the toolkit', 'change the toolkit', 'fix the toolkit'],
    cleanup: ['clean up', 'sweep', 'stale worktrees', 'old branches'],
    dashboard: ['dashboard', 'where does everything stand'],
    roadmap: ['make a roadmap', 'outstanding work', 'plan the next release'],
  };
  for (const name of SKILLS) {
    const fields = frontmatter(read(`skills/${name}/SKILL.md`));
    assert.ok(fields, `${name}: SKILL.md has no frontmatter`);
    assert.equal(fields.name, name);
    for (const t of triggers[name]) assert.ok(fields.description.includes(t), `${name}: description lacks "${t}"`);
  }
});

/** The options a script's command line accepts, read from its source. */
function acceptedFlags(script) {
  const source = read(join('scripts', script));
  const flags = new Set();
  for (const [, list] of source.matchAll(/const (?:VALUED|SWITCHES) = \[([^\]]*)\]/g)) {
    for (const [, name] of list.matchAll(/'([\w-]+)'/g)) flags.add(name);
  }
  for (const [, name] of source.matchAll(/name === '([\w-]+)'/g)) flags.add(name);
  for (const [, name] of source.matchAll(/'--([\w-]+)'/g)) flags.add(name);
  // And every flag its usage lines name.
  for (const line of source.split('\n').filter((l) => l.startsWith('//') && /Usage|node |\[--/.test(l))) {
    for (const [, name] of line.matchAll(/--([a-z][\w-]*)/g)) flags.add(name);
  }
  return flags;
}

test('every flag a rule file gives a script is one the script accepts', () => {
  for (const file of RULE_FILES) {
    const text = read(file);
    for (const [line, script] of text.matchAll(/scripts\/([\w-]+\.mjs)[^`\n]*/g)) {
      if (script === 'work.mjs' || script === 'role.mjs' || script === 'roadmap.mjs' || script === 'look.mjs') continue; // subcommand scripts
      const accepted = acceptedFlags(script);
      for (const [, flag] of line.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)) {
        assert.ok(accepted.has(flag), `${file} gives ${script} --${flag}, which it does not accept`);
      }
    }
  }
});

test('no rule file pushes main or develop with a git command: the scripts do that', () => {
  for (const file of RULE_FILES) {
    const commands = [...read(file).matchAll(/`(git [^`]*)`|^\s+(git .*)$/gm)].map((m) => m[1] ?? m[2]);
    for (const c of commands) {
      assert.ok(!(/\bpush\b/.test(c) && /(^|[\s:/])(main|develop)(\s|$)/.test(c)), `${file} runs ${c}`);
    }
  }
});

test("the toolkit's own settings file is managed, light, and valid", () => {
  const settings = JSON.parse(readFileSync(join(REPO, '.claude', 'dev-toolkit.json'), 'utf8'));
  assert.deepEqual(validateSettings(settings), []);
  assert.equal(settings.level, 'managed');
  assert.equal(settings.shipping, 'light');
  assert.equal(settings.repo, 'jasonrobertfox/nsb-dev-toolkit');
  assert.equal(settings.commands.check, 'npm test');
  assert.equal(settings.commands.ship, null);
  // Kept until 0.8.0 is live: 0.7.x's scripts, which the release manager runs on develop until then, require it. Nothing reads it.
  assert.match(settings.toolkit, /^\d+\.\d+\.\d+$/);
});

test('the README says what the toolkit is, how it is installed, and names every script, skill and page', () => {
  const text = read('README.md', REPO);
  for (const word of ['light', 'full', 'once', 'board', 'release manager', 'npm test',
    'claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"', 'claude plugin install devkit@nsb', 'not yet run']) {
    assert.ok(text.includes(word), `the README lacks ${word}`);
  }
  const scripts = readdirSync(join(PLUGIN, 'scripts')).filter((f) => f.endsWith('.mjs'));
  const lib = readdirSync(join(PLUGIN, 'scripts', 'lib')).filter((f) => f.endsWith('.mjs'));
  for (const file of [...scripts, ...lib.map((f) => `lib/${f}`), ...SKILLS, ...PAGES, 'session-start.mjs', 'guard.mjs', 'toolkit-update.mjs']) {
    assert.ok(text.includes(file), `the README's layout lacks ${file}`);
  }
});

test('the changelog has the 0.1.0 entry', () => {
  const text = read('CHANGELOG.md', REPO);
  assert.match(text, /^## 0\.1\.0/m);
  for (const name of FIRST_SKILLS) assert.ok(text.includes(name), `the 0.1.0 entry lacks ${name}`);
});
