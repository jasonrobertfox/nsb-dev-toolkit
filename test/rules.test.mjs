import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RETIRED, retiredIn } from '../plugins/devkit/scripts/lib/retired.mjs';
import { memoryFolder, rulesCheck } from '../plugins/devkit/scripts/rules.mjs';
import { filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/rules.mjs', import.meta.url));
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function write(dir, file, text) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}

/** A Claude home folder with the project's memory notes in it. */
function home(projectDir, notes = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'devkit home '));
  made.push(dir);
  // The project's path as git gives it, as Claude Code names the folder after it.
  const top = resolve(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: projectDir, encoding: 'utf8' }).trim());
  for (const [name, text] of Object.entries(notes)) write(memoryFolder(top, dir), name, text);
  return dir;
}

test('the retired things are one list, each with a name and a sign that can be checked', () => {
  for (const { name, pattern } of RETIRED) {
    assert.equal(typeof name, 'string');
    assert.ok(pattern instanceof RegExp);
  }
  for (const [line, named] of [
    ['The Integrator merges and ships.', 'the Integrator'],
    ['Only the session holding the release role pushes.', 'the release role'],
    ['Ask the release manager first.', 'the release manager'],
    ['run ship.mjs --as <id>', '--as'],
    ['refresh.mjs --move moves it over', 'refresh.mjs --move'],
    ['Read the intent file first.', 'the intent file'],
    ['Your work brief says which piece.', 'the work brief'],
    ['Wait for the plan check.', 'the plan check'],
    ['The hand-back check runs next.', 'the hand-back check'],
    ['Run the full suite before you push.', 'the whole suite before a push or merge'],
    ['"roles": "split",', 'roles: "split"'],
    ['set DEVKIT_ROLE first', 'DEVKIT_ROLE'],
  ]) assert.deepEqual(retiredIn(line).map((r) => r.name), [named], line);
  for (const line of ['There is no release role.', 'Run the whole suite once, at the release.', 'node release-notes.mjs --from v0.1.0', 'Our intent is clear.', 'push and open a pull request: no full suite, no local merge']) {
    assert.deepEqual(retiredIn(line), [], line);
  }
});

test('every file a session loads as rules is read, and each line naming a retired thing or restating a section rule is named', () => {
  const p = project();
  const settings = { project: 'Portal', repo: 'o/n', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop' } };
  write(p.dir, 'CLAUDE.md', `# Portal\n\nOur own notes.\n\n${filledSection(settings)}\n- Ship through the release manager.\n- Work on a branch named feat/<issue>-<few-words>, fix or chore, cut from origin/develop.\n`);
  write(p.dir, 'web/CLAUDE.md', '# Web\n\nThe Integrator merges this folder.\n');
  write(p.dir, 'AGENTS.md', '# Agents\n\nRun the full suite before every push.\n');
  write(p.dir, 'CLAUDE.local.md', 'Read your work brief.\n');
  write(p.dir, '.claude/rules/flow.md', 'Pass --as <id> to the scripts.\n');
  write(p.dir, '.claude/skills/ship/SKILL.md', '---\nname: ship\n---\nWait for the plan check.\n');
  write(p.dir, '.claude/worktrees/feat-1-x/CLAUDE.md', 'The Integrator is in a worktree: not the project\'s own rules.\n');
  write(p.dir, 'node_modules/pkg/CLAUDE.md', 'The Integrator, in a package: not the project\'s.\n');
  const h = home(p.dir, { 'MEMORY.md': '- [Old](old.md) — the release role\n', 'notes.txt': 'The Integrator, not a note.\n' });
  const { files, findings } = rulesCheck(p.dir, { home: h });
  assert.deepEqual(files.filter((f) => !f.startsWith('~') && !f.includes('memory')).sort(),
    ['.claude/rules/flow.md', '.claude/skills/ship/SKILL.md', 'AGENTS.md', 'CLAUDE.local.md', 'CLAUDE.md', 'web/CLAUDE.md']);
  const said = findings.map((f) => [f.file.replace(/^.*[\\/]memory[\\/]/, 'memory/'), f.line, f.why]);
  const own = `# Portal\n\nOur own notes.\n\n${filledSection(settings)}\n`.split('\n').length;
  assert.deepEqual(said, [
    ['.claude/rules/flow.md', 1, 'names --as, which the toolkit retired'],
    ['.claude/skills/ship/SKILL.md', 4, 'names the plan check, which the toolkit retired'],
    ['AGENTS.md', 3, 'names the whole suite before a push or merge, which the toolkit retired'],
    ['CLAUDE.local.md', 1, 'names the work brief, which the toolkit retired'],
    ['CLAUDE.md', own, 'names the release manager, which the toolkit retired'],
    ['CLAUDE.md', own + 1, "restates the toolkit's section rule \"Work on `feat/<issue>-<few-words>`…\""],
    ['web/CLAUDE.md', 3, 'names the Integrator, which the toolkit retired'],
    ['memory/MEMORY.md', 1, 'names the release role, which the toolkit retired'],
  ]);
  assert.equal(findings.find((f) => f.file === 'CLAUDE.md').tracked, false, 'not committed yet');
  assert.equal(findings.find((f) => f.file === 'CLAUDE.local.md').tracked, false);
});

test('the toolkit section itself, current, is no finding; nor is a project with nothing to say', () => {
  const p = project();
  const settings = { project: 'Portal', repo: 'o/n', commands: { check: 'npm test' }, branches: { main: 'main', develop: 'develop' } };
  write(p.dir, 'CLAUDE.md', `# Portal\n\n${filledSection(settings)}`);
  assert.deepEqual(rulesCheck(p.dir, { home: home(p.dir) }).findings, []);
});

test('a tracked file says so, and the command line lists the findings and changes nothing', () => {
  const p = project();
  write(p.dir, 'CLAUDE.md', '# Portal\n\nThe Integrator ships.\n');
  p.git('add', 'CLAUDE.md');
  p.git('commit', '-q', '-m', 'Notes.\n\nReports: #1');
  const h = home(p.dir);
  assert.equal(rulesCheck(p.dir, { home: h }).findings[0].tracked, true);
  const out = spawnSync(process.execPath, [SCRIPT, 'check', '--cwd', p.dir], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: h } });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, 'CLAUDE.md:3: names the Integrator, which the toolkit retired: The Integrator ships.\n');
  assert.equal(p.git('status', '--porcelain'), '');
  const json = spawnSync(process.execPath, [SCRIPT, 'check', '--cwd', p.dir, '--json'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: h } });
  assert.equal(JSON.parse(json.stdout).findings.length, 1);
  write(p.dir, 'CLAUDE.md', '# Portal\n');
  const clean = spawnSync(process.execPath, [SCRIPT, 'check', '--cwd', p.dir], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: h } });
  assert.equal(clean.stdout, 'The rules files name nothing retired and restate no section rule.\n');
});

test('the memory folder is the one Claude Code keeps for the project path, every character not a letter or digit as -', () => {
  assert.equal(memoryFolder('C:\\Software Development\\nsb-portal', 'C:/Users/Me/.claude'),
    join('C:/Users/Me/.claude', 'projects', 'C--Software-Development-nsb-portal', 'memory'));
});
