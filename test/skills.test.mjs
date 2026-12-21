import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentSettings } from '../plugins/devkit/scripts/refresh.mjs';
import { RETIRED as RETIRED_THINGS } from '../plugins/devkit/scripts/lib/retired.mjs';
import { sectionFor, sectionOf } from '../plugins/devkit/scripts/lib/section.mjs';
import { DROPPED_SETTINGS, settingsFrom, validateSettings } from '../plugins/devkit/scripts/lib/settings.mjs';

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

const FIRST_SKILLS = ['start-feature', 'hand-over', 'adopt', 'improve-toolkit', 'cleanup', 'dashboard'];
const SKILLS = [...FIRST_SKILLS, 'ask', 'refresh', 'roadmap', 'architect'];
const PAGES = ['STANDARD.md', 'BUILDER.md', 'ARCHITECT.md'];
const SECTION = 'templates/claude-md-section.md';
/** Every file a session reads as rules. */
const RULE_FILES = [...PAGES, ...SKILLS.map((s) => `skills/${s}/SKILL.md`), 'skills/ask/mockups.md', SECTION, 'templates/agents-md-section.md'];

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

test('a builder reads at most 3,220 words of the toolkit, about half of the 6,303 a work session read before', () => {
  // 3,550 for a day, when the values and the rules of #98 and #102 went in; the sweep against the values brought it back to 3,150 (#108).
  // Fifty more for two rules Jason asked for: a session never acts on the reply judge, and it proceeds on the obvious next step (#101).
  // Twenty more for one he asked for after it: a go-ahead given ahead is his yes for when the work is done (#116).
  // start-work.mjs prints no brief: a builder reads the pages and the hand-over skill.
  const reading = [read('STANDARD.md'), read('BUILDER.md'), read(SECTION), read('skills/hand-over/SKILL.md')];
  const total = reading.reduce((sum, text) => sum + words(text), 0);
  assert.ok(total <= 3220, `a builder reads ${total} words`);
});

test('each page and skill stays under its cap', () => {
  // The section grew by the values list (#102); the standard carries it too, and lost what only set-up or the Architect reads (#108).
  const caps = { 'STANDARD.md': 70, 'BUILDER.md': 55, 'ARCHITECT.md': 35, [SECTION]: 30 };
  for (const [file, cap] of Object.entries(caps)) assert.ok(lines(read(file)) <= cap, `${file} is over ${cap} lines`);
  for (const name of SKILLS) {
    const cap = { adopt: 45, architect: 50 }[name] ?? 40;
    assert.ok(lines(read(`skills/${name}/SKILL.md`)) <= cap, `${name} is over ${cap} lines`);
  }
});

