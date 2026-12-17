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
import { acronymOf } from '../plugins/devkit/scripts/lib/names.mjs';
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
  assert.deepEqual(settings.branches, { main: 'main', develop: null, production: null });
  assert.equal(settings.branches.production, null);
  assert.deepEqual(settings.commands, {
    check: 'npm test', ship: null, patch: null, rollback: null, live: null,
  });
  assert.deepEqual(settings.guard.commands, []);
  assert.equal('counters' in settings, false, 'counters are ignored');
  assert.equal(settings.devServer, null);
  assert.equal(settings.shipping, 'light');
});

test('every missing required field is named', () => {
  assert.deepEqual(validateSettings({}).length, 4);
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

test('the template is itself a valid settings file: adoption lands as split', () => {
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  assert.deepEqual(validateSettings(template), []);
  assert.equal(template.roles, 'split', 'adoption lands as split');
  assert.equal('level' in template, false, 'a split project needs no level');
  assert.equal('shipping' in template, false, 'a split project ships with its milestone');
  assert.equal(template.acronym, acronymOf(template.project));
  assert.equal(template.builders, 3);
  assert.equal(template.liveFolder, null);
  assert.ok(!('shipRunsCheck' in template.commands), 'no setting skips the whole check before the push');
  assert.deepEqual(template.branches, { main: 'main', develop: null, production: 'production' });
});

test('a commands.shipRunsCheck left in a project\'s file is read past: nothing skips the check before the push', () => {
  for (const value of [true, false]) {
    assert.deepEqual(validateSettings({ ...minimal(), commands: { check: 'npm test', shipRunsCheck: value } }), []);
  }
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify({ ...minimal(), commands: { check: 'npm test', ship: 'npm run release', shipRunsCheck: true } }));
  const { commands } = readSettings(dir);
  assert.ok(!('shipRunsCheck' in commands), 'the old setting is not passed on to any script');
  assert.equal(commands.ship, 'npm run release');
});

test('a project names its develop branch, or none', () => {
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify({ ...minimal(), level: 'managed', branches: { develop: 'develop' } }));
  assert.deepEqual(readSettings(dir).branches, { main: 'main', develop: 'develop', production: null });
  assert.deepEqual(validateSettings({ ...minimal(), branches: { develop: null } }), []);
  const notText = validateSettings({ ...minimal(), branches: { develop: 7 } });
  assert.equal(notText.length, 1);
  assert.match(notText[0], /branches.develop must be text or null/);
  for (const same of [{ develop: 'main' }, { main: 'trunk', develop: 'trunk' }, { develop: 'production', production: 'production' }]) {
    const problems = validateSettings({ ...minimal(), branches: same });
    assert.equal(problems.length, 1, JSON.stringify(same));
    assert.match(problems[0], /branches.develop must differ from main and production/);
  }
});

test('preview defaults to null and keeps an http or https address', () => {
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify(minimal()));
  assert.equal(readSettings(dir).preview, null);
  writeSettings(dir, JSON.stringify({ ...minimal(), preview: 'https://staging.example.com' }));
  assert.equal(readSettings(dir).preview, 'https://staging.example.com');
  assert.deepEqual(validateSettings({ ...minimal(), preview: 'http://localhost:4100/' }), []);
  assert.deepEqual(validateSettings({ ...minimal(), preview: null }), []);
});

test('a preview that is not an address is refused', () => {
  for (const preview of ['staging.example.com', 'ftp://x.example', '', 3]) {
    assert.deepEqual(validateSettings({ ...minimal(), preview }), ['preview must be an http or https address, or null'], String(preview));
  }
});

test('the settings template runs dev servers side by side, each on its own port', () => {
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  assert.equal(template.devServer.oneAtATime, false);
  assert.match(template.devServer.command, /\{port\}/);
  assert.equal(template.preview, null);
});

test('a settings file with no toolkit is valid, and one that still names it is too, and neither is read', () => {
  const { toolkit, ...withoutToolkit } = minimal();
  assert.deepEqual(validateSettings(withoutToolkit), []);
  assert.deepEqual(validateSettings(minimal()), []);
  for (const settings of [withoutToolkit, minimal()]) {
    const { dir } = tempRepo();
    writeSettings(dir, JSON.stringify(settings));
    assert.equal('toolkit' in readSettings(dir), false);
  }
});

