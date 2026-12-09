import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../plugins/devkit/scripts/lib/main.mjs';

const MAIN_URL = pathToFileURL(join(
  dirname(fileURLToPath(import.meta.url)),
  '..', 'plugins', 'devkit', 'scripts', 'lib', 'main.mjs',
)).href;

test('an imported module is not the entry script', () => {
  assert.equal(isMain(MAIN_URL), false);
});

test('the entry script is, and a module it imports is not, from a folder with a space', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit test '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'imported.mjs'), [
    `import { isMain } from ${JSON.stringify(MAIN_URL)};`,
    'export const importedIsMain = isMain(import.meta.url);',
  ].join('\n'));
  writeFileSync(join(dir, 'entry.mjs'), [
    `import { isMain } from ${JSON.stringify(MAIN_URL)};`,
    "import { importedIsMain } from './imported.mjs';",
    'console.log(JSON.stringify({ entry: isMain(import.meta.url), imported: importedIsMain }));',
  ].join('\n'));

  const result = spawnSync(process.execPath, [join(dir, 'entry.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { entry: true, imported: false });
});

/** A folder with a space holding `entry.mjs`, which prints whether it is the entry script. */
function entryFolder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'devkit test '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const real = join(dir, 'real folder');
  mkdirSync(real);
  writeFileSync(join(real, 'entry.mjs'), [
    `import { isMain } from ${JSON.stringify(MAIN_URL)};`,
    'console.log(JSON.stringify(isMain(import.meta.url)));',
  ].join('\n'));
  return { dir, real };
}

const runEntry = (path) => spawnSync(process.execPath, [path], { encoding: 'utf8' });

test('the entry script is found through another spelling of its path', (t) => {
  const { real } = entryFolder(t);
  const longPath = realpathSync.native(real);
  // On Windows the temp folder often has an 8.3 short spelling (C:\Users\JASONF~1\...);
  // when it has none, a different letter case is another spelling of the same path.
  const other = real !== longPath
    ? real
    : process.platform === 'win32' ? swapCase(longPath) : longPath;
  for (const folder of new Set([longPath, other])) {
    const result = runEntry(join(folder, 'entry.mjs'));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'true', folder);
  }
});

test('the entry script is found through a link to its folder', (t) => {
  const { dir, real } = entryFolder(t);
  const link = join(dir, 'linked folder');
  symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  const result = runEntry(join(link, 'entry.mjs'));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'true');
});

function swapCase(text) {
  return [...text].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('');
}