test('the pages, skills and sections together stay under 510 lines and 9,940 words, near where the sweep left them (#108)', () => {
  // 577 lines and 11,370 words at 0.10.1; 501 and 9,726 after the sweep against the values; forty words more for the go-ahead given ahead (#116).
  const files = [...PAGES, ...SKILLS.map((s) => `skills/${s}/SKILL.md`), SECTION, 'templates/agents-md-section.md'];
  const text = files.map((f) => read(f)).join('\n');
  // As `cat … | wc -lw` counts them: every newline is a line.
  const total = files.reduce((sum, f) => sum + (read(f).match(/\n/g)?.length ?? 0), 0);
  assert.ok(total < 510, `${total} lines`);
  assert.ok(words(text) < 9940, `${words(text)} words`);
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
  // One rule each, written once; the two sections are the only copies allowed.
  const rules = {
    'only ship.mjs pushes main (D1)': /Only `scripts\/ship\.mjs` pushes `main`/,
    "a work session's tests (D3)": /only the tests for what (you|it) touch/i,
    'fast-forward only (D5)': /never (by )?stash/i,
    'the Reports line (D8)': /`Reports: #n`/,
    'the decision card (D10)': /two to four, lettered/i,
    'no "done" from Jason (D11)': /no "done" from Jason/i,
    'a flaky test (D15)': /\bflaky\b/i,
    'the local check covers the production build and its checks': /commands\.check[^\n]*production build[^\n]*checks/i,
    'finish what you find (D16)': /not a fence/i,
    'a builder starts its own dev servers (D26)': /starts? (its|your) own dev servers?/i,
    'nothing found is filed by yourself (#102)': /none is filed by yourself/i,
    'only what Jason keeps is filed (#102)': /only what he keeps is filed/i,
    'a session never reports its own steps (#98)': /never reports its own steps/i,
    'what a sweep may remove': /never unmerged work/i,
    'stage files by their paths': /by (its|their) paths?/i,
    'dependency work': /files an issue in that (repo|project)/i,
    'only a request to change starts work': /only a request to change something starts it/i,
    'the request considered whole': /Consider the request whole/,
    'the model check': /check the model/i,
    'a second fix stops the build': /second fix in the same area stops the build/i,
    'a workaround stops the build': /workaround to the model stops the build/i,
    'pictures, not documents': /Pictures, not documents/,
    'a lesson, once': /A lesson, once/,
    'fix forward': /Fix forward/,
    'rules only in tracked files': /rules live only in tracked files/i,
    'the merge is finish.mjs, on the Merge it button': /merges a pull request with the "Merge it" button its session offers/,
    'where Superpowers differs, these pages win': /Superpowers and these pages differ/,
    'never offer what it cannot do': /never offers what it cannot do/i,
    'a release only on "release"': /A release starts only on Jason's "release"/,
    'one issue, one pull request': /One issue lands whole through one pull request/,
  };
  for (const [rule, pattern] of Object.entries(rules)) {
    const where = RULE_FILES.filter((file) => file !== SECTION && file !== 'templates/agents-md-section.md' && pattern.test(read(file)));
    assert.equal(where.length, 1, `${rule} is written in ${where.join(', ') || 'no rule file'}`);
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

test('the ask skill has a fourth size, a page of decisions answered on the page', () => {
  const text = read('skills/ask/SKILL.md');
  for (const word of [/\*\*Page of decisions\*\*/, /templates\/decisions\.html/, /decisions\.mjs" build "<decisions\.json>"/, /numbered/, /lettered/, /answered on the page/, /Pick button/,
    /note under each card/, /Send to Claude/, /copies the answer/, /`db_list` on `picks`/]) {
    assert.match(text, word);
  }
});

test('the old way is gone: no Integrator, no release role, no moving over', () => {
  // Decided 2026-12-18 (#48): one way for every project, with no release role.
  for (const page of ['RELEASE.md', 'WORK.md', 'INTEGRATOR.md']) assert.ok(!existsSync(join(PLUGIN, page)), `${page} is still there`);
  // The toolkit's one list of retired things (the rules check reads it for every project), and a few words its own pages are held to besides.
  const gone = [...RETIRED_THINGS.map((r) => r.pattern), /--from\b/, /\bintents?\b/i, /\bbriefs?\b/i, /plan ready/i, /"split"/];
  for (const file of [...RULE_FILES, '.codex-plugin/plugin.json', '.claude-plugin/plugin.json']) {
    for (const word of gone) assert.doesNotMatch(read(file), word, `${file} says ${word}`);
  }
  // Fix forward (#70): nothing retired is kept as a stub that only points elsewhere, and nothing kept only for old sessions.
  // hooks/toolkit-update.mjs came back on purpose with #91: a running session is told the toolkit changed.
  for (const kept of ['skills/integrator', 'skills/release-manager', 'scripts/drill.mjs']) {
    assert.ok(!existsSync(join(PLUGIN, kept)), `${kept} is still there`);
  }
});

test('the project settings, in the adopt skill, name the related test command and its file placeholder', () => {
  const settings = read('skills/adopt/SKILL.md').split('## What a project has')[1].split('\n## ')[0];
  for (const term of ['commands.related', '{files}', '--test']) {
    assert.ok(settings.includes(term), `What a project has lacks ${term}`);
  }
});

test('the standard is one way: two kinds of session, no release role, the guard and the settings', () => {
  const text = read('STANDARD.md');
  assert.match(text, /^## Sessions/m);
  assert.match(text, /Two kinds: work sessions[^\n]*the Architect[^\n]*There is no release role/);
  for (const word of ['ARCHITECT.md', 'BUILDER.md', 'DEVKIT_PUSH', 'git-hook.mjs', '--no-verify', '`gh pr merge`',
    'finish.mjs', 'ship.mjs', '/code-review', '/security-review', 'CLAUDE.local.md']) {
    assert.ok(text.includes(word), `the standard lacks ${word}`);
  }
  assert.match(text, /Ask only product decisions[^\n]*\. A process question/);
  // #101: a question unsure of its kind is his call; a mixed one is split, its process part decided and the rest asked.
  assert.match(text, /A process question[^\n]*is decided in a line\. Unsure, it is his; split a mixed one, deciding its process part\./);
  assert.match(text, /never a reopen, never a sub-issue/);
  assert.match(text, /one developer[^\n]*no CI runner[^\n]*per-PR/i);
  assert.match(text, /The guard is git's: the `pre-push` hook[^\n]*an edit in the main checkout are rules, not blocked/);
  assert.match(text, /first line at most 100 characters[^\n]*`commit-msg` hook refuses one that is not/);
  assert.match(text.split(/\n## /)[0], /AGENTS\.md/);
});

test('a work session starts from the issue, in a worktree, and never needs the Architect', () => {
  const page = read('BUILDER.md');
  assert.match(page, /open and closed issues[^\n]*Jason's words\./);
  assert.match(page, /main checkout[^\n]*worktree on `develop` before your first edit/);
  assert.match(page, /never needed[^\n]*never send Jason to it/);
  const skill = read('skills/start-feature/SKILL.md');
  for (const word of [/gh issue list --repo <repo> --state all --search/, /start-work\.mjs" --here/, /EnterWorktree/, /BUILDER\.md/, /Title:/]) {
    assert.match(skill, word);
  }
  assert.doesNotMatch(skill, /goes to it, and stop|this session becomes the Architect/);
  // One way in the main checkout: Claude Code's worktree, cut from the default branch (develop), then --here.
  assert.match(skill, /main checkout[^\n]*`EnterWorktree`[^\n]*then[^\n]*--here/);
  assert.doesNotMatch(skill, /`EnterWorktree` with that `path`/);
});

test('the hand-over reviews the branch, opens the pull request, and Jason merges with the Merge it button or his "merge it"', () => {
  const text = read('skills/hand-over/SKILL.md');
  assert.match(text, /--follow-up "<words>\|#<n>"/);
  // #102: taste is dropped and noted; only what Jason kept is filed.
  assert.match(text, /--dropped "<words>"/);
  assert.match(text, /`--follow-up` is only for what Jason kept[^\n]*files words as a plain issue/);
  for (const word of [/`\/code-review <your branch>`/, /hand-over\.mjs" --test/, /Review only/,
    /Decision needed/, /auto-archive/, /"merge it"/, /finish\.mjs" --cwd/, /Codex/, /never a plain push/,
    // The app tracks the branch's first name, so a renamed branch's pull request is bound for the app to watch it (#83).
    /bind the printed pull request where the app's pull-request status names none/,
    // The app's own merge needs GitHub auto-merge, which no project has: the box's reply button sends "merge it" (#90).
    /end the turn with `wrap_up` whose first action is a reply button labelled "Merge it"/, /Never ask for the merge in words alone/,
    /On his "Merge it", the button or his words/,
    // A pull request another merge left conflicting shows "Fix merge conflicts": hand-over.mjs again, never a plain push (#90).
    /"Fix merge conflicts"[^\n]*`hand-over\.mjs` again, then "Merge it" again/]) {
    assert.match(text, word);
  }
  assert.ok(text.indexOf('/code-review') < text.indexOf('hand-over.mjs"'), 'the review comes before the pull request');
  assert.ok(text.indexOf('ports.mjs" give-back') < text.indexOf('hand-over.mjs"'), 'the dev servers stop and the port goes back before the pull request');
});

test('a change to the toolkit is filed with its Architect, from no personal path', () => {
  const text = read('skills/improve-toolkit/SKILL.md');
  assert.doesNotMatch(text, /start-work\.mjs/);
  assert.match(text, /toolkit(''|')s Architect/);
  assert.match(text, /file an issue|files an issue/i);
  assert.doesNotMatch(text, /C:[\\/]|jasonrobertfox/);
});

test('refresh reads the page for its role and brings the sections as a pull request; adopt brings a project on with develop', () => {
  const refresh = read('skills/refresh/SKILL.md');
  for (const word of ['ARCHITECT.md', 'BUILDER.md', 'refresh.mjs" --dry-run', 'refresh.mjs" --pr', 'CLAUDE.local.md', 'CHANGELOG.md']) {
    assert.ok(refresh.includes(word), `refresh lacks ${word}`);
  }
  // Jason is asked once per project, before it runs, with every change named: develop as GitHub's default branch among them.
  assert.match(refresh, /asks? Jason once[^\n]*default branch/);
  // The rules check's lines: tracked ones go in the pull request on his yes, untracked ones are changed by hand on his yes and never committed.
  assert.match(refresh, /rules check[^\n]*--drop-rules[^\n]*never commit/);
  const adopt = read('skills/adopt/SKILL.md');
  assert.doesNotMatch(adopt, /row for `level`/);
  assert.match(adopt, /refresh\.mjs" --pr[^\n]*--project "<Name>" --repo <owner\/name> --acronym <ACR> --check "<command>"/);
  assert.match(adopt, /`develop`/);
  // One path on: refresh's own pull request, merged by its own merge. No raw merge, no hand-made branch or settings file.
  assert.doesNotMatch(adopt, /gh pr merge|git worktree add|names\.mjs" branch|write `\.claude\/dev-toolkit\.json`/);
  assert.match(adopt, /one table/);
});

for (const name of ['adopt', 'refresh']) {
  test(`${name} leaves deploy findings to a separate issue in the project`, () => {
    const skill = read(`skills/${name}/SKILL.md`);
    assert.match(skill, /deploy findings[^\n]*separate issue/i);
    assert.doesNotMatch(skill, /lightest check|ask whether to keep it/);
  });
}

test('the CLAUDE.md section carries the one way for a session with no plugin', () => {
  const text = read(SECTION);
  for (const word of [/Only a request to change something starts work/, /search open and closed/, /pictures, not documents/, /finish\.mjs/, /ship\.mjs/,
    /`gh pr merge`/, /draft pull request/]) {
    assert.match(text, word);
  }
  assert.doesNotMatch(text, /Architect|Integrator|release role/);
});

test('the README names the two kinds of session and no release role', () => {
  const text = read('README.md', REPO);
  for (const word of ['ARCHITECT.md', 'BUILDER.md', 'skills/architect/', 'git-hook.mjs', 'agents-md-section.md', 'decisions.html', 'finish.mjs']) {
    assert.ok(text.includes(word), `the README lacks ${word}`);
  }
  for (const word of [/INTEGRATOR\.md/, /`roles`/, /release role's holder/, /--move/]) assert.doesNotMatch(text, word);
});

test('no rule file quotes Jason with a date', () => {
  for (const file of RULE_FILES) assert.doesNotMatch(read(file), /"[^"\n]{20,}" \(20\d\d-\d\d-\d\d\)/, `${file} quotes Jason`);
});

test('the architect page: Jason starts it, it places issues, starts sessions on "start #n" and runs the release on "release"', () => {
  const text = read('ARCHITECT.md');
  for (const word of [/Jason starts it himself/, /never needed to do work/, /duplicates/, /severity/i, /reproduc/, /backlog/, /"start #n"/,
    /worktree on[^\n]*`develop`[^\n]*detaches it at once/, /Jason's "release", "ship it" or the like, and only that/, /\/security-review/, /`\/devkit:roadmap`/, /`\/devkit:refresh`/]) {
    assert.match(text, word);
  }
  const skill = read('skills/architect/SKILL.md');
  for (const word of [/role\.mjs" architect/, /start-feature #<n>/, /Detach it at once/, /develop\.mjs" --cwd/, /check\.mjs" --cwd "<release checkout>"/,
    /ship\.mjs" --dry-run/, /cleanup\.mjs"[^\n]*--apply/]) {
    assert.match(skill, word);
  }
});

test('the work session page says what it changes in superpowers, in one table', () => {
  const text = read('BUILDER.md');
  assert.match(text, /^## Superpowers/m);
  assert.match(text, /^\| .*\| .*\|$/m);
  assert.match(text, /finishing-a-development-branch \| only as "push and create a pull request", through `\/devkit:hand-over`: no menu, no full suite, no local merge/);
  assert.match(text, /requesting-code-review[^\n]*`\/code-review`/);
  assert.match(text, /\| receiving-code-review \| kept \|/);
  assert.doesNotMatch(text, /subagent-driven-development/, 'a work session builds inline');
  assert.match(text, /brainstorming, writing-plans[^\n]*drawn design and drawn plan[^\n]*never sent to read[^\n]*inline, not asked[^\n]*no companion offer/);
  assert.doesNotMatch(text, /Where Superpowers and this page differ/, 'the line lives in STANDARD.md');
});

test('every skill has its frontmatter, its name and the words a person would say', () => {
  assert.deepEqual(readdirSync(join(PLUGIN, 'skills')).sort(), [...SKILLS].sort(), 'the skills, and no others');
  const triggers = {
    'start-feature': ['start a feature', 'new feature', 'fix #', 'start #'],
    'hand-over': ['hand over', 'ready to ship', 'merge it'],
    architect: ['architect', 'start an architect', 'plan the work', 'next release', 'ship the release', 'release', 'start #'],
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
      if (!existsSync(join(PLUGIN, 'scripts', script))) continue; // a missing script fails the test above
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

test("the toolkit itself is in the current form: its settings and both sections are what refresh would write", () => {
  const text = readFileSync(join(REPO, '.claude', 'dev-toolkit.json'), 'utf8');
  const settings = JSON.parse(text);
  assert.deepEqual(validateSettings(settings), []);
  for (const key of DROPPED_SETTINGS) assert.equal(key in settings, false, key);
  assert.deepEqual(currentSettings(text).changes, [], 'refresh would change nothing in the settings');
  assert.equal(settings.branches.develop, 'develop');
  assert.equal(settings.repo, 'jasonrobertfox/nsb-dev-toolkit');
  assert.equal(settings.commands.check, 'npm test');
  assert.equal(settings.commands.ship, null);
  const filled = settingsFrom(text);
  for (const [file, which] of [['CLAUDE.md', 'claude'], ['AGENTS.md', 'agents']]) {
    assert.equal(sectionOf(readFileSync(join(REPO, file), 'utf8')), sectionFor(which, filled).trim(), `${file}'s section is the template's`);
  }
});

test('the README says what the toolkit is, how it is installed, and names every script, skill and page', () => {
  const text = read('README.md', REPO);
  for (const word of ['never heavier', 'once', 'board', 'merge it', 'npm test',
    'claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"', 'claude plugin install devkit@nsb', 'not yet run']) {
    assert.ok(text.includes(word), `the README lacks ${word}`);
  }
  const scripts = readdirSync(join(PLUGIN, 'scripts')).filter((f) => f.endsWith('.mjs'));
  const lib = readdirSync(join(PLUGIN, 'scripts', 'lib')).filter((f) => f.endsWith('.mjs'));
  for (const file of [...scripts, ...lib.map((f) => `lib/${f}`), ...SKILLS, ...PAGES, 'session-start.mjs']) {
    assert.ok(text.includes(file), `the README's layout lacks ${file}`);
  }
});

test('the changelog has the 0.1.0 entry', () => {
  const text = read('CHANGELOG.md', REPO);
  assert.match(text, /^## 0\.1\.0/m);
  for (const name of FIRST_SKILLS) assert.ok(text.includes(name), `the 0.1.0 entry lacks ${name}`);
});

test('the Architect never builds in its own session, catches up on merges at its start, and names its tools and ranges', () => {
  assert.match(read('ARCHITECT.md'), /never builds in its own session[^\n]*auto-archive[^\n]*starts a work session/);
  const skill = read('skills/architect/SKILL.md');
  assert.match(skill, /finish\.mjs" --after-merge`, in the background/);
  assert.match(skill, /`use_worktree: true`, `source_branch: develop`[^\n]*`start-work\.mjs --here` fast-forwards/);
  assert.match(skill, /`\/security-review`[^\n]*`git diff origin\/main\.\.\.origin\/develop`/);
  assert.doesNotMatch(skill, /--kind patch/, 'a release takes the next minor; a patch is only a patch branch');
  const adopt = read('skills/adopt/SKILL.md');
  assert.match(adopt, /refresh\.mjs" --pr \[--drop-rules\]/);
  assert.doesNotMatch(adopt, /duplicate rules he said to drop go as any change does/);
});

test('both tracked sections send filing, pickup and follow-ups through the same classification step', () => {
  for (const file of [SECTION, 'templates/agents-md-section.md']) {
    const section = read(file);
    assert.match(section, /follow-ups[^\n]*type:[^\n]*area:[^\n]*start-feature/i, file);
  }
  const start = read('skills/start-feature/SKILL.md');
  assert.match(start, /labels\.mjs" classify <n> "<type>" "<area>" --repo <repo>/);
  assert.match(start, /branch[^\n]*feat[^\n]*fix[^\n]*chore/i);
  assert.match(start, /scope changes/i);
  for (const skill of ['hand-over', 'improve-toolkit', 'refresh']) {
    assert.match(read(`skills/${skill}/SKILL.md`), /classif[^\n]*\/devkit:start-feature/i, skill);
  }
});

test('search for the existing follow-up before hand-over can file it', () => {
  assert.match(read('skills/hand-over/SKILL.md'), /`--follow-up`[^\n]*search[^\n]*#<n>/i);
});

test('nothing names the app\'s Merge button: it needs GitHub auto-merge, which no project has, so the merge is finish.mjs (#90)', () => {
  const roots = ['plugins', 'README.md', 'CLAUDE.md', 'AGENTS.md'].map((p) => join(REPO, p));
  const found = [];
  const walk = (path) => {
    if (statSync(path).isDirectory()) { for (const name of readdirSync(path)) if (name !== 'node_modules') walk(join(path, name)); return; }
    if (!/\.(md|mjs|tsx|ts|json)$/.test(path)) return;
    if (/\bMerge button\b/.test(readFileSync(path, 'utf8'))) found.push(path);
  };
  for (const root of roots) if (existsSync(root)) walk(root);
  assert.deepEqual(found, []);
});

// #98: a work session keeps its own steps out of chat. #21 tried it with words alone and the lines grew
// back, so the sign is checked: no sentence a builder reads tells it to speak to Jason, unless the
// sentence itself names a failure, a collision or Jason's own asking.

/** What a work session reads as its rules while it builds a feature. */
const BUILDER_READS = ['STANDARD.md', 'BUILDER.md', 'skills/start-feature/SKILL.md', 'skills/hand-over/SKILL.md', SECTION, 'templates/agents-md-section.md'];
/** A telling: the verb as an order (at a sentence's start, or after a comma, a colon, "and", "then" or "or"). To "say no" is to decline, not to report. */
const TELLS = /(^|[,;:]\s+|\b(?:and|then|or)\s+)(?:then\s+)?(says?(?! no\b)|tells?|informs?|announces?|mentions?)\b/i;
/** What lets a session speak of a step: it failed or collides, or Jason raised it himself. */
const LETS = /\b(fails?|failed|cannot|can't|could not|collides?|conflicts?|not clean|stops?|stopped|refuses?|with none|told|raises?)\b/i;
/** The sentences of `text` that tell a session to report, with nothing that lets it. */
const reports = (text) => text.split(/\r?\n/).flatMap((line) => line.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').split(/(?<=[.!?])\s+/))
  .map((sentence) => sentence.trim()).filter((sentence) => {
    const tells = TELLS.exec(sentence);
    // What lets it comes before the telling: a word after it is no condition.
    return tells && !LETS.test(sentence.slice(0, tells.index));
  });

test('no page, skill or section a work session reads tells it to report a process step (#98)', () => {
  // The sign catches the lines that were there, and lets a failure, a collision and Jason's own asking through.
  for (const was of ['Say its number in one line before any work.', 'Set the title, and tell Jason in one line what it says is under way, if anything.',
    'It merges and runs the after-steps. Tell him in one line.', 'Decide those and say so in a line.', 'Name the branch, then say in one line what else touches the same paths.',
    'Say the branch name in one line, and it never stops there.']) {
    assert.equal(reports(was).length, 1, was);
  }
  for (const fine of ['If getting current is not clean, stop and tell Jason.', 'Told "release", say in one line that a release runs from the Architect\'s session.',
    'Work under way on the same paths collides: tell Jason.', 'Do what it says and run it again.', 'Commits as `STANDARD.md` says.',
    'Finish or say no: nothing parked half done']) {
    assert.deepEqual(reports(fine), [], fine);
  }
  for (const file of BUILDER_READS) assert.deepEqual(reports(read(file)), [], `${file} tells a builder to report a step`);
});

test('chat carries the work: a session never reports its own steps, and talks process when Jason raises it (#98)', () => {
  const standard = read('STANDARD.md').split('## Working with Jason')[1].split('\n## ')[0];
  assert.match(standard, /never reports its own steps \(issue, branch, claim, review, pull request, merge, git\)/);
  assert.match(standard, /its title, the board and the roadmap page/);
  assert.match(standard, /only when it fails or collides/);
  assert.match(standard, /When Jason raises process, it talks process with him/);
  assert.match(standard, /In the toolkit's own project, process is the work/);
  for (const file of [SECTION, 'templates/agents-md-section.md']) {
    assert.match(read(file), /Never report your own steps[^\n]*unless one fails or collides, or Jason raises process/, file);
  }
  const start = read('skills/start-feature/SKILL.md');
  assert.match(start, /touches the same paths[^\n]*collides: tell Jason/);
  assert.doesNotMatch(start, /in one line/);
  const handOver = read('skills/hand-over/SKILL.md');
  assert.match(handOver, /one message, with nothing about your own steps/);
  assert.doesNotMatch(handOver, /in one line/);
  // The Architect speaks only when something waits on Jason or would collide: its catch-up on merges is silent too.
  assert.doesNotMatch(read('skills/architect/SKILL.md'), /say in one line what it did/);
});

test('what a builder finds is fixed, dropped or put to Jason once, and no session files an issue by itself (#102)', () => {
  const page = read('BUILDER.md');
  assert.match(page, /Broken, in what the piece touches or ships[^\n]*fix it here[^\n]*not done until it works/);
  assert.match(page, /matter of taste[^\n]*drop it, noted in the pull request[^\n]*--dropped/);
  assert.match(page, /changes how something works for someone is broken, not taste/);
  assert.match(page, /Worth a talk[^\n]*edge case[^\n]*idea[^\n]*bigger problem elsewhere[^\n]*never added to this piece/);
  assert.match(page, /one message[^\n]*result running[^\n]*short list[^\n]*file it or let it go[^\n]*"Merge it"/);
  const standard = read('STANDARD.md');
  assert.match(standard, /only what he keeps is filed[^\n]*never a reopen, never a sub-issue/);
  assert.match(standard, /backlog holds only what he will pick back up/);
  for (const file of RULE_FILES) {
    assert.doesNotMatch(read(file), /without asking|File each new part|becomes a (new|follow-up) issue|Leftovers and side fixes|file others via|the rest is filed|Link each leftover/i, file);
  }
  const skill = read('skills/hand-over/SKILL.md');
  assert.match(skill, /fix what is broken[^\n]*taste is a `--dropped`/);
  assert.match(skill, /short numbered list[^\n]*"file it" or "let it go"/);
  assert.match(skill, /What he keeps[^\n]*`--follow-up`[^\n]*leaves unanswered[^\n]*let go/);
  for (const file of [SECTION, 'templates/agents-md-section.md']) {
    assert.match(read(file), /Fix what is broken in what your piece touches or ships[^\n]*file only what he keeps/, file);
  }
});

test('the Architect files nothing by itself either: a release\'s findings go on one list, and old follow-ups get one keep-or-close (#102)', () => {
  const page = read('ARCHITECT.md');
  assert.match(page, /filed only on Jason's word/);
  assert.match(page, /What is broken is fixed before the ship/);
  // Jason, 2026-12-20: release work happens on develop in the Architect's session, with nothing extra for him to merge.
  assert.match(page, /Release work is the Architect's own, committed in the release checkout on `develop`[^\n]*Jason merges nothing for it[^\n]*substantive change to a feature goes to a work session/);
  assert.match(read('skills/architect/SKILL.md'), /`CHANGELOG\.md` and commit it in the release checkout/);
  assert.match(page, /short list[^\n]*file or let go/);
  assert.match(page, /"A follow-up from"[^\n]*once[^\n]*keep or close/);
  const skill = read('skills/architect/SKILL.md');
  // Only an issue that starts with the old sentence: one that quotes it, as #102 does, is no follow-up.
  assert.match(skill, /gh issue list --repo <repo> --state open --search "left out of its pull request in:body"[^\n]*startswith\("A follow-up from #"\)/);
  assert.match(skill, /keep or close[^\n]*`\/devkit:ask`/);
  assert.match(skill, /gh issue close <n> --repo <repo> --reason "not planned"/);
  assert.match(skill, /is shipped[^\n]*list from steps 2 and 3[^\n]*file only what he keeps/);
});

test('Jason\'s "release" or "ship it" is the one yes for the whole release: the Architect asks him nothing more on the way (#116)', () => {
  // Jason, 2026-12-20, twice: "when i say 'ship it' or whatever, that is my explicit yes, that means i don't want to be asked or bothered again at every step of the way".
  const page = read('ARCHITECT.md').split('## The release')[1];
  assert.match(page, /Jason's "release", "ship it" or the like, and only that, is his one yes for the whole release/);
  assert.match(page, /`scripts\/ship\.mjs` run straight through, then the report/);
  assert.match(page, /What is broken is fixed before the ship, and comes to him first only when he alone can decide it/);
  assert.match(page, /shown to him after the ship as a short list, each to file or let go/);
  assert.doesNotMatch(page, /yes or no|On his yes, `scripts\/ship\.mjs`|under that line/);
  const skill = read('skills/architect/SKILL.md').replace(/\r\n/g, '\n');
  assert.doesNotMatch(skill, /Ship it\?|Ask Jason one line|In the ship line|so his one yes covers both/);
  const release = skill.split('## The release')[1].split('\n## ')[0];
  assert.match(release, /^5\. Ship, with no question: `node[^\n]*ship\.mjs" --dry-run[^\n]*then without `--dry-run`/m);
  assert.match(release, /^6\. Report in one line: "<version> is shipped: <what it holds in a few words>\."[^\n]*each for him to file or let go/m);
  assert.match(release, /^2\. [^\n]*on the list in step 6\.$/m);
  assert.match(release, /^3\. [^\n]*on the list in step 6\.$/m);
  // The toolkit's own ship: what it newly flags and what its rollout did are in the report after it, never a question before it.
  const toolkit = skill.split('## Shipping the toolkit')[1];
  assert.match(toolkit, /After the ship, show Jason its rollout report: what merged, what the release newly flags/);
  assert.doesNotMatch(toolkit, /rollout\.mjs" --dry-run/);
  // The guard asks nothing about a ship: his word was the yes. A patch and a refresh each take one yes.
  assert.doesNotMatch(read('STANDARD.md'), /ask Jason before each `ship\.mjs`/);
  assert.doesNotMatch(read('STANDARD.md'), /reply judge|Claude hook refuses/);
  assert.match(page, /A patch ships on its own, on Jason's yes to it; one given ahead ships it the moment it is handed over\./);
  // A go-ahead given ahead holds, for every session: "ship it when it is done" and "merge it when you are done" are not asked again.
  assert.match(read('STANDARD.md'), /needs no go-ahead: do it\. One given ahead \("merge it when you are done"\) is his yes for when the work is done\./);
  assert.match(release, /^7\. A patch, on his yes to it, or at its hand-over where he gave the yes ahead: /m);
  assert.match(read('skills/hand-over/SKILL.md'), /a reply button labelled "Merge it" \(a patch: none; its ship is the Architect's; a yes given ahead: none, step 6 at once\)/);
  assert.match(read('skills/refresh/SKILL.md'), /ask Jason once about all proposed changes[^\n]*What he answered on the Architect's rollout list is not asked again\./);
});

test('the values lead the standard as one flat list, and both sections carry the same list (#102)', () => {
  const first = read('STANDARD.md').replace(/\r\n/g, '\n').split(/\n## /)[1];
  assert.match(first, /^Values\n/, 'the first section of the standard');
  assert.match(first, /one that serves none goes/);
  const values = first.split('\n').filter((l) => l.startsWith('- '));
  assert.ok(values.length >= 3 && values.length <= 9, `${values.length} values`);
  // Flat: one level, no groups, no headings inside, no labels in bold.
  assert.doesNotMatch(first, /^[ \t]+[-*] |^#{3,} |\*\*/m);
  for (const file of [SECTION, 'templates/agents-md-section.md']) {
    const section = read(file).replace(/\r\n/g, '\n');
    const at = section.indexOf(values[0]);
    assert.ok(at > 0, `${file} lacks the values`);
    assert.equal(section.slice(at, at + values.join('\n').length), values.join('\n'), `${file} carries the values as the standard lists them`);
    assert.ok(at < section.indexOf('- Only a request to change'), `${file}: the values come before the rules`);
  }
});

test("a drawing's button only fills Jason's message box: the drawing says so, and his own words are asked for in the chat (#109)", () => {
  // 2026-12-20: he pressed "Send list" on a drawn list, typed something else, and believed the list was sent.
  const text = read('skills/ask/SKILL.md');
  assert.match(text, /`show_widget`[^\n]*only puts its text in his message box/);
  assert.match(text, /say so under the buttons[^\n]*after a press[^\n]*press send/);
  assert.match(text, /^- Never ask for his own words in a drawing[^\n]*Ask for words in the chat\.$/m);
});

test('the Architect starts work only in the turn Jason typed, and on any other ends with "Say go and #n starts." (#108)', () => {
  // Jason, 2026-12-20: "i keep getting messages like this: 'the app only starts a session from your own message, so it's waiting as a card'. i don't like that".
  const page = read('ARCHITECT.md');
  assert.match(page, /Jason's typed "start #n", or his pick of an option[^\n]*in that same turn[^\n]*never a second "start it\?"/);
  assert.match(page, /On any other turn[^\n]*tries no start, puts up no card and explains nothing[^\n]*"Say go and #n starts\."/);
  const skill = read('skills/architect/SKILL.md');
  assert.match(skill, /only in a turn Jason's own typed message began[^\n]*try no start, put up no card and explain nothing[^\n]*"Say go and #n starts\."/);
  for (const text of [page, skill]) assert.doesNotMatch(text, /waiting as a card|propose the start/i);
});

test('the standard holds how sessions work: set-up is in the adopt skill, and what only the Architect, a sweep or this project needs is with them (#108)', () => {
  // Jason, 2026-12-20, on the sweep against the values: "C: set-up rules out". A builder reads none of these.
  const standard = read('STANDARD.md');
  for (const gone of [/^## What a project has/m, /templates\/deploy\.yml/, /A sweep removes only/, /A milestone is a release/, /remote controllable/,
    /works the same under Claude Code and Codex/, /`acronym`/, /passing receipt/, /Retire `production`/]) {
    assert.doesNotMatch(standard, gone, `the standard still says ${gone}`);
  }
  const adopt = read('skills/adopt/SKILL.md');
  for (const word of [/^## What a project has/m, /`commands\.check` covers every deploy check/, /only a push to `main`[^\n]*templates\/deploy\.yml[^\n]*Retire `production`/i,
    /`acronym`/, /`builders`/, /`liveFolder`/, /`livePreview`/, /Without a ship command, ask Jason how the project ships/]) {
    assert.match(adopt, word);
  }
  assert.match(read('skills/cleanup/SKILL.md'), /A sweep removes only what is already on `main` or `origin\/develop`[^\n]*never unmerged work/);
  const architect = read('ARCHITECT.md');
  assert.match(architect, /A milestone is a release[^\n]*release planning only, never priority/);
  assert.match(architect, /never raw `commands\.check`[^\n]*passing receipt/);
  // Decided 2026-12-17: whatever is built for the toolkit works the same under any agent's harness. It is this project's own rule.
  for (const own of ['CLAUDE.md', 'AGENTS.md']) {
    const text = read(own, REPO);
    assert.match(text.split('<!-- devkit:end -->')[1], /A change to the toolkit works the same under Claude Code and Codex[^\n]*pages both read[^\n]*scripts any agent runs[^\n]*guard in git[^\n]*never the only way/, own);
  }
});
