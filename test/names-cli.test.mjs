import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'names.mjs',
);

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const cliIn = (cwd, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd });

/** A repo with its settings committed: `extra` goes into them. */
function projectWith(extra = {}) {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'), { recursive: true });
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    project: 'Example Project', repo: 'o/n', commands: { check: 'npm test' }, ...extra,
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  return repo;
}

test('the command line prints the one name asked for', () => {
  for (const [args, name] of [
    [['branch', 'feat', '143', 'Work in hand: internal landing (#143)'], 'feat/143-work-in-hand-internal-landing'],
    [['branch', 'fix', '7', 'Menu does not open'], 'fix/7-menu-does-not-open'],
    [['branch', 'chore', '9', 'Tidy the tests'], 'chore/9-tidy-the-tests'],
    [['title', '143', 'Work in hand'], '#143 Work in hand'],
    [['release', 'v0.47.0'], 'release/v0.47.0'],
    [['manager', 'v0.47.0'], 'Release manager (v0.47.0)'],
  ]) {
    const result = cli(...args);
    assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`);
    assert.equal(result.stdout, `${name}\n`, args.join(' '));
    assert.equal(result.stderr, '');
  }
});

test('the command line refuses bad arguments with a plain message', () => {
  for (const [args, message] of [
    [[], /branch, title, release, manager, architect or builder/],
    [['rename', '1', 'x'], /branch, title, release, manager, architect or builder/],
    [['branch', 'feature', '143', 'Work'], /feat, fix or chore/],
    [['branch', 'feat', 'abc', 'Work'], /issue number/],
    [['branch', 'feat', '143'], /title/],
    [['branch', 'feat', '143', '!!!'], /title/],
    [['title', '0', 'Work'], /issue number/],
    [['title', '143', '  '], /title/],
    [['release', '0.47.0'], /vX\.Y\.Z/],
    [['manager'], /vX\.Y\.Z/],
  ]) {
    const result = cli(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
    assert.equal(result.stdout, '');
  }
});

test('the role titles read the acronym from the settings at --cwd', () => {
  const { dir } = projectWith({ acronym: 'Devkit' });
  for (const [args, name] of [
    [['architect', 'v0.10.0'], 'Devkit Architect · RC v0.10.0'],
    [['builder', '30', 'settings, names, role record'], 'Devkit Builder #30 · settings, names, role record'],
  ]) {
    let result = cli(...args, '--cwd', dir);
    assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`);
    assert.equal(result.stdout, `${name}\n`, args.join(' '));
    result = cliIn(join(dir, '.claude'), ...args);
    assert.equal(result.status, 0, `${args.join(' ')} from .claude: ${result.stderr}`);
    assert.equal(result.stdout, `${name}\n`, `${args.join(' ')} from .claude`);
  }
});

test('with no acronym the project\'s initials are used', () => {
  const { dir } = projectWith();
  const result = cli('architect', 'v1.0.0', '--cwd', dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'EP Architect · RC v1.0.0\n');
});

test('the old commands take --cwd and ignore it', () => {
  const result = cli('title', '143', 'Work in hand', '--cwd', tmpdir());
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '#143 Work in hand\n');
});

test('the role titles refuse bad arguments with a plain message', () => {
  const { dir } = projectWith();
  const empty = mkdtempSync(join(tmpdir(), 'devkit empty '));
  try {
    for (const [args, message] of [
      [['architect', '--cwd', dir], /vX\.Y\.Z/],
      [['integrator', 'v0.10.0', '--cwd', dir], /^the Integrator is retired: there is no release role\. names\.mjs names branch, title, release, manager, architect or builder\n$/],
      [['builder', 'abc', 'topic', '--cwd', dir], /issue number/],
      [['builder', '3', '--cwd', dir], /topic/],
      [['builder', '3', '  ', '--cwd', dir], /topic/],
      [['architect', 'v1.0.0', '--cwd', empty], /dev-toolkit\.json/],
      [['architect', 'v1.0.0', '--cwd'], /--cwd/],
    ]) {
      const result = cli(...args);
      assert.notEqual(result.status, 0, args.join(' '));
      assert.match(result.stderr, message, args.join(' '));
      assert.doesNotMatch(result.stderr, /\n\s+at /, 'a plain message, not a stack trace');
      assert.equal(result.stdout, '');
    }
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
