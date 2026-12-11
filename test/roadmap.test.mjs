import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'roadmap.mjs');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function project() {
  const dir = tempDir('devkit roadmap project ');
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.8.0', project: 'demo', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
  }));
  return { dir, data: tempDir('devkit roadmap data ') };
}

const roadmap = (p, ...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });

test('show with no roadmap prints nothing', () => {
  const r = roadmap(project(), 'show');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('set then show prints the address, kept in the data folder and not in the project', () => {
  const p = project();
  const url = 'https://claude.ai/artifacts/abc-123';
  assert.equal(roadmap(p, 'set', url).status, 0);
  assert.equal(roadmap(p, 'show').stdout.trim(), url);
  assert.ok(existsSync(join(p.data, 'roadmaps', 'o__n.json')));
});

test('set refuses what is not an address', () => {
  const p = project();
  const r = roadmap(p, 'set', 'my roadmap');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /https? address/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(roadmap(p, 'show').stdout, '');
});
