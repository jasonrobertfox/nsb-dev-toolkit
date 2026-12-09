import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
