import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT_RANGE, givePortBack, readPorts, takePort } from '../plugins/devkit/scripts/lib/ports.mjs';
import { holder, oneServerRefusal } from '../plugins/devkit/scripts/ports.mjs';
import { tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'ports.mjs');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function tempDir(prefix = 'devkit ports ') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

const free = async () => true;

test('a folder keeps its port, and two folders get two', async () => {
  const data = tempDir();
  const a = tempDir();
  const b = tempDir();
  const first = await takePort(data, a, { isFree: free });
  assert.ok(first >= PORT_RANGE.first && first <= PORT_RANGE.last, String(first));
  assert.equal(await takePort(data, a, { isFree: free }), first);
  const second = await takePort(data, b, { isFree: free });
  assert.notEqual(second, first);
  assert.equal(readPorts(data).length, 2);
});

test('a port another program listens on is skipped', async () => {
  const data = tempDir();
  const busy = createServer();
  await new Promise((done) => busy.listen({ port: PORT_RANGE.first, host: '127.0.0.1' }, done));
  try {
    assert.notEqual(await takePort(data, tempDir()), PORT_RANGE.first);
  } finally {
    await new Promise((done) => busy.close(done));
  }
});

test('a port given back is handed out again', async () => {
  const data = tempDir();
  const a = tempDir();
  const port = await takePort(data, a, { isFree: free });
  assert.equal(await givePortBack(data, a), port);
  assert.deepEqual(readPorts(data), []);
  assert.equal(await givePortBack(data, a), null, 'giving back twice is no error');
  assert.equal(await takePort(data, tempDir(), { isFree: free }), port);
});

test('a record whose folder is gone frees its port', async () => {
  const data = tempDir();
  const gone = tempDir();
  const port = await takePort(data, gone, { isFree: free });
  rmSync(gone, { recursive: true, force: true });
  assert.equal(await takePort(data, tempDir(), { isFree: free }), port);
  assert.equal(readPorts(data).length, 1);
});

/** A folder that is a project on the toolkit, with a dev server command. */
function projectFolder(command) {
  const dir = tempDir('devkit ports project ');
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.8.0', project: 'demo', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
    devServer: command ? { command, oneAtATime: false } : null,
  }));
  return dir;
}

function takeAsync(folder, data) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [SCRIPT, 'take', '--cwd', folder, '--data', data], { encoding: 'utf8' });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => (code === 0 ? done(out) : fail(new Error(`exit ${code}: ${err}`))));
  });
}

test('two projects asking at once get different ports', async () => {
  const data = tempDir();
  const outs = await Promise.all([takeAsync(projectFolder(null), data), takeAsync(projectFolder(null), data)]);
  const ports = outs.map((o) => Number(o.split('\n')[0]));
  assert.ok(ports.every((p) => p >= PORT_RANGE.first && p <= PORT_RANGE.last), outs.join(' | '));
  assert.notEqual(ports[0], ports[1]);
});

test('take prints the port, then the dev command with its port filled', () => {
  const data = tempDir();
  const dir = projectFolder('npm run dev -- --port {port}');
  const r = spawnSync(process.execPath, [SCRIPT, 'take', '--cwd', dir, '--data', data], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [port, command] = r.stdout.trim().split('\n');
  assert.match(port, /^\d+$/);
  assert.equal(command, `npm run dev -- --port ${port}`);
  const back = spawnSync(process.execPath, [SCRIPT, 'give-back', '--cwd', dir, '--data', data], { encoding: 'utf8' });
  assert.equal(back.status, 0, back.stderr);
  assert.deepEqual(readPorts(data), []);
});

test('the command line refuses what it does not know', () => {
  const r = spawnSync(process.execPath, [SCRIPT, 'borrow', '--data', tempDir()], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /take, give-back or list/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

/** A repo whose settings name a dev server, one at a time or not, and a linked worktree of it. */
function serverProject(oneAtATime) {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, '.claude'));
  writeFileSync(join(repo.dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    toolkit: '0.1.0', project: 'P', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
    devServer: { command: 'npm run dev -- --port {port}', oneAtATime },
  }));
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'Settings');
  const tree = join(tempDir('devkit tree '), 'w');
  repo.git('worktree', 'add', '-q', '-b', 'feat/1-x', tree);
  return { main: repo.dir, tree };
}

test('with oneAtATime, a second folder of the project is refused while the first server runs', async () => {
  const data = tempDir();
  const p = serverProject(true);
  const port = await takePort(data, p.main, { isFree: free });
  const running = async (n) => n !== port;
  const held = await holder(data, p.tree, { isFree: running });
  assert.equal(held?.port, port);
  assert.match(oneServerRefusal(held), new RegExp(`one dev server at a time here: .* runs one on ${port}`));
  assert.equal(await holder(data, p.tree, { isFree: free }), null, 'a port held with no server running does not count');
  assert.equal(await holder(data, p.main, { isFree: running }), null, 'its own folder is no other');
});

test('without oneAtATime, both folders run servers', async () => {
  const data = tempDir();
  const p = serverProject(false);
  const port = await takePort(data, p.main, { isFree: free });
  assert.equal(await holder(data, p.tree, { isFree: async (n) => n !== port }), null);
});
