import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { refresh } from '../plugins/devkit/scripts/refresh.mjs';
import { filledAgentsSection, filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { readSettings, settingsFrom } from '../plugins/devkit/scripts/lib/settings.mjs';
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

/** The template filled for the project, missing one of its lines: a section that only lags the template. */
const lagging = (fill) => filledSection(fill).split('\n').filter((l) => !l.startsWith('- Never set `remoteControlAtStartup`')).join('\n');
/** The template filled for the project, holding a project's own line. */
const OWN = '- Our own rule: deploy only on Fridays.';
const withOwn = (fill) => filledSection(fill).replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`);
const both = (dir) => [read(dir, 'CLAUDE.md'), read(dir, '.claude/dev-toolkit.json')];
const cli = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, '--cwd', dir, ...args], { encoding: 'utf8' });

test('a current project has nothing to change, and nothing is written', () => {
  const dir = project();
  const before = both(dir);
  assert.deepEqual(refresh(dir, { apply: true }), { changes: [], extra: [], ref: null });
  assert.deepEqual(both(dir), before);
  const run = cli(dir);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "nothing to change: the section matches the toolkit's template");
});

test('a section that only lags the template is rewritten with no lines named, keeping the rest of CLAUDE.md, and the settings untouched, toolkit and all', () => {
  const dir = project({ claudeMd: `# Portal\n\nOwn notes.\n\n${lagging(forFill)}\nMore notes.\n` });
  const settings = read(dir, '.claude/dev-toolkit.json');
  const { changes, extra } = refresh(dir, { apply: true });
  assert.deepEqual(changes, ["CLAUDE.md's section, from the toolkit's template"]);
  assert.deepEqual(extra, []);
  assert.equal(read(dir, 'CLAUDE.md'), `# Portal\n\nOwn notes.\n\n${filledSection(forFill)}\nMore notes.\n`);
  assert.equal(read(dir, '.claude/dev-toolkit.json'), settings);
});

test('a section holding a project\'s own line is not written, its line is named, and the settings are not written either (#14)', () => {
  const dir = project({ settings: managed(handSettings('0.5.0')), claudeMd: `# Portal\n\n${withOwn(forFill)}` });
  const before = both(dir);
  const at = read(dir, 'CLAUDE.md').split('\n').indexOf(OWN) + 1;
  const { extra } = refresh(dir, { apply: true });
  assert.ok(extra.some((e) => e.file === 'CLAUDE.md' && e.line === at && e.text === OWN), JSON.stringify(extra));
  assert.deepEqual(both(dir), before, 'neither the section nor branches.develop is written');
  const run = cli(dir);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^CLAUDE\.md's section has lines the toolkit's template does not have; nothing written:$/m);
  assert.ok(run.stdout.includes(`  line ${at}: ${OWN}`), run.stdout);
  assert.match(run.stdout, /just below <!-- devkit:end -->, then run again with --drop/);
  assert.deepEqual(both(dir), before);
});

