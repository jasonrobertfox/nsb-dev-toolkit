import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planWork } from '../plugins/devkit/scripts/start-work.mjs';
import { recordArchitect } from '../plugins/devkit/scripts/lib/role.mjs';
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
const SKILLS = [...FIRST_SKILLS, 'ask', 'refresh', 'roadmap', 'architect', 'integrator'];
const PAGES = ['STANDARD.md', 'BUILDER.md', 'ARCHITECT.md', 'INTEGRATOR.md'];
const SECTION = 'templates/claude-md-section.md';
const BRIEF = 'templates/work-brief.md';
/** Every file a session reads as rules. */
const RULE_FILES = [...PAGES, ...SKILLS.map((s) => `skills/${s}/SKILL.md`), 'skills/ask/mockups.md', BRIEF, SECTION];

/**
 * Scripts and flags other pieces of 0.10.0 add, written into the pages against the design's contracts
 * before they land: each passes only while its script is missing or does not take the flag yet, and
 * is checked for real once it does. Take this list out once those pieces are merged.
 */
const COMING = {
  'git-hook.mjs': null,
  'start-work.mjs': ['intent', 'looks', 'architect', 'over-cap'],
  'develop.mjs': ['as'],
  'finish.mjs': ['as'],
  'ship.mjs': ['as'],
  'refresh.mjs': ['move', 'as', 'data'],
};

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
function renderedBrief({ split = false } = {}) {
  const p = project(split ? { extra: { roles: 'split' } } : {});
  const folder = mkdtempSync(join(tmpdir(), 'devkit design '));
  const design = join(folder, '2026-12-11-bills-list-design.md');
  writeFileSync(design, '# Bills list\n');
  try {
    const ask = { type: 'feat', issue: 12, title: 'Bills list', paths: ['src/bills'], design, exec: ghFake() };
    if (!split) return planWork(p.dir, p.data, ask).brief;
    // Where the roles are split: the intent, when Jason looks, and the Architect by title and id.
    recordArchitect(p.data, 'o/n', { sessionId: '0b1c295c-9cdb-4885-92ea-1da297d6fe1b', title: 'Portal Architect · RC v0.2.0' });
    return planWork(p.dir, p.data, { ...ask, design: undefined, intent: design, looks: 'before-merge' }).brief;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('a builder reads at most 3,150 words of the toolkit, half of the 6,303 a work session read before', () => {
  for (const split of [false, true]) {
    const reading = [renderedBrief({ split }), read('STANDARD.md'), read('BUILDER.md'), read(SECTION), read('skills/hand-over/SKILL.md')];
    const total = reading.reduce((sum, text) => sum + words(text), 0);
    assert.ok(total <= 3150, `a builder reads ${total} words${split ? ' where the roles are split' : ''}`);
  }
});

test('each page and skill stays under its cap', () => {
  const caps = { 'STANDARD.md': 70, 'BUILDER.md': 60, 'ARCHITECT.md': 70, 'INTEGRATOR.md': 70, [SECTION]: 20, [BRIEF]: 15 };
  for (const [file, cap] of Object.entries(caps)) assert.ok(lines(read(file)) <= cap, `${file} is over ${cap} lines`);
  for (const name of SKILLS) {
    const cap = { 'release-manager': 60, adopt: 55, architect: 60, integrator: 60 }[name] ?? 45; // adopt is many one-off steps, read once per project
    assert.ok(lines(read(`skills/${name}/SKILL.md`)) <= cap, `${name} is over ${cap} lines`);
  }
});

test('every script, skill and page a rule file names exists', () => {
  for (const file of RULE_FILES) {
    const text = read(file);
    for (const [, script] of text.matchAll(/scripts\/([\w./-]+?\.mjs)/g)) {
      if (COMING[script] === null && !existsSync(join(PLUGIN, 'scripts', script))) continue;
      assert.ok(existsSync(join(PLUGIN, 'scripts', script)), `${file} names scripts/${script}, which does not exist`);
    }
    for (const [, skill] of text.matchAll(/\/devkit:([\w-]+)/g)) {
      assert.ok(SKILLS.includes(skill), `${file} names /devkit:${skill}, which does not exist`);
    }
    for (const [, page] of text.matchAll(/\b([A-Z]+\.md)\b/g)) {
      if (['CLAUDE.md', 'AGENTS.md', 'CHANGELOG.md', 'README.md', 'DEPLOYMENT.md', 'SKILL.md'].includes(page)) continue;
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
    'what a sweep may remove': /never unmerged work/i,
    'stage files by their paths': /by (its|their) paths?/i,
    'dependency work': /files an issue in that (repo|project)/i,
    'the same under any harness': /works the same under Claude Code and Codex/i,
  };
  for (const [rule, pattern] of Object.entries(rules)) {
    const where = RULE_FILES.filter((file) => file !== SECTION && pattern.test(read(file)));
    assert.ok(where.length <= 1, `${rule} is written in ${where.join(', ')}`);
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

test('the old way is gone: no old page, and the release manager is promoted to Architect', () => {
  // Decided 2026-12-17: the old way is not preserved.
  for (const page of ['RELEASE.md', 'WORK.md']) assert.ok(!existsSync(join(PLUGIN, page)), `${page} is still there`);
  const text = read('skills/release-manager/SKILL.md');
  for (const word of [/promoted/, /role\.mjs" take/, /refresh\.mjs" --move --as/, /role\.mjs" drop/, /names\.mjs" architect/, /ARCHITECT\.md/, /\/devkit:architect/]) {
    assert.match(text, word);
  }
  assert.doesNotMatch(text, /level|basics|managed/, 'the promotion asks no level');
  assert.match(read('STANDARD.md'), /has not moved[^\n]*release manager[^\n]*promoted/);
  assert.match(read('BUILDER.md'), /has not moved[^\n]*release manager is the Architect/);
});

test('roles collapse when there is nothing to coordinate', () => {
  const page = read('ARCHITECT.md');
  assert.match(page, /^## When the roles collapse/m);
  assert.match(page, /one piece at a time[^\n]*nothing live/i);
  assert.match(page, /never merges, ships or builds a piece, unless the roles collapse/);
  const skill = read('skills/architect/SKILL.md');
  assert.match(skill, /^## When the roles collapse/m);
  assert.match(skill, /claim[^\n]*your own id/);
  assert.match(skill, /role\.mjs" take[\s\S]*\/devkit:integrator[\s\S]*role\.mjs" drop/);
});

test('the standard is one way, with the roles, the guard and the settings', () => {
  const text = read('STANDARD.md');
  assert.match(text, /^## Roles/m);
  assert.match(text, /^## What a project has/m);
  assert.doesNotMatch(text, /^## Levels and weight/m);
  for (const word of ['`roles`', '"split"', 'ARCHITECT.md', 'BUILDER.md', 'INTEGRATOR.md', 'DEVKIT_ROLE',
    'git-hook.mjs', '--no-verify', '`acronym`', '`builders`', '`liveFolder`']) {
    assert.ok(text.includes(word), `the standard lacks ${word}`);
  }
  assert.match(text, /never a process question/i);
  // Decided 2026-12-17: whatever is built for the toolkit works the same under any agent's harness.
  assert.match(text, /A change to the toolkit works the same under Claude Code and Codex[^\n]*pages both read[^\n]*scripts any agent runs[^\n]*guard in git[^\n]*never the only way/);
  const opening = text.split(/\n## /)[0];
  assert.match(opening, /AGENTS\.md/);
  assert.match(opening, /start line|session-start line/, 'the start line, not the settings file, says which way a project works');
});

test('the hand-over brings a walkthrough, files what is left first, and tells the Architect', () => {
  const text = read('skills/hand-over/SKILL.md');
  for (const word of [/walkthrough/, /Review only/, /Decision needed/, /file each thing you found and did not finish/, /Codex[^\n]*comment/, /Architect/, /Codex jobs?/]) {
    assert.match(text, word);
  }
});

test('a change to the toolkit is filed with its Architect, from no personal path', () => {
  const text = read('skills/improve-toolkit/SKILL.md');
  assert.doesNotMatch(text, /start-work\.mjs/);
  assert.match(text, /toolkit's Architect/);
  assert.match(text, /file an issue|files an issue/i);
  assert.doesNotMatch(text, /C:[\\/]|jasonrobertfox/);
});

test('refresh reads the page for its role, and adopt brings a project in split', () => {
  const refresh = read('skills/refresh/SKILL.md');
  for (const page of ['ARCHITECT.md', 'BUILDER.md', 'INTEGRATOR.md', '/devkit:release-manager']) assert.ok(refresh.includes(page), `refresh lacks ${page}`);
  const adopt = read('skills/adopt/SKILL.md');
  assert.doesNotMatch(adopt, /row for `level`/);
  assert.match(adopt, /"split"/);
  const start = read('skills/start-feature/SKILL.md');
  assert.match(start, /BUILDER\.md/);
  assert.match(start, /brainstorming/);
});

test('the CLAUDE.md section serves both ways: the roles, and a plan approved by the Architect where there is one', () => {
  const text = read(SECTION);
  assert.match(text, /Architect/);
  assert.match(text, /Integrator/);
  assert.doesNotMatch(text, /and then a plan for it/);
});

test('the README names the three roles and the roles setting', () => {
  const text = read('README.md', REPO);
  for (const word of ['ARCHITECT.md', 'INTEGRATOR.md', 'BUILDER.md', 'skills/architect/', 'skills/integrator/', 'git-hook.mjs', 'agents-md-section.md', '`roles`']) {
    assert.ok(text.includes(word), `the README lacks ${word}`);
  }
});

test('no rule file quotes Jason with a date', () => {
  for (const file of RULE_FILES) assert.doesNotMatch(read(file), /"[^"\n]{20,}" \(20\d\d-\d\d-\d\d\)/, `${file} quotes Jason`);
});

test('the architect page places issues, frames what crosses pieces, checks plans and never ships', () => {
  const text = read('ARCHITECT.md');
  for (const word of [/duplicates/, /severity/i, /reproduc/, /backlog/, /ownership/, /merge order/, /subagent/, /never merges/, /docs\/product-decisions\.md/]) {
    assert.match(text, word);
  }
});

test('the integrator page merges what was checked, ships on one line and closes with no question', () => {
  const text = read('INTEGRATOR.md');
  for (const word of [/diffstat/, /deletions/, /fast-forward/, /\.claude\/worktrees\/integrate/, /one review pass/i, /one line/, /patch[^\n]*tells him after/, /no question/]) {
    assert.match(text, word);
  }
});

test('the work and release pages each say what they change in superpowers, in one table', () => {
  for (const page of ['BUILDER.md', 'ARCHITECT.md', 'INTEGRATOR.md']) {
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
    architect: ['architect', 'start an architect', 'plan the work', 'move this project over'],
    integrator: ['integrator', 'merge the finished work', 'ship the release'],
    'release-manager': ['has been promoted', 'the toolkit has changed', 'release manager', 'start a release manager', 'ship the release', 'plan the work', 'next release', 'this is the release session', 'release session'],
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
      if (['work.mjs', 'role.mjs', 'roadmap.mjs', 'look.mjs', 'names.mjs'].includes(script)) continue; // subcommand scripts
      if (!existsSync(join(PLUGIN, 'scripts', script))) continue; // a script still coming: named in COMING, checked by the test above
      const accepted = acceptedFlags(script);
      for (const [, flag] of line.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)) {
        if (!accepted.has(flag) && COMING[script]?.includes(flag)) continue;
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
  for (const word of ['never heavier', 'once', 'board', 'promoted', 'npm test',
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