test('the template has no counters, and a project that still has them is valid', () => {
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  assert.equal('counters' in template, false);
  assert.deepEqual(validateSettings({ ...template, counters: { migration: 'api/migrations' } }), []);
  assert.deepEqual(validateSettings({ ...template, counters: 5 }), [], 'ignored, whatever it holds');
});

const split = () => ({ project: 'Example Project', repo: 'owner/example-project', roles: 'split', commands: { check: 'npm test' } });

test('a file with none of the new keys reads as before, with the new keys\' defaults', () => {
  const managedFull = {
    ...minimal(), level: 'managed', shipping: 'full', commands: { check: 'npm test', ship: 'npm run ship', rollback: 'npm run back' },
  };
  for (const file of [minimal(), managedFull]) {
    const { dir } = tempRepo();
    writeSettings(dir, JSON.stringify(file));
    const settings = readSettings(dir);
    assert.equal(settings.roles, 'release-manager');
    assert.equal(settings.acronym, acronymOf(file.project));
    assert.equal(settings.builders, 3);
    assert.equal(settings.liveFolder, null);
    assert.equal(settings.level, file.level);
    assert.equal(settings.shipping, file.shipping ?? 'light');
  }
});

test('roles is release-manager or split', () => {
  assert.deepEqual(validateSettings({ ...minimal(), roles: 'release-manager' }), []);
  assert.deepEqual(validateSettings({ ...minimal(), roles: 'split' }), []);
  const problems = validateSettings({ ...minimal(), roles: 'team' });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /roles/);
});

test('a split project needs no level and reads as managed, shipping full', () => {
  for (const extra of [{}, { level: 'basics' }, { level: 'huge' }, { shipping: 'heavy' }, { shipping: 'light' }]) {
    const file = { ...split(), ...extra };
    assert.deepEqual(validateSettings(file), [], JSON.stringify(extra));
    const { dir } = tempRepo();
    writeSettings(dir, JSON.stringify(file));
    const settings = readSettings(dir);
    assert.equal(settings.roles, 'split');
    assert.equal(settings.level, 'managed');
    assert.equal(settings.shipping, 'full');
    assert.equal(settings.commands.rollback, null);
  }
});

test('acronym is text, trimmed; else the project\'s initials', () => {
  const { dir } = tempRepo();
  writeSettings(dir, JSON.stringify({ ...split(), acronym: ' Devkit ' }));
  assert.equal(readSettings(dir).acronym, 'Devkit');
  writeSettings(dir, JSON.stringify(split()));
  assert.equal(readSettings(dir).acronym, 'EP');
  for (const acronym of ['', '  ', 3]) {
    const problems = validateSettings({ ...split(), acronym });
    assert.equal(problems.length, 1, String(acronym));
    assert.match(problems[0], /acronym/);
  }
});

test('builders is a whole number, 1 or more', () => {
  const { dir } = tempRepo();
  for (const builders of [1, 5]) {
    writeSettings(dir, JSON.stringify({ ...split(), builders }));
    assert.equal(readSettings(dir).builders, builders);
  }
  for (const builders of [0, -1, 2.5, '3', null]) {
    const problems = validateSettings({ ...split(), builders });
    assert.equal(problems.length, 1, String(builders));
    assert.match(problems[0], /builders/);
  }
});

test('liveFolder is null or a path', () => {
  const { dir } = tempRepo();
  for (const [liveFolder, read] of [
    [null, null],
    [undefined, null],
    [{ path: '../app-live' }, { path: '../app-live' }],
    [{ path: 'C:/live', port: 4000 }, { path: 'C:/live' }],
  ]) {
    writeSettings(dir, JSON.stringify({ ...split(), liveFolder }));
    assert.deepEqual(readSettings(dir).liveFolder, read, JSON.stringify(liveFolder));
  }
  for (const liveFolder of ['../x', {}, { path: '' }, []]) {
    const problems = validateSettings({ ...split(), liveFolder });
    assert.equal(problems.length, 1, JSON.stringify(liveFolder));
    assert.match(problems[0], /liveFolder/);
  }
});
