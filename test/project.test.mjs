import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DEVELOP_REF, projectFile, projectSettings, refreshBase } from '../plugins/devkit/scripts/lib/project.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { SettingsError } from '../plugins/devkit/scripts/lib/settings.mjs';
import { developAhead, tempRepo } from './helpers.mjs';

const FILE = '.claude/dev-toolkit.json';
/** A managed project's settings from before it had develop, as main still holds them. `project` tells the copies apart: `toolkit` is no longer read. */
const OLD = { toolkit: '0.6.0', project: 'Portal on main', repo: 'o/n', commands: { check: 'npm test' } };
/** The same project's settings after its refresh, as origin/develop holds them. */
const NEW = { ...OLD, toolkit: '0.7.0', project: 'Portal on develop', branches: { main: 'main', develop: 'develop' } };

const dirs = [];
process.on('exit', () => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content));
}

/** A repo on main whose committed settings are `own` (none when null). */
function repoWith(own = OLD) {
  const repo = tempRepo();
  if (own !== null) {
    write(repo.dir, FILE, own);
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'Settings');
  }
  return repo;
}

const never = () => {
  throw new Error('git was asked');
};

test('origin/develop naming develop is read when the folder names none', () => {
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW, 'CLAUDE.md': '# On develop\n' });
  const { settings, ref } = projectSettings(repo.dir);
  assert.equal(ref, DEVELOP_REF);
  assert.equal(DEVELOP_REF, 'refs/remotes/origin/develop');
  assert.equal(settings.project, 'Portal on develop');
  assert.equal(settings.branches.develop, 'develop');
  assert.equal(projectFile(repo.dir, DEVELOP_REF, 'CLAUDE.md'), '# On develop');
  assert.equal(projectFile(repo.dir, null, 'CLAUDE.md'), null, 'the folder itself has none');
  assert.equal(projectFile(repo.dir, DEVELOP_REF, 'nope.md'), null);
  write(repo.dir, 'CLAUDE.md', '# Here\n');
  assert.equal(projectFile(repo.dir, null, 'CLAUDE.md'), '# Here\n');
});

test("the folder's own file wins once it names develop", () => {
  const repo = repoWith({ ...NEW, project: 'Portal, its own file' });
  developAhead(repo, { [FILE]: NEW });
  const { settings, ref } = projectSettings(repo.dir);
  assert.equal(ref, null);
  assert.equal(settings.project, 'Portal, its own file');
});

test("a folder with no settings file takes origin/develop's, and with neither it is missing", () => {
  const repo = repoWith(null);
  assert.throws(() => projectSettings(repo.dir), (err) => err instanceof SettingsError && err.code === 'missing');
  developAhead(repo, { [FILE]: NEW });
  assert.equal(projectSettings(repo.dir).ref, DEVELOP_REF);
});

test("origin/develop's copy is passed over when it is broken or names no develop", () => {
  const copies = [
    '{ not json',
    JSON.stringify(OLD),
    JSON.stringify({ ...NEW, branches: { develop: 'next' } }),
    JSON.stringify({ ...NEW, builders: 0 }),
  ];
  for (const copy of copies) {
    const repo = repoWith();
    developAhead(repo, { [FILE]: copy });
    const { settings, ref } = projectSettings(repo.dir);
    assert.equal(ref, null, copy);
    assert.equal(settings.project, 'Portal on main', copy);
  }
});

test('a local develop is never read', () => {
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW });
  repo.git('branch', 'develop', 'refs/remotes/origin/develop');
  repo.git('update-ref', '-d', 'refs/remotes/origin/develop');
  assert.equal(repo.git('show', `develop:${FILE}`), JSON.stringify(NEW), 'the local develop does hold the new settings');
  const { settings, ref } = projectSettings(repo.dir);
  assert.equal(ref, null);
  assert.equal(settings.project, 'Portal on main');
});

test("the folder's own broken file is thrown, whatever origin/develop holds", () => {
  const repo = repoWith('{');
  developAhead(repo, { [FILE]: NEW });
  assert.throws(() => projectSettings(repo.dir), (err) => err instanceof SettingsError && err.code === 'invalid');
});

test("a folder that is not a checkout's top never asks git", () => {
  let asked = 0;
  const counting = (...args) => {
    asked += 1;
    return run(...args);
  };
  const plain = mkdtempSync(join(tmpdir(), 'devkit plain '));
  dirs.push(plain);
  write(plain, FILE, OLD);
  const alone = projectSettings(plain, counting);
  assert.equal(asked, 0, 'git was asked in a plain folder');
  assert.equal(alone.ref, null);
  assert.equal(alone.settings.project, 'Portal on main');

  // A folder inside a repo whose origin/develop names develop: with the real runner, git there would answer for the repo above.
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW });
  write(repo.dir, `sub/${FILE}`, OLD);
  const inside = projectSettings(join(repo.dir, 'sub'));
  assert.equal(inside.ref, null, "the repo above's develop was read");
  assert.equal(inside.settings.project, 'Portal on main');
});

test("a linked worktree cut from main reads origin/develop's too", () => {
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW });
  const tree = join(mkdtempSync(join(tmpdir(), 'devkit tree ')), 'tree');
  dirs.push(dirname(tree));
  repo.git('worktree', 'add', '-q', '-b', 'feat/1-old', tree, 'main');
  const { settings, ref } = projectSettings(tree);
  assert.equal(ref, DEVELOP_REF);
  assert.equal(settings.branches.develop, 'develop');
  run('git', ['worktree', 'remove', '--force', tree], { cwd: repo.dir });
});

test("git failing gives the folder's own", () => {
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW });
  const { settings, ref } = projectSettings(repo.dir, never);
  assert.equal(ref, null);
  assert.equal(settings.project, 'Portal on main');
  assert.equal(projectFile(repo.dir, DEVELOP_REF, 'CLAUDE.md', never), null);
});

test('a plain folder with settings naming develop never asks git', () => {
  const plain = mkdtempSync(join(tmpdir(), 'devkit plain '));
  dirs.push(plain);
  write(plain, FILE, NEW);
  assert.equal(projectSettings(plain, never).ref, null);
});

// Where refresh reads a project, and the audit with it (#95): origin's develop, where a refresh lands, even once main names develop.
test("refreshBase is origin's develop wherever the checkout has it, though the folder's own settings name develop", () => {
  const repo = repoWith({ ...NEW, project: 'Portal, its own file' });
  assert.equal(refreshBase(repo.dir, null), null, 'no develop on origin: where the settings were read');
  developAhead(repo, { 'CLAUDE.md': '# On develop\n' });
  assert.equal(projectSettings(repo.dir).ref, null, 'the settings in use are the folder\'s');
  assert.equal(refreshBase(repo.dir, null), DEVELOP_REF);
  assert.equal(refreshBase(repo.dir, 'HEAD'), DEVELOP_REF);
});

test("refreshBase gives the settings' ref back where git cannot answer, and never asks git in a plain folder", () => {
  const repo = repoWith();
  developAhead(repo, { [FILE]: NEW });
  assert.equal(refreshBase(repo.dir, 'HEAD', never), 'HEAD');
  const plain = mkdtempSync(join(tmpdir(), 'devkit plain '));
  dirs.push(plain);
  assert.equal(refreshBase(plain, null, never), null);
});
