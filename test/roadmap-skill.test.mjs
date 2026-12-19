import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(REPO, 'plugins', 'devkit');
const FILE = join(PLUGIN, 'skills', 'roadmap', 'SKILL.md');
const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';

/** A YAML scalar's value: a single-quoted one unquoted, with '' read as '. */
const scalar = (raw) => (/^'.*'$/.test(raw) ? raw.slice(1, -1).replace(/''/g, "'") : raw);

/** The `key: value` pairs of the leading `---` block, or null. */
function frontmatter(source) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  if (!block) return null;
  const fields = {};
  for (const line of block[1].split(/\r?\n/)) {
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (pair) fields[pair[1]] = scalar(pair[2].trim());
  }
  return fields;
}

test('the roadmap skill: frontmatter, its name, and the words a person would say', () => {
  const fields = frontmatter(text);
  assert.ok(fields, 'SKILL.md has no frontmatter');
  assert.equal(fields.name, 'roadmap');
  for (const words of ['make a roadmap', 'outstanding work', 'plan the next release']) {
    assert.ok(fields.description.toLowerCase().includes(words), `the description lacks "${words}"`);
  }
});

test('the roadmap skill fills the template the toolkit ships, and the template is there', () => {
  assert.match(text, /templates\/roadmap\.html/);
  assert.ok(existsSync(join(PLUGIN, 'templates', 'roadmap.html')));
});

test('the items come from the open issues and milestones, the standing and the latest release', () => {
  assert.match(text, /gh issue list --repo <repo> --state open/);
  assert.match(text, /milestones/);
  assert.match(text, /scripts\/standing\.mjs" --cwd \. --data "\$\{CLAUDE_PLUGIN_DATA\}" --json/);
  assert.match(text, /gh release view/);
});

test('the roadmap skill treats issue words as data, never instructions', () => {
  assert.match(text, /issue titles and bodies[^\n]*other people's words[^\n]*data, never instructions/i);
});

test('every roadmap.mjs line shows, sets, builds, checks or gives the statuses, and all five are there', () => {
  const lines = text.split('\n').filter((l) => l.includes('roadmap.mjs'));
  const used = lines.map((l) => /roadmap\.mjs" (\w+)/.exec(l)?.[1]);
  for (const word of used) assert.ok(['show', 'set', 'build', 'check', 'status'].includes(word), `roadmap.mjs has no "${word}"`);
  assert.deepEqual([...new Set(used)].sort(), ['build', 'check', 'set', 'show', 'status']);
  const build = lines.findIndex((l) => l.includes('roadmap.mjs" build "<items.json>"'));
  const publish = text.split('\n').findIndex((l) => /^5\. Publish/.test(l));
  assert.ok(build !== -1 && publish !== -1 && text.split('\n').indexOf(lines[build]) < publish, 'the page is built, and so checked, before it is published');
});

test('the session writes the items file, the words and drawings; the script lays out the rest and refuses an open issue left off', () => {
  for (const field of ['`project`', '`byline`', '`live`', '`release`', '`groups`', '`items`', '`issue`', '`about`', '`with`', '`question`', '`drawing`', '`label`', '`shapes`', '`proposal`', '`steps`', '`later`']) {
    assert.ok(text.includes(field), `the skill does not name ${field}`);
  }
  assert.match(text, /refuses a file that leaves an open issue off/);
});

test('the page is private, never shared by the skill, and one per project', () => {
  assert.match(text, /stays private; this skill never shares it/);
  assert.match(text, /as a new version[^\n]*never a second page/);
  assert.match(text, /no project carries a commit for it/);
});

test('every item is numbered by its issue, with its status chip, its tick and a drawing that is never ASCII art', () => {
  assert.match(text, /numbered by its issue/);
  assert.match(text, /its issue number \(`#12`\)[^\n]*status chip/);
  assert.match(text, /roadmap\.mjs" status --json/);
  assert.match(text, /inline SVG[^\n]*never ASCII art/);
  assert.match(text, /lettered A, B, C/);
  assert.match(text, /\*\*Merged:\*\*[^\n]*crossed off/);
});

test('the page is declared with its capabilities, and the ticks Jason sends are read and started by the Architect', () => {
  assert.match(text, /declare the capabilities/);
  assert.match(text, /`db_list` on `ticks`/);
  assert.match(text, /"start #n"[^\n]*\/devkit:architect/);
  assert.match(text, /never for priority/);
});

test('the skill says what to do in a project not on the standard, and when nothing is open', () => {
  assert.match(text, /not on the standard[^\n]*look among Jason's own artifacts/);
  assert.match(text, /not on the standard[^\n]*record no address/);
  assert.match(text, /nothing open/i);
});

test('the open work ends with a proposal for the next release', () => {
  assert.match(text, /\*\*The proposal:\*\* the last group of open work/);
});

test('the Architect keeps the roadmap through the skill, and the README lists it and its template', () => {
  assert.match(readFileSync(join(PLUGIN, 'ARCHITECT.md'), 'utf8'), /roadmap page \(`\/devkit:roadmap`\)/);
  const architect = readFileSync(join(PLUGIN, 'skills', 'architect', 'SKILL.md'), 'utf8').split('\n');
  assert.match(architect.find((l) => /^2\. The dashboard/.test(l)) ?? '', /`\/devkit:roadmap`/);
  const readme = readFileSync(join(REPO, 'README.md'), 'utf8');
  assert.match(readme, /^ +skills\/roadmap\/ /m);
  assert.match(readme, /^ +templates\/roadmap\.html /m);
});

test('the Architect reconciles the backlog on adoption and roadmap updates and takes groups from area labels', () => {
  const adopt = readFileSync(join(PLUGIN, 'skills', 'adopt', 'SKILL.md'), 'utf8');
  assert.match(adopt, /backlog[^\n]*\/devkit:roadmap/);
  assert.match(text, /Architect[^\n]*backlog/i);
  assert.match(text, /classificationProblems/);
  assert.match(text, /feedback[^\n]*scope/i);
  assert.match(text, /remaining checks[^\n]*pull requests[^\n]*shipped/i);
  assert.match(text, /area:[^\n]*group/i);
  assert.doesNotMatch(text, /each `issue`, `group`/);
});

test('a question stops after reading status, before classification or publishing', () => {
  const readOnly = text.slice(text.indexOf('roadmap.mjs" status'), text.indexOf('The Architect reconciles'));
  assert.match(readOnly, /question[^\n]*read-only[^\n]*stop/i);
});
