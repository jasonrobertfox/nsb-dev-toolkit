import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function project() {
  const dir = tempDir('devkit look project ');
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.8.0', project: 'demo', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
  }));
  return { dir, data: tempDir('devkit look data ') };
}

const run = (script) => (p, ...args) =>
  spawnSync(process.execPath, [join(SCRIPTS, script), ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });
const look = run('look.mjs');
const roadmap = run('roadmap.mjs');

test('show with no look prints nothing', () => {
  const r = look(project(), 'show');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('set then show prints the address, kept in the data folder and not in the project', () => {
  const p = project();
  const url = 'https://claude.ai/artifact/H2e4UVVzdLjaV9R2i6SVkW';
  const set = look(p, 'set', url);
  assert.equal(set.status, 0, set.stderr);
  assert.equal(set.stdout.trim(), `The look of o/n is ${url}.`);
  assert.equal(look(p, 'show').stdout.trim(), url);
  assert.ok(existsSync(join(p.data, 'looks', 'o__n.json')));
  assert.deepEqual(readdirSync(p.dir), ['.claude']);
});

test('set refuses what is not an address', () => {
  const p = project();
  const r = look(p, 'set', "Keep's look");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /https? address/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(look(p, 'show').stdout, '');
});

test('the look and the roadmap are kept apart', () => {
  const p = project();
  assert.equal(look(p, 'set', 'https://claude.ai/artifact/look').status, 0);
  assert.equal(roadmap(p, 'set', 'https://claude.ai/artifact/roadmap').status, 0);
  assert.equal(look(p, 'show').stdout.trim(), 'https://claude.ai/artifact/look');
  assert.equal(roadmap(p, 'show').stdout.trim(), 'https://claude.ai/artifact/roadmap');
});
