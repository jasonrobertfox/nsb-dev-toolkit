import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTION_END, SECTION_START, behind, filledSection, olderVersion, sectionOf } from '../plugins/devkit/scripts/lib/section.mjs';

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
  assert.equal(text, `${TEMPLATE.replace(/\r\n/g, '\n').replaceAll('{{project}}', 'Portal').replaceAll('{{check}}', 'npm test').trimEnd()}\n`);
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
