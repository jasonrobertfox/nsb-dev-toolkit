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
    check: 'npm test', ship: null, patch: null, rollback: null, live: null, shipRunsCheck: false,
  });
  assert.deepEqual(settings.guard.commands, []);
  assert.deepEqual(settings.counters, {});
  assert.equal(settings.devServer, null);
  assert.equal(settings.shipping, 'light');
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

test('shipping is light or full, and full needs a ship and a rollback command', () => {
  const heavy = validateSettings({ ...minimal(), shipping: 'heavy' });
  assert.equal(heavy.length, 1);
  assert.ok(heavy[0].includes('shipping'));

  assert.deepEqual(validateSettings({ ...minimal(), shipping: 'light' }), []);

  const noRollback = validateSettings({ ...minimal(), shipping: 'full', commands: { check: 'npm test', ship: 'npm run ship' } });
  assert.equal(noRollback.length, 1);
  assert.ok(noRollback[0].includes('commands.rollback'));

  const neither = validateSettings({ ...minimal(), shipping: 'full' });
  assert.equal(neither.length, 2);
  assert.ok(neither.some((p) => p.includes('commands.ship')));

  const full = { ...minimal(), shipping: 'full', commands: { check: 'npm test', ship: 'npm run ship', rollback: 'npm run rollback' } };
  assert.deepEqual(validateSettings(full), []);
});

test('a full project reads as full', () => {
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify({
    ...minimal(), shipping: 'full', commands: { check: 'npm test', ship: 'npm run ship', rollback: 'npm run rollback' },
  }));
  assert.equal(readSettings(dir).shipping, 'full');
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
  assert.equal(template.level, 'basics', 'adoption always lands at basics');
  assert.equal(template.commands.shipRunsCheck, false);
  assert.deepEqual(template.branches, { main: 'main', production: 'production' });
  assert.equal(template.shipping, 'light');
});

test('commands.shipRunsCheck is true or false, and false when left out', () => {
  for (const value of [true, false]) {
    assert.deepEqual(validateSettings({ ...minimal(), commands: { check: 'npm test', shipRunsCheck: value } }), []);
  }
  for (const value of ['yes', 1, null]) {
    const problems = validateSettings({ ...minimal(), commands: { check: 'npm test', shipRunsCheck: value } });
    assert.deepEqual(problems, ['commands.shipRunsCheck must be true or false'], String(value));
  }
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify({ ...minimal(), commands: { check: 'npm test', ship: 'npm run release', shipRunsCheck: true } }));
  assert.equal(readSettings(dir).commands.shipRunsCheck, true);
});
