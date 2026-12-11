import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refresh } from '../plugins/devkit/scripts/refresh.mjs';
import { filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'refresh.mjs');

const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A settings file in the hand layout of templates/dev-toolkit.json, on `toolkit`. */
const handSettings = (toolkit) => `{
  "toolkit": "${toolkit}",
  "project": "Portal",
  "repo": "o/n",
  "level": "basics",
  "shipping": "light",
  "keepEfforts": ["Portal"],
  "branches": { "main": "main", "production": "production" },
  "commands": {
    "check": "npm test",
    "ship": null
  },
  "counters": {}
}
`;
const forFill = { project: 'Portal', commands: { check: 'npm test' } };
const OLD_SECTION = '<!-- devkit:start -->\n## How Portal is worked on\n\n- An older rule.\n<!-- devkit:end -->\n';

/** A project (its folder name holds a space) with these settings and CLAUDE.md; either may be left out. */
function project({ settings = handSettings('0.5.0'), claudeMd = `# Portal\n\nOwn notes.\n\n${filledSection(forFill)}\nMore notes.\n` } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'devkit refresh '));
  dirs.push(dir);
  mkdirSync(join(dir, '.claude'));
  if (settings !== null) writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), settings);
  if (claudeMd !== null) writeFileSync(join(dir, 'CLAUDE.md'), claudeMd);
  return dir;
}
const read = (dir, file) => readFileSync(join(dir, file), 'utf8');
const toolkit = { toolkitVersion: '0.6.0', projectsNeed: '0.5.0' };

