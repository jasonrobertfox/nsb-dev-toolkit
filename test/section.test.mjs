import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAST_LINES, SECTION_END, SECTION_START, earlierLines, extraLines, filledAgentsSection, filledSection, sectionOf }
  from '../plugins/devkit/scripts/lib/section.mjs';

const TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'templates', 'claude-md-section.md'), 'utf8');
const settings = { project: 'Portal', commands: { check: 'npm test' } };

test('filledSection fills the template for the project, with \\n line endings and one at the end', () => {
  const text = filledSection(settings);
  assert.ok(text.startsWith(SECTION_START), text);
  assert.ok(text.trimEnd().endsWith(SECTION_END), text);
  assert.ok(text.endsWith(`${SECTION_END}\n`), 'it ends in one \\n');
  assert.match(text, /## How Portal is worked on/);
  assert.ok(text.includes('`npm test`'), 'the check is filled in');
  assert.doesNotMatch(text, /\{\{|\r/);
  assert.equal(text, `${TEMPLATE.replace(/\r\n/g, '\n').replaceAll('{{project}}', 'Portal').replaceAll('{{check}}', 'npm test')
    .replaceAll('{{live}}', '`main`, `develop` or `production`').trimEnd()}\n`);
  assert.doesNotMatch(TEMPLATE, /\{\{base\}\}/, 'every project has develop: the base is no blank to fill');
});

test('a project is told to cut from, rebase on and open its draft against develop, and that only the scripts push or merge', () => {
  const text = filledSection({ ...settings, branches: { main: 'main', develop: 'develop', production: 'production' } });
  assert.equal(text.match(/`origin\/develop`/g)?.length, 1, text);
  assert.match(text, /cut from `origin\/develop` \(`origin\/main` for a patch\)/);
  assert.match(text, /`hand-over\.mjs` brings the branch up to its base\./);
  assert.doesNotMatch(text, /rebase on `origin\/develop`/);
  assert.match(text, /draft pull request for it against `develop`/);
  assert.match(text, /Never push `main`, `develop` or `production` or run a raw `gh pr merge`[^\n]*"merge it"[^\n]*`finish\.mjs`[^\n]*`ship\.mjs`/);
  assert.doesNotMatch(text, /cut from `origin\/main`|rebase on `origin\/main`/);
  assert.match(text, /Only a request to change something starts work/);
  assert.match(text, /search open and closed[^\n]*Jason's words\./);
  // #98, #102: its steps stay out of chat, and it files only what Jason keeps.
  assert.match(text, /Never report your own steps/);
  assert.match(text, /file only what he keeps/);
  assert.match(text, /One issue lands whole through one pull request/);
  assert.match(text, /Consider a request whole[^\n]*pictures, not documents/);
  assert.match(text, /whole check, `npm test`, runs once, at the release/);
  assert.doesNotMatch(text, /Architect|Integrator|release role|release manager/);
});

test('every project is told develop, even where its settings name none yet: there is no fill with main, and main is only a patch\'s base (#86)', () => {
  for (const which of [filledSection, filledAgentsSection]) {
    const text = which({ ...settings, branches: { main: 'main', develop: null, production: null } });
    assert.match(text, /cut from `origin\/develop` \(`origin\/main` for a patch\)/);
    assert.equal(text.match(/origin\/main/g)?.length, 1, text);
    assert.doesNotMatch(text, /against `main`/);
  }
});

test('sectionOf finds the section in text with Windows line endings, and returns null without one', () => {
  const inFile = `# Portal\r\n\r\nOwn notes.\r\n\r\n${filledSection(settings).replace(/\n/g, '\r\n')}\r\nMore.\r\n`;
  assert.equal(sectionOf(inFile), filledSection(settings).trim());
  assert.equal(sectionOf('# Portal\n\nNo section here.\n'), null);
});

test('extraLines names the section\'s lines the template lacks, with their line numbers in the file', () => {
  const filled = filledSection(settings);
  const own = filled.replace(SECTION_END, `- Our own rule.\n${SECTION_END}`);
  const text = `# Portal\n\nNotes.\n\n${own}\nMore notes.\n`.replace(/\n/g, '\r\n');
  const at = text.split('\r\n').findIndex((l) => l === '- Our own rule.') + 1;
  assert.deepEqual(extraLines(text, settings), [{ line: at, text: '- Our own rule.' }]);
  assert.deepEqual(extraLines(`# Portal\n\n${filled}`, settings), [], 'the template filled for the project');
  const lagging = filled.split('\n').filter((l) => !l.startsWith('- Never write GitHub')).join('\n');
  assert.deepEqual(extraLines(lagging, settings), [], 'a section that only lacks lines of the template');
  assert.deepEqual(extraLines('# Portal\n\nNo section.\n', settings), [], 'no section');
  assert.deepEqual(extraLines(`${SECTION_START}\n## How Portal is worked on\n  \nOwn notes.  \n`, settings), [{ line: 4, text: 'Own notes.' }],
    'a start marker with no end: the text after it, trimmed, blank lines skipped');
});

/** A line an earlier template wrote, with its blank for the base, filled as that template filled it. */
const RETIRED = '- Work on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, cut from `origin/{{base}}`.';

test('extraLines passes over a line an earlier template wrote, its blanks filled any way, and earlierLines names it', () => {
  const filled = filledSection(settings);
  const old = RETIRED.replace('{{base}}', 'main');
  const text = filled.replace(SECTION_END, `${old}\n- Our own rule.\n${SECTION_END}`);
  const at = text.split('\n').indexOf(old) + 1;
  assert.ok(PAST_LINES.includes(RETIRED), 'the line is on the list of earlier lines');
  assert.deepEqual(extraLines(text, settings).map((e) => e.text), ['- Our own rule.']);
  assert.deepEqual(earlierLines(text, settings), [{ line: at, text: old }]);
  assert.deepEqual(earlierLines(filled, settings), [], "the current template's lines are not earlier text");
  assert.deepEqual(earlierLines('# Portal\n\nNo section.\n', settings), []);
});

test("a line the current template wrote with a project value since changed is toolkit text, not the project's own", () => {
  const before = { ...settings, commands: { check: 'npm run typecheck && npm test' } };
  const now = { ...settings, commands: { check: 'npm run typecheck && npm test && npm run build' } };
  for (const [which, fill] of [['claude', filledSection], ['agents', filledAgentsSection]]) {
    const text = fill(before);
    const changed = text.split('\n').filter((l) => l.includes('npm run typecheck && npm test`'));
    assert.equal(changed.length, 1, which);
    assert.deepEqual(extraLines(text, now, which), [], which);
    assert.deepEqual(earlierLines(text, now, which).map((e) => e.text), [changed[0].trim()], which);
  }
});

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const SECTION_TEMPLATES = ['plugins/devkit/templates/claude-md-section.md', 'plugins/devkit/templates/agents-md-section.md'];
/** A template's lines as the list holds them: trimmed, blank lines and the markers left out. */
const templateLines = (text) => text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('<!-- devkit:'));

test("the list of earlier section lines holds every line a committed template had that it no longer has, and nothing else", (t) => {
  const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1e8 });
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') return t.skip('a shallow clone lacks the templates\' history');
  const ever = new Set();
  const missing = [];
  // Each template against its own text: a line gone from one is earlier text there, even where the other template has it now.
  for (const file of SECTION_TEMPLATES) {
    const now = new Set(templateLines(readFileSync(join(REPO, file), 'utf8')));
    for (const sha of git('log', '--format=%H', '--', file).trim().split('\n').filter(Boolean)) {
      let text;
      try {
        text = git('show', `${sha}:${file}`);
      } catch {
        continue; // the commit that took the file away
      }
      for (const line of templateLines(text)) {
        ever.add(line);
        if (!now.has(line) && !PAST_LINES.includes(line) && !missing.includes(line)) missing.push(line);
      }
    }
  }
  missing.sort();
  assert.deepEqual(missing, [], `add these lines to plugins/devkit/templates/past-section-lines.txt:\n${missing.join('\n')}`);
  assert.deepEqual(PAST_LINES.filter((line) => !ever.has(line)), [], 'every listed line was written by a template');
  for (const line of PAST_LINES) {
    assert.ok(line.replace(/\{\{\w+\}\}/g, '').length >= 40, `"${line}" has too little fixed text to be told from a project's own line`);
  }
});

