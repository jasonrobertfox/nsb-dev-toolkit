import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTION_END, SECTION_START, behind, extraLines, filledSection, olderVersion, sectionOf } from '../plugins/devkit/scripts/lib/section.mjs';

const TEMPLATE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'templates', 'claude-md-section.md'), 'utf8');
const settings = { project: 'Portal', toolkit: '0.2.0', commands: { check: 'npm test' } };

const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
/** A project folder (its name holds a space) whose CLAUDE.md is `claudeMd`, or none. */
function project(claudeMd) {
  const dir = mkdtempSync(join(tmpdir(), 'devkit section '));
  dirs.push(dir);
  mkdirSync(join(dir, '.claude'));
  if (claudeMd !== undefined) writeFileSync(join(dir, 'CLAUDE.md'), claudeMd);
  return dir;
}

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

test('olderVersion compares X.Y.Z versions, and anything else is never older', () => {
  for (const [a, b, older] of [
    ['0.1.9', '0.2.0', true], ['v0.1.9', '0.2.0', true], ['0.9.0', '0.10.0', true],
    ['0.2.0', '0.2.0', false], ['0.10.0', '0.9.0', false], ['devkit', '0.1.0', false], ['0.1.0', undefined, false],
  ]) assert.equal(olderVersion(a, b), older, `${a} vs ${b}`);
});

test('behind: a section that differs from the template, or a toolkit older than projectsNeed', () => {
  const current = project(`# Portal\n\n${filledSection(settings)}`);
  assert.deepEqual(behind(current, settings, '0.2.0'), { section: false, version: false });
  const old = project('# Portal\n\n<!-- devkit:start -->\n- An older rule.\n<!-- devkit:end -->\n');
  assert.deepEqual(behind(old, settings, '0.2.0'), { section: true, version: false });
  assert.deepEqual(behind(project(), settings, '0.2.0'), { section: false, version: false }, 'no CLAUDE.md: adopt adds the section');
  assert.deepEqual(behind(project('# Portal\n'), settings, '0.2.0'), { section: false, version: false }, 'no section: adopt adds it');
  assert.deepEqual(behind(current, settings, '0.3.0'), { section: false, version: true });
  assert.deepEqual(behind(current, settings, '0.1.0'), { section: false, version: false });
});

test('behind compares a CLAUDE.md text it is given, not the folder\'s', () => {
  const old = project('# Portal\n\n<!-- devkit:start -->\nold rules\n<!-- devkit:end -->\n');
  assert.equal(behind(old, settings, '0.2.0').section, true, 'the folder\'s own section is old');
  assert.equal(behind(old, settings, '0.2.0', { claudeMd: `# Portal\n\n${filledSection(settings)}` }).section, false);
  assert.equal(behind(old, settings, '0.2.0', { claudeMd: null }).section, false, 'none where the settings were read: adopt adds it');
  assert.equal(behind(project(), settings, '0.2.0', { claudeMd: '<!-- devkit:start -->\nold rules\n<!-- devkit:end -->' }).section, true);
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
