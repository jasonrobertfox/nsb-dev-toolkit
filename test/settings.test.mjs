import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SETTINGS_FILE,
  SettingsError,
  readSettings,
  validateSettings,
} from '../plugins/devkit/scripts/lib/settings.mjs';
import { tempRepo } from './helpers.mjs';

const TEMPLATE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'templates', 'dev-toolkit.json',
);

const minimal = () => ({
  toolkit: '0.1.0',
  project: 'Timber Frame Analyzer',
  repo: 'jasonrobertfox/japanese-carpentry-learn-build',
  level: 'basics',
  commands: { check: 'npm test' },
});

function writeSettings(dir, text) {
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, SETTINGS_FILE), text);
}

test('a valid file reads with defaults filled', () => {
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify(minimal()));
  const settings = readSettings(dir);
  assert.equal(settings.project, 'Timber Frame Analyzer');
  assert.deepEqual(settings.keepEfforts, []);
  assert.deepEqual(settings.branches, { main: 'main', production: null });
  assert.equal(settings.branches.production, null);
  assert.deepEqual(settings.commands, {
    check: 'npm test', ship: null, patch: null, rollback: null, live: null,
  });
  assert.deepEqual(settings.guard.commands, []);
  assert.deepEqual(settings.counters, {});
  assert.equal(settings.devServer, null);
});

test('every missing required field is named', () => {
  assert.deepEqual(validateSettings({}).length, 5);
  assert.ok(validateSettings({}).some((p) => p.includes('commands.check')));
});

test('level must be basics or managed', () => {
  const problems = validateSettings({ ...minimal(), level: 'everything' });
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes('level'));
});

test('repo must be owner/name', () => {
  const problems = validateSettings({ ...minimal(), repo: 'nsb-keep' });
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes('repo'));
  assert.deepEqual(validateSettings(minimal()), []);
});

test('no file throws SettingsError code missing', () => {
  const { dir } = tempRepo();
  assert.throws(() => readSettings(dir), (err) => {
    assert.ok(err instanceof SettingsError);
    assert.equal(err.code, 'missing');
    assert.ok(Array.isArray(err.problems));
    return true;
  });
});

test('unparseable JSON throws SettingsError code invalid', () => {
  const { dir } = tempRepo();
  writeSettings(dir, '{ "toolkit": ');
  assert.throws(() => readSettings(dir), (err) => {
    assert.ok(err instanceof SettingsError);
    assert.equal(err.code, 'invalid');
    assert.equal(err.problems.length, 1);
    return true;
  });
});

test('the template is itself a valid settings file', () => {
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  assert.deepEqual(validateSettings(template), []);
  assert.equal(template.level, 'managed');
  assert.deepEqual(template.branches, { main: 'main', production: 'production' });
});