// The AGENTS.md section: the rules Codex (or any agent without the plugin) reads every turn.
const AGENTS_TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'templates', 'agents-md-section.md'), 'utf8');
const split = { project: 'Portal', repo: 'o/portal', acronym: 'P', commands: { check: 'npm test' },
  branches: { main: 'main', develop: 'develop', production: null } };

test('filledAgentsSection fills the AGENTS.md template, with \\n line endings and one at the end', () => {
  const text = filledAgentsSection(split);
  assert.ok(text.startsWith(SECTION_START), text);
  assert.ok(text.endsWith(`${SECTION_END}\n`), 'it ends in one \\n');
  assert.match(text, /Portal/);
  assert.ok(text.includes('`npm test`'), 'the check is filled in');
  assert.doesNotMatch(text, /\{\{|\r/);
  assert.notEqual(AGENTS_TEMPLATE.replace(/\r\n/g, '\n').trim(), text.trim(), 'it is filled');
});

test('the AGENTS.md section says where the toolkit is, with no personal path', () => {
  const text = filledAgentsSection(split);
  assert.ok(text.includes('`../nsb-dev-toolkit/plugins/devkit`'), 'beside the project');
  assert.match(text, /git worktree list/, 'beside the main checkout, which a worktree finds');
  const own = filledAgentsSection({ ...split, project: 'NSB dev toolkit', repo: 'o/nsb-dev-toolkit' });
  assert.ok(own.includes('`plugins/devkit`'), 'in the toolkit itself');
  assert.doesNotMatch(own, /\.\.\/nsb-dev-toolkit/);
  for (const t of [text, own]) {
    assert.ok(t.includes('`${CLAUDE_PLUGIN_ROOT}`') && t.includes('`${CLAUDE_PLUGIN_DATA}`'), 'the two placeholders are explained');
    assert.ok(t.includes('`~/.claude/plugins/data/devkit-nsb`'), 'the data folder, from the home folder');
    assert.match(t, /`DEVKIT_DATA` names where it is set/, 'any run can name its own data folder');
    assert.doesNotMatch(t, /[A-Za-z]:[\\/]|\\Users\\|\/Users\/|Jason Fox|\/home\//, 'no personal path');
  }
});

test('the AGENTS.md section carries the pages, the live branches and the end of a piece for any agent', () => {
  const text = filledAgentsSection(split);
  for (const word of ['STANDARD.md', 'ARCHITECT.md', 'BUILDER.md', 'skills/<name>/SKILL.md', '/devkit:<name>', '/devkit:start-feature',
    'finish.mjs', 'ship.mjs', '`gh pr merge`', '--no-verify', 'DEVKIT_PUSH', 'codex-', 'CODEX_THREAD_ID', 'Reports: #n']) {
    assert.ok(text.includes(word), `the section lacks ${word}`);
  }
  for (const word of ['INTEGRATOR.md', 'refresh.mjs --move', '--as', 'DEVKIT_ROLE', 'release role']) assert.ok(!text.includes(word), `the section says ${word}`);
  assert.match(text, /never push `main`, `develop` or `production`/i, 'the live branches, as {{live}} fills them');
  assert.match(text, /Codex session[^\n]*push(es|ing)? its branch[^\n]*pull request[^\n]*"merge it"[^\n]*finish\.mjs/i, "a Codex session's end");
  assert.match(text, /title[^\n]*start(s|ing)? a session|start(s|ing)? a session[^\n]*title/i, 'what to do in place of a Claude tool call');
  assert.match(text, /own instructions[^\n]*win/);
  assert.match(text, /one question at a time[^\n]*two to four lettered options/);
  assert.match(text, /origin\/develop/, 'work is cut from the base');
});

test('the AGENTS.md section is short: Codex reads it every turn', () => {
  const text = filledAgentsSection(split);
  // 25 lines and 450 words until it carried the values (#102).
  assert.ok(text.trimEnd().split('\n').length <= 30, `${text.trimEnd().split('\n').length} lines`);
  const words = text.split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 575, `${words} words`);
});

test('extraLines compares an AGENTS.md section with its own template', () => {
  const filled = filledAgentsSection(split);
  assert.deepEqual(extraLines(`# Agents\n\n${filled}`, split, 'agents'), []);
  const own = filled.replace(SECTION_END, `- Our own rule.\n${SECTION_END}`);
  assert.deepEqual(extraLines(own, split, 'agents').map((e) => e.text), ['- Our own rule.']);
  assert.ok(extraLines(filled, split).length > 0, 'read against the CLAUDE.md template, it differs');
});