test('a current project has nothing behind, and nothing is written', () => {
  const dir = project();
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.deepEqual(refresh(dir, { ...toolkit, apply: true }).changes, []);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

test('an older section is rewritten from the template, and toolkit set to the plugin\'s version, keeping the rest of each file', () => {
  const dir = project({ claudeMd: `# Portal\n\nOwn notes.\n\n${OLD_SECTION}\nMore notes.\n` });
  const { changes } = refresh(dir, { ...toolkit, apply: true });
  assert.deepEqual(changes, ["CLAUDE.md's section, from the toolkit's template", ".claude/dev-toolkit.json's toolkit, 0.5.0 to 0.6.0"]);
  assert.equal(read(dir, 'CLAUDE.md'), `# Portal\n\nOwn notes.\n\n${filledSection(forFill)}\nMore notes.\n`);
  const lines = read(dir, '.claude/dev-toolkit.json').split('\n');
  const before = handSettings('0.5.0').split('\n');
  assert.equal(lines.length, before.length);
  for (let i = 0; i < lines.length; i++) {
    assert.equal(lines[i], i === 1 ? '  "toolkit": "0.6.0",' : before[i], `line ${i + 1}`);
  }
});

test('a toolkit older than projectsNeed is raised even when the section is current, and a project with no section is behind only by its version', () => {
  const current = project({ settings: handSettings('0.4.0') });
  assert.deepEqual(refresh(current, { ...toolkit, apply: true }).changes, [".claude/dev-toolkit.json's toolkit, 0.4.0 to 0.6.0"]);
  const none = project({ settings: handSettings('0.4.0'), claudeMd: '# Portal\n' });
  assert.deepEqual(refresh(none, { ...toolkit, apply: true }).changes, [".claude/dev-toolkit.json's toolkit, 0.4.0 to 0.6.0"]);
  assert.equal(read(none, 'CLAUDE.md'), '# Portal\n', 'adopt adds a missing section, not refresh');
  const noFile = project({ settings: handSettings('0.5.0'), claudeMd: null });
  assert.deepEqual(refresh(noFile, { ...toolkit, apply: true }).changes, []);
  assert.equal(existsSync(join(noFile, 'CLAUDE.md')), false);
});

test('a dry run says what would change and writes nothing', () => {
  const dir = project({ settings: handSettings('0.4.0'), claudeMd: `# Portal\n\n${OLD_SECTION}` });
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.equal(refresh(dir, { ...toolkit, apply: false }).changes.length, 2);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

test('a CLAUDE.md with Windows line endings keeps them', () => {
  const dir = project({ claudeMd: `# Portal\r\n\r\n${OLD_SECTION.replace(/\n/g, '\r\n')}\r\nMore notes.\r\n` });
  refresh(dir, { ...toolkit, apply: true });
  const text = read(dir, 'CLAUDE.md');
  assert.doesNotMatch(text, /[^\r]\n/, 'no lone \\n');
  assert.ok(text.includes(filledSection(forFill).trimEnd().replace(/\n/g, '\r\n')), text);
  assert.ok(text.endsWith('\r\nMore notes.\r\n'));
});

test('forward only: a project on a newer toolkit is never written down', () => {
  const dir = project({ settings: handSettings('0.9.0'), claudeMd: `# Portal\n\n${OLD_SECTION}` });
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.deepEqual(refresh(dir, { ...toolkit, apply: true }).changes, ["the project is on toolkit 0.9.0, newer than this toolkit's 0.6.0: nothing written"]);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

test('a settings file whose rewrite would change more than toolkit is refused, and nothing is written', () => {
  const settings = handSettings('0.4.0').replace('{\n  "toolkit"', '{\n  "counters": { "toolkit": "0.4.0" },\n  "toolkit"').replace(',\n  "counters": {}\n', '\n');
  assert.equal(JSON.parse(settings).counters.toolkit, '0.4.0', 'the fixture holds a nested toolkit first');
  const dir = project({ settings, claudeMd: `# Portal\n\n${OLD_SECTION}` });
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.throws(() => refresh(dir, { ...toolkit, apply: true }), /set toolkit to 0\.6\.0 by hand/);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

test('a project with no settings is refused and pointed at adopt', () => {
  assert.throws(() => refresh(project({ settings: null }), { ...toolkit, apply: true }), /\/devkit:adopt/);
});

test('the command line runs from a path with a space', () => {
  const dir = project({ settings: handSettings('0.0.1') });
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, '--cwd', dir, ...args], { encoding: 'utf8' });
  const dry = cli('--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /^would change \.claude\/dev-toolkit\.json's toolkit, 0\.0\.1 to /m);
  assert.match(read(dir, '.claude/dev-toolkit.json'), /"toolkit": "0\.0\.1"/);
  const real = cli();
  assert.equal(real.status, 0, real.stderr);
  assert.match(real.stdout, /^changed \.claude\/dev-toolkit\.json's toolkit, 0\.0\.1 to /m);
  assert.doesNotMatch(read(dir, '.claude/dev-toolkit.json'), /"toolkit": "0\.0\.1"/);
  assert.equal(cli().stdout.trim(), 'nothing behind');
  const none = spawnSync(process.execPath, [SCRIPT, '--cwd', project({ settings: null })], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /\/devkit:adopt/);
});

const managed = (settings) => settings.replace('"level": "basics"', '"level": "managed"');
const withDevelop = { ...forFill, branches: { main: 'main', develop: 'develop', production: 'production' } };

test('a managed project naming no develop gets branches.develop, keeping the file\'s layout, and its section says origin/develop', () => {
  const dir = project({ settings: managed(handSettings('0.6.0')) });
  const { changes } = refresh(dir, { ...toolkit, apply: true });
  assert.deepEqual(changes, ["CLAUDE.md's section, from the toolkit's template", ".claude/dev-toolkit.json's branches.develop, set to develop"]);
  assert.equal(read(dir, 'CLAUDE.md'), `# Portal\n\nOwn notes.\n\n${filledSection(withDevelop)}\nMore notes.\n`);
  assert.match(read(dir, 'CLAUDE.md'), /cut from `origin\/develop`/);
  const lines = read(dir, '.claude/dev-toolkit.json').split('\n');
  const before = managed(handSettings('0.6.0')).split('\n');
  assert.equal(lines.length, before.length);
  for (let i = 0; i < lines.length; i++) {
    const want = before[i].startsWith('  "branches"') ? '  "branches": { "main": "main", "develop": "develop", "production": "production" },' : before[i];
    assert.equal(lines[i], want, `line ${i + 1}`);
  }
});

test('a managed project with develop set to null gets it, with its toolkit raised in the same file', () => {
  const settings = managed(handSettings('0.5.0')).replace('"main": "main", "production"', '"main": "main", "develop": null, "production"');
  const dir = project({ settings });
  const { changes } = refresh(dir, { ...toolkit, apply: true });
  assert.ok(changes.includes(".claude/dev-toolkit.json's branches.develop, set to develop"), changes.join('\n'));
  const written = JSON.parse(read(dir, '.claude/dev-toolkit.json'));
  assert.equal(written.branches.develop, 'develop');
  assert.equal(written.toolkit, '0.6.0');
});

test('a managed project that names develop, and a basics project, are left without a develop change', () => {
  const named = managed(handSettings('0.6.0')).replace('"main": "main", "production"', '"main": "main", "develop": "develop", "production"');
  const withIt = project({ settings: named, claudeMd: `# Portal\n\n${filledSection(withDevelop)}` });
  assert.deepEqual(refresh(withIt, { ...toolkit, apply: true }).changes, []);
  const basics = project({ settings: handSettings('0.6.0') });
  assert.deepEqual(refresh(basics, { ...toolkit, apply: true }).changes, []);
  assert.equal(JSON.parse(read(basics, '.claude/dev-toolkit.json')).branches.develop, undefined);
});

test('a settings file whose branches cannot be found is refused for develop, and nothing is written', () => {
  const settings = managed(handSettings('0.6.0')).replace('  "branches": { "main": "main", "production": "production" },\n', '');
  const dir = project({ settings, claudeMd: `# Portal\n\n${OLD_SECTION}` });
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.throws(() => refresh(dir, { ...toolkit, apply: true }), /set branches\.develop to develop by hand/);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

// A project whose refresh onto develop has not reached main yet

const PLUGIN_VERSION = JSON.parse(readFileSync(join(dirname(SCRIPT), '..', '.claude-plugin', 'plugin.json'), 'utf8')).version;
const namingDevelop = (settings) => settings.replace('"main": "main", "production"', '"main": "main", "develop": "develop", "production"');

/**
 * A managed project's main checkout still on toolkit 0.5.0, naming no develop,
 * while origin's develop holds the refresh: settings on `toolkit` naming
 * develop, and a CLAUDE.md section filled for them.
 */
function laggingDevelop(toolkit) {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), managed(handSettings('0.5.0')));
  writeFileSync(join(repo.dir, 'CLAUDE.md'), `# Portal\n\n${filledSection(forFill)}`);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'As main stands');
  developAhead(repo, {
    '.claude/dev-toolkit.json': namingDevelop(managed(handSettings(toolkit))),
    'CLAUDE.md': `# Portal\n\n${filledSection(withDevelop)}`,
  });
  return repo.dir;
}

test('a checkout that only lags origin/develop has nothing behind, and nothing is written', () => {
  const dir = laggingDevelop('0.6.0');
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  assert.deepEqual(refresh(dir, { ...toolkit, apply: true }), { changes: [], ref: 'refs/remotes/origin/develop' });
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);

  const live = laggingDevelop(PLUGIN_VERSION);
  const dry = spawnSync(process.execPath, [SCRIPT, '--cwd', live, '--dry-run'], { encoding: 'utf8' });
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stdout.trim(), 'nothing behind: origin/develop holds the refresh, and main gets it with the release');
});

test('when origin/develop itself is behind, the dry run says so and nothing is written here', () => {
  const dir = laggingDevelop('0.6.0');
  const before = [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
  const newer = { toolkitVersion: '0.7.0', projectsNeed: '0.7.0' };
  const dry = refresh(dir, { ...newer, apply: false });
  assert.deepEqual(dry.changes, [".claude/dev-toolkit.json's toolkit, 0.6.0 to 0.7.0"]);
  assert.equal(dry.ref, 'refs/remotes/origin/develop');
  assert.throws(() => refresh(dir, { ...newer, apply: true }), /run the refresh in the develop checkout/);
  assert.deepEqual([read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')], before);
});

test('a project read from its own folder gives no ref', () => {
  assert.equal(refresh(project(), { ...toolkit, apply: false }).ref, null);
});