test('with --drop, the named lines go and the section is the template\'s', () => {
  const dir = project({ claudeMd: `# Portal\n\n${withOwn(forFill)}\nMore notes.\n` });
  const dry = cli(dir, '--drop', '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stdout.trim(), "would change CLAUDE.md's section, from the toolkit's template, letting go 1 line");
  assert.ok(read(dir, 'CLAUDE.md').includes(OWN), 'a dry run writes nothing');
  const run = cli(dir, '--drop');
  assert.equal(run.status, 0, run.stderr);
  assert.equal(read(dir, 'CLAUDE.md'), `# Portal\n\n${filledSection(forFill)}\nMore notes.\n`);
});

test('a CLAUDE.md with Windows line endings holding an own line names its line number and is untouched; rewritten, it keeps its endings', () => {
  const text = `# Portal\r\n\r\n${withOwn(forFill).replace(/\n/g, '\r\n')}\r\nMore notes.\r\n`;
  const dir = project({ claudeMd: text });
  const at = text.split('\r\n').indexOf(OWN) + 1;
  assert.deepEqual(refresh(dir, { apply: true }).extra, [{ file: 'CLAUDE.md', line: at, text: OWN }]);
  assert.equal(read(dir, 'CLAUDE.md'), text);
  refresh(dir, { apply: true, drop: true });
  const written = read(dir, 'CLAUDE.md');
  assert.doesNotMatch(written, /[^\r]\n/, 'no lone \\n');
  assert.ok(written.includes(filledSection(forFill).trimEnd().replace(/\n/g, '\r\n')), written);
  assert.ok(written.endsWith('\r\nMore notes.\r\n'));
});

test('a start marker with no end marker lists the project\'s text after it and writes nothing', () => {
  const dir = project({ claudeMd: `# Portal\n\n<!-- devkit:start -->\n## How Portal is worked on\n\nOwn notes.\n` });
  const before = both(dir);
  assert.deepEqual(refresh(dir, { apply: true }).extra, [{ file: 'CLAUDE.md', line: 6, text: 'Own notes.' }]);
  assert.deepEqual(both(dir), before);
});

test('a project with no settings is refused and pointed at adopt', () => {
  assert.throws(() => refresh(project({ settings: null }), { apply: true }), /\/devkit:adopt/);
  const none = cli(project({ settings: null }));
  assert.equal(none.status, 1);
  assert.match(none.stderr, /\/devkit:adopt/);
});

const managed = (settings) => settings.replace('"level": "basics"', '"level": "managed"');
const withDevelop = { ...forFill, branches: { main: 'main', develop: 'develop', production: 'production' } };

test('a managed project naming no develop gets branches.develop, keeping the file\'s layout, and its section says origin/develop', () => {
  const dir = project({ settings: managed(handSettings('0.6.0')), claudeMd: `# Portal\n\nOwn notes.\n\n${lagging(withDevelop)}\nMore notes.\n` });
  const { changes } = refresh(dir, { apply: true });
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

test('a managed project with develop set to null gets it, its toolkit left as it was', () => {
  const settings = managed(handSettings('0.5.0')).replace('"main": "main", "production"', '"main": "main", "develop": null, "production"');
  const dir = project({ settings, claudeMd: `# Portal\n\n${filledSection(withDevelop)}` });
  const { changes } = refresh(dir, { apply: true });
  assert.deepEqual(changes, [".claude/dev-toolkit.json's branches.develop, set to develop"]);
  const written = JSON.parse(read(dir, '.claude/dev-toolkit.json'));
  assert.equal(written.branches.develop, 'develop');
  assert.equal(written.toolkit, '0.5.0');
});

test('a managed project that names develop, and a basics project, are left without a develop change', () => {
  const named = managed(handSettings('0.6.0')).replace('"main": "main", "production"', '"main": "main", "develop": "develop", "production"');
  const withIt = project({ settings: named, claudeMd: `# Portal\n\n${filledSection(withDevelop)}` });
  assert.deepEqual(refresh(withIt, { apply: true }).changes, []);
  const basics = project({ settings: handSettings('0.6.0') });
  assert.deepEqual(refresh(basics, { apply: true }).changes, []);
  assert.equal(JSON.parse(read(basics, '.claude/dev-toolkit.json')).branches.develop, undefined);
});

test('a settings file whose branches cannot be found is refused for develop, and nothing is written', () => {
  const settings = managed(handSettings('0.6.0')).replace('  "branches": { "main": "main", "production": "production" },\n', '');
  const dir = project({ settings, claudeMd: `# Portal\n\n${lagging(withDevelop)}` });
  const before = both(dir);
  assert.throws(() => refresh(dir, { apply: true }), /set branches\.develop to develop by hand/);
  assert.deepEqual(both(dir), before);
});

// A project whose refresh onto develop has not reached main yet

const namingDevelop = (settings) => settings.replace('"main": "main", "production"', '"main": "main", "develop": "develop", "production"');

/**
 * A managed project's main checkout naming no develop, while origin's develop
 * holds settings naming it and `claudeMd` as its CLAUDE.md.
 */
function laggingDevelop(claudeMd) {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), managed(handSettings('0.5.0')));
  writeFileSync(join(repo.dir, 'CLAUDE.md'), `# Portal\n\n${filledSection(forFill)}`);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'As main stands');
  developAhead(repo, { '.claude/dev-toolkit.json': namingDevelop(managed(handSettings('0.6.0'))), 'CLAUDE.md': claudeMd });
  return repo.dir;
}

