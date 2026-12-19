#!/usr/bin/env node
// A project's optional commands.live for a GitHub workflow triggered by a push.
// Usage: node live.mjs workflow <file>

import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { isMain } from './lib/main.mjs';

const WAIT_MS = 120_000;
const POLL_MS = 5_000;

/** Allow time for GitHub to register the push, then follow that run to its end. */
export async function main(argv, { env = process.env, exec = execFileSync, now = Date.now, sleep = delay } = {}) {
  const [kind, file] = argv;
  if (kind !== 'workflow' || !file?.trim() || file.startsWith('-') || argv.length !== 2) {
    throw new Error('Usage: node live.mjs workflow <file>');
  }
  const { DEVKIT_SHIP_SHA: sha, DEVKIT_SHIP_BRANCH: branch } = env;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('DEVKIT_SHIP_SHA needs the full commit from ship.mjs');
  if (!branch?.trim()) throw new Error('DEVKIT_SHIP_BRANCH needs the branch from ship.mjs');

  const gh = (args, opts) => exec('gh', ['run', ...args], { encoding: 'utf8', windowsHide: true, ...opts });
  const list = ['list', '--workflow', file, '--branch', branch, '--event', 'push', '--commit', sha, '--json', 'databaseId,headSha'];
  const deadline = now() + WAIT_MS;
  let run;
  for (let timeout = WAIT_MS; timeout > 0; timeout = deadline - now()) {
    try {
      run = JSON.parse(gh(list, { timeout })).find((r) => r.headSha === sha);
    } catch (err) {
      if (err.code === 'ETIMEDOUT') break;
      throw err;
    }
    if (run) break;
    const left = deadline - now();
    if (left > 0) await sleep(Math.min(POLL_MS, left));
  }
  if (!run) throw new Error(`timed out waiting for ${file} on ${branch} at ${sha}`);

  const id = String(run.databaseId);
  gh(['watch', id, '--exit-status'], { stdio: 'inherit' });
  // Only an explicit success counts, including when the run was already over.
  const result = JSON.parse(gh(['view', id, '--json', 'headSha,conclusion']));
  if (result.headSha !== sha || result.conclusion !== 'success') {
    throw new Error(`run ${id} did not confirm ${sha} live (got ${result.headSha}, ${result.conclusion})`);
  }
}

if (isMain(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
