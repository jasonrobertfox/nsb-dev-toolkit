import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTION_END, SECTION_START, extraLines, filledAgentsSection, filledSection, sectionOf } from '../plugins/devkit/scripts/lib/section.mjs';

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
    .replaceAll('{{base}}', 'main').replaceAll('{{live}}', '`main` or `production`').trimEnd()}\n`);
});

test('a project with develop is told to cut from, rebase on and open its draft against develop', () => {
  const text = filledSection({ ...settings, level: 'managed', branches: { main: 'main', develop: 'develop', production: 'production' } });
  assert.equal(text.match(/`origin\/develop`/g)?.length, 2, text);
  assert.match(text, /cut from `origin\/develop`/);
  assert.match(text, /rebase on `origin\/develop`/);
  assert.match(text, /draft pull request for it against `develop`/);
  assert.match(text, /never push `main`, `develop` or `production`/);
  assert.doesNotMatch(text, /cut from `origin\/main`|rebase on `origin\/main`/);
});

test('a project without develop is told main, as before', () => {
  const text = filledSection({ ...settings, level: 'basics', branches: { main: 'main', develop: null, production: null } });
  assert.match(text, /cut from `origin\/main`/);
  assert.match(text, /rebase on `origin\/main`/);
  assert.match(text, /draft pull request for it against `main`/);
  assert.match(text, /never push `main` or `production`/);
  assert.doesNotMatch(text, /develop/);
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

// The AGENTS.md section: the rules Codex (or any agent without the plugin) reads every turn.
const AGENTS_TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'templates', 'agents-md-section.md'), 'utf8');
const split = { project: 'Portal', repo: 'o/portal', roles: 'split', acronym: 'P', commands: { check: 'npm test' },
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
    assert.match(t, /`DEVKIT_DATA` names where it is set/, 'a drill, or any run, can name its own data folder');
    assert.doesNotMatch(t, /[A-Za-z]:[\\/]|\\Users\\|\/Users\/|Jason Fox|\/home\//, 'no personal path');
  }
});

test('the AGENTS.md section carries the roles, the live branches and the hand-back for any agent', () => {
  const text = filledAgentsSection(split);
  for (const word of ['STANDARD.md', 'ARCHITECT.md', 'BUILDER.md', 'INTEGRATOR.md', 'skills/<name>/SKILL.md', '/devkit:<name>',
    'develop.mjs', 'finish.mjs', 'ship.mjs', 'refresh.mjs --move', '--as', '--no-verify', 'DEVKIT_ROLE', 'codex-', 'CODEX_THREAD_ID', 'Reports: #n']) {
    assert.ok(text.includes(word), `the section lacks ${word}`);
  }
  assert.match(text, /never push `main`, `develop` or `production`/i, 'the live branches, as {{live}} fills them');
  assert.match(text, /Codex builder[^\n]*push(es|ing)? its branch[^\n]*comment/i, "a Codex builder's hand-back");
  assert.match(text, /title[^\n]*start(s|ing)? a session|start(s|ing)? a session[^\n]*title/i, 'what to do in place of a Claude tool call');
  assert.match(text, /own instructions[^\n]*win/);
  assert.match(text, /one question at a time[^\n]*two to four lettered options/);
  assert.match(text, /origin\/develop/, 'work is cut from the base');
});

test('the AGENTS.md section is short: Codex reads it every turn', () => {
  const text = filledAgentsSection(split);
  assert.ok(text.trimEnd().split('\n').length <= 25, `${text.trimEnd().split('\n').length} lines`);
  const words = text.split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 450, `${words} words`);
});

test('extraLines compares an AGENTS.md section with its own template', () => {
  const filled = filledAgentsSection(split);
  assert.deepEqual(extraLines(`# Agents\n\n${filled}`, split, 'agents'), []);
  const own = filled.replace(SECTION_END, `- Our own rule.\n${SECTION_END}`);
  assert.deepEqual(extraLines(own, split, 'agents').map((e) => e.text), ['- Our own rule.']);
  assert.ok(extraLines(filled, split).length > 0, 'read against the CLAUDE.md template, it differs');
});
