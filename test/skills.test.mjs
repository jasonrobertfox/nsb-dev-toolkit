import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The skills and section templates: each names only what exists, and each
// skill says the words a person would use for it.

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(REPO, 'plugins', 'devkit');

/** A file's text, by its path inside the plugin folder (or inside `root`). */
export function read(relPath, root = PLUGIN) {
  return readFileSync(join(root, relPath), 'utf8');
}

const SKILLS = ['ask', 'release', 'roadmap', 'start', 'update'];
/** Every file a session reads as rules. */
const RULE_FILES = [...SKILLS.map((s) => `skills/${s}/SKILL.md`), 'skills/ask/mockups.md', 'templates/claude-md-section.md', 'templates/agents-md-section.md'];

/** Words, as `wc -w` counts them. */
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

test('every skill has its frontmatter, its name and the words a person would say', () => {
  assert.deepEqual(readdirSync(join(PLUGIN, 'skills')).sort(), [...SKILLS].sort(), 'the skills, and no others');
  const triggers = {
    start: ['fix #', 'start #', 'straight on develop'],
    update: ['update this project', 'refresh'],
    release: ['release', 'ship it', 'ship the release', 'ship when you are done'],
    ask: ['screen', 'layout', 'where something sits', 'never ASCII art'],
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