test('a checkout that only lags origin/develop has nothing to change, and nothing is written', () => {
  const dir = laggingDevelop(`# Portal\n\n${filledSection(withDevelop)}`);
  const before = both(dir);
  assert.deepEqual(refresh(dir, { apply: true }), { changes: [], extra: [], ref: 'refs/remotes/origin/develop' });
  assert.deepEqual(both(dir), before);
  const dry = cli(dir, '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stdout.trim(), 'nothing to change here: origin/develop holds the settings, and main gets them with the release');
});

test('when origin/develop\'s section lags the template, the dry run says so and nothing is written here', () => {
  const dir = laggingDevelop(`# Portal\n\n${lagging(withDevelop)}`);
  const before = both(dir);
  const dry = refresh(dir, { apply: false });
  assert.deepEqual(dry.changes, ["CLAUDE.md's section, from the toolkit's template"]);
  assert.equal(dry.ref, 'refs/remotes/origin/develop');
  assert.throws(() => refresh(dir, { apply: true }), /run the refresh in the develop checkout/);
  assert.deepEqual(both(dir), before);
});

test('in a linked worktree cut from main that lags origin/develop, the refusal names the develop checkout', () => {
  const dir = laggingDevelop(`# Portal\n\n${lagging(withDevelop)}`);
  const tree = join(mkdtempSync(join(tmpdir(), 'devkit tree ')), 'w');
  dirs.push(dirname(tree));
  spawnSync('git', ['worktree', 'add', '-q', '-b', 'feat/3-x', tree, 'main'], { cwd: dir });
  const developCheckout = join(realpathSync.native(dir), '.claude', 'worktrees', 'develop').toLowerCase();
  assert.throws(() => refresh(tree, { apply: true }), (err) => err.message.toLowerCase().includes(developCheckout));
});

test('the command line refuses with exit 1 and names the develop checkout', () => {
  const dir = laggingDevelop(`# Portal\n\n${lagging(withDevelop)}`);
  const before = both(dir);
  const real = cli(dir);
  assert.equal(real.status, 1);
  assert.ok(real.stderr.toLowerCase().includes(join(realpathSync.native(dir), '.claude', 'worktrees', 'develop').toLowerCase()), real.stderr);
  assert.deepEqual(both(dir), before);
});

test('a project read from its own folder gives no ref', () => {
  assert.equal(refresh(project(), { apply: false }).ref, null);
});

test('the command line runs from a path with a space', () => {
  const dir = project({ claudeMd: `# Portal\n\n${lagging(forFill)}` });
  const dry = cli(dir, '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stdout.trim(), "would change CLAUDE.md's section, from the toolkit's template");
  const real = cli(dir);
  assert.equal(real.status, 0, real.stderr);
  assert.equal(real.stdout.trim(), "changed CLAUDE.md's section, from the toolkit's template");
  assert.equal(cli(dir).stdout.trim(), "nothing to change: the section matches the toolkit's template");
});

// A project whose roles are split: the AGENTS.md section beside CLAUDE.md's, and no develop it does not have

/** Hand settings for a project that has moved: roles split, its acronym, no level. */
const splitSettings = (toolkit = '0.10.0') => handSettings(toolkit).replace('  "level": "basics",\n', '  "roles": "split",\n  "acronym": "P",\n');
const fillOf = (dir) => readSettings(dir);
const AGENTS_OWN = '# Agents\n\nOur own notes for agents.\n';

test('a split project with no AGENTS.md gets one holding the section, and its CLAUDE.md section is filled for split', () => {
  const dir = project({ settings: splitSettings(), claudeMd: `# Portal\n\n${filledSection(forFill)}` });
  const fill = fillOf(dir);
  const dry = refresh(dir, { apply: false });
  assert.deepEqual(dry.changes, ["AGENTS.md, made with the toolkit's section"]);
  assert.ok(!existsSync(join(dir, 'AGENTS.md')), 'a dry run writes nothing');
  refresh(dir, { apply: true });
  assert.equal(read(dir, 'AGENTS.md'), filledAgentsSection(fill));
  assert.deepEqual(refresh(dir, { apply: true }).changes, [], 'run again, nothing to change');
});

test('a split project with no CLAUDE.md gets one too, as the toolkit itself does when it moves', () => {
  const dir = project({ settings: splitSettings(), claudeMd: null });
  assert.deepEqual(refresh(dir, { apply: true }).changes, ["CLAUDE.md, made with the toolkit's section", "AGENTS.md, made with the toolkit's section"]);
  assert.equal(read(dir, 'CLAUDE.md'), filledSection(fillOf(dir)));
});

test("an AGENTS.md with the project's own text and no section gets the section after it, its text and line endings kept", () => {
  const dir = project({ settings: splitSettings() });
  writeFileSync(join(dir, 'AGENTS.md'), AGENTS_OWN.replace(/\n/g, '\r\n'));
  assert.deepEqual(refresh(dir, { apply: true }).changes, ["AGENTS.md's section, added after the file's own text"]);
  const written = read(dir, 'AGENTS.md');
  assert.ok(written.startsWith(AGENTS_OWN.replace(/\n/g, '\r\n')), written);
  assert.ok(written.includes(filledAgentsSection(fillOf(dir)).trimEnd().replace(/\n/g, '\r\n')), written);
  assert.doesNotMatch(written, /[^\r]\n/, 'no lone \\n');
});

test('a lagging AGENTS.md section is rewritten, the rest of the file kept', () => {
  const dir = project({ settings: splitSettings() });
  const fill = fillOf(dir);
  const lags = filledAgentsSection(fill).split('\n').filter((l) => !l.startsWith('- A commit message')).join('\n');
  writeFileSync(join(dir, 'AGENTS.md'), `${AGENTS_OWN}\n${lags}\nAfter.\n`);
  assert.deepEqual(refresh(dir, { apply: true }).changes, ["AGENTS.md's section, from the toolkit's template"]);
  assert.equal(read(dir, 'AGENTS.md'), `${AGENTS_OWN}\n${filledAgentsSection(fill)}\nAfter.\n`);
});

test("an AGENTS.md section holding a project's own line is named, file and line, and nothing is written until --drop", () => {
  const dir = project({ settings: splitSettings() });
  const own = filledAgentsSection(fillOf(dir)).replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`);
  writeFileSync(join(dir, 'AGENTS.md'), `${AGENTS_OWN}\n${own}`);
  const at = read(dir, 'AGENTS.md').split('\n').indexOf(OWN) + 1;
  const before = read(dir, 'AGENTS.md');
  assert.deepEqual(refresh(dir, { apply: true }).extra, [{ file: 'AGENTS.md', line: at, text: OWN }]);
  assert.equal(read(dir, 'AGENTS.md'), before);
  const run = cli(dir);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^AGENTS\.md's section has lines the toolkit's template does not have; nothing written:$/m);
  assert.ok(run.stdout.includes(`  line ${at}: ${OWN}`), run.stdout);
  const dropped = cli(dir, '--drop');
  assert.equal(dropped.status, 0, dropped.stderr);
  assert.equal(dropped.stdout.trim(), "changed AGENTS.md's section, from the toolkit's template, letting go 1 line");
  assert.equal(read(dir, 'AGENTS.md'), `${AGENTS_OWN}\n${filledAgentsSection(fillOf(dir))}`);
});

test('a project that has not moved: AGENTS.md is neither read nor written', () => {
  const dir = project();
  writeFileSync(join(dir, 'AGENTS.md'), 'Anything at all.\n');
  assert.deepEqual(refresh(dir, { apply: true }), { changes: [], extra: [], ref: null });
  assert.equal(read(dir, 'AGENTS.md'), 'Anything at all.\n');
  const bare = project();
  refresh(bare, { apply: true });
  assert.ok(!existsSync(join(bare, 'AGENTS.md')));
});

test('a split project naming no develop is not given one: it works on what it has', () => {
  const dir = project({ settings: splitSettings() });
  const settings = read(dir, '.claude/dev-toolkit.json');
  const { changes } = refresh(dir, { apply: true });
  assert.ok(!changes.some((c) => c.includes('branches.develop')), changes.join('\n'));
  assert.equal(read(dir, '.claude/dev-toolkit.json'), settings);
  assert.match(read(dir, 'AGENTS.md'), /cut from `origin\/main`/);
});

test("where origin/develop holds a split project's settings, the AGENTS.md change is named and nothing is written here", () => {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), managed(handSettings('0.9.0')));
  writeFileSync(join(repo.dir, 'CLAUDE.md'), `# Portal\n\n${filledSection(forFill)}`);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'As main stands');
  const moved = namingDevelop(splitSettings());
  const fill = settingsFrom(moved);
  developAhead(repo, { '.claude/dev-toolkit.json': moved, 'CLAUDE.md': `# Portal\n\n${filledSection(fill)}` });
  const before = both(repo.dir);
  const dry = refresh(repo.dir, { apply: false });
  assert.deepEqual(dry.changes, ["AGENTS.md, made with the toolkit's section"]);
  assert.equal(dry.ref, 'refs/remotes/origin/develop');
  assert.throws(() => refresh(repo.dir, { apply: true }), /run the refresh in the develop checkout/);
  assert.deepEqual(both(repo.dir), before);
  assert.ok(!existsSync(join(repo.dir, 'AGENTS.md')));
});
