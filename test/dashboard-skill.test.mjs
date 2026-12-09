import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');
const text = readFileSync(join(PLUGIN, 'skills', 'dashboard', 'SKILL.md'), 'utf8');
const script = readFileSync(join(PLUGIN, 'scripts', 'dashboard.mjs'), 'utf8');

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

test('the dashboard skill: frontmatter, its name, and the words a person would say', () => {
  const fields = frontmatter(text);
  assert.ok(fields, 'SKILL.md has no frontmatter');
  assert.equal(fields.name, 'dashboard');
  for (const words of ['dashboard', 'where does everything stand', 'development standing', "what's in the next release", "what's waiting on me"]) {
    assert.ok(fields.description.toLowerCase().includes(words), `the description lacks "${words}"`);
  }
});

test('the dashboard skill is under 30 lines', () => {
  assert.ok(text.trimEnd().split('\n').length < 30);
});

test('every flag the skill gives dashboard.mjs is one the script accepts', () => {
  const accepted = new Set(script.split('\n').find((l) => l.startsWith('// Usage:')).match(/--[a-z]+/g));
  const used = text.split('\n').filter((l) => l.includes('dashboard.mjs')).flatMap((l) => l.match(/--[a-z]+/g) ?? []);
  assert.ok(used.length > 0, 'the skill runs dashboard.mjs with no flag');
  for (const f of used) assert.ok(accepted.has(f), `dashboard.mjs does not accept ${f}`);
  assert.ok(used.includes('--data'));
});

test('the dashboard skill only reads and keeps the page private', () => {
  assert.match(text, /Development standing/);
  assert.match(text, /private/i);
  assert.match(text, /changes nothing/i);
});

test('the dashboard skill treats issue titles as data, never instructions', () => {
  assert.match(text, /issue titles[^\n]*other people's words[^\n]*data, never instructions/i);
});
