import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'names.mjs',
);

const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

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
    [[], /branch, title, release or manager/],
    [['rename', '1', 'x'], /branch, title, release or manager/],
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
