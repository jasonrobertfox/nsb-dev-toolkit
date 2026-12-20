import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The toolkit packaged for Codex: the same skills folder, a manifest Codex reads, and a local marketplace.

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(REPO, 'plugins', 'devkit');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

test("the Codex manifest names devkit, points at the skills and carries the Claude plugin's version", () => {
  const codex = json(join(PLUGIN, '.codex-plugin', 'plugin.json'));
  const claude = json(join(PLUGIN, '.claude-plugin', 'plugin.json'));
  assert.equal(codex.name, 'devkit');
  assert.equal(codex.skills, './skills/');
  assert.equal(codex.version, claude.version);
  assert.equal(codex.description, claude.description);
  assert.equal(typeof codex.interface?.displayName, 'string');
  assert.equal(typeof codex.interface?.shortDescription, 'string');
  assert.equal(codex.interface?.category, 'Developer Tools');
});

test('Codex registers just the shared board and guard, leaving the reply judge in Claude', () => {
  const manifest = json(join(PLUGIN, '.codex-plugin', 'plugin.json'));
  const claude = json(join(PLUGIN, 'hooks', 'hooks.json')).hooks;
  assert.equal(claude.Stop[0].hooks[0].type, 'prompt');
  assert.match(claude.SessionStart[0].hooks[0].command, /--data "\$\{CLAUDE_PLUGIN_DATA\}"/);
  assert.equal(manifest.hooks, './hooks/codex.json', 'Codex must explicitly select its own hook file');
  const { hooks } = json(join(PLUGIN, manifest.hooks));
  assert.deepEqual(Object.keys(hooks).sort(), ['PreToolUse', 'SessionStart']);
  assert.equal(hooks.SessionStart.length, 1);
  assert.equal(hooks.SessionStart[0].hooks.length, 1);
  const start = hooks.SessionStart[0].hooks[0];
  assert.equal(start.type, 'command');
  assert.equal(start.command, 'node "${PLUGIN_ROOT}/hooks/session-start.mjs" --codex');
  const [guard] = hooks.PreToolUse;
  assert.equal(hooks.PreToolUse.length, 1);
  assert.ok(guard.matcher.split('|').includes('apply_patch'));
  const expected = claude.PreToolUse[0];
  assert.ok(expected.matcher.split('|').every((tool) => guard.matcher.split('|').includes(tool)));
  // Codex keeps the toolkit's own data folder (DEVKIT_DATA, else devkit-nsb), as its start hook does: no --data.
  expected.hooks[0].command = expected.hooks[0].command.replace('${CLAUDE_PLUGIN_ROOT}', '${PLUGIN_ROOT}').replace(' --data "${CLAUDE_PLUGIN_DATA}"', '');
  assert.deepEqual(guard.hooks, expected.hooks);
});

test('every skill Codex loads has a SKILL.md naming itself, with a description', () => {
  const skills = readdirSync(join(PLUGIN, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory());
  assert.ok(skills.length > 0);
  for (const { name } of skills) {
    const text = readFileSync(join(PLUGIN, 'skills', name, 'SKILL.md'), 'utf8');
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    assert.match(head, new RegExp(`^name: ${name}$`, 'm'), `${name}'s SKILL.md names itself`);
    assert.match(head, /^description: \S/m, `${name}'s SKILL.md has a description`);
  }
});

test('the Codex marketplace lists devkit alone, from its local folder', () => {
  const market = json(join(REPO, '.agents', 'plugins', 'marketplace.json'));
  assert.equal(market.name, 'nsb');
  assert.equal(typeof market.interface?.displayName, 'string');
  assert.deepEqual(market.plugins.map((p) => p.name), ['devkit'], 'the panel is a Claude Code panel: it is not offered to Codex');
  const [devkit] = market.plugins;
  assert.deepEqual(devkit.source, { source: 'local', path: './plugins/devkit' });
  assert.ok(existsSync(join(REPO, devkit.source.path, '.codex-plugin', 'plugin.json')), 'the path holds the manifest');
});

test('the README lays out the Codex packaging and how it is turned on', () => {
  const readme = readFileSync(join(REPO, 'README.md'), 'utf8');
  for (const word of ['.agents/plugins/marketplace.json', '.codex-plugin/plugin.json', 'codex plugin marketplace add', 'codex plugin add devkit@nsb']) {
    assert.ok(readme.includes(word), `the README lacks ${word}`);
  }
});
