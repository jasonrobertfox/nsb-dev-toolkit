import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { report, rollout } from '../plugins/devkit/scripts/rollout.mjs';
import { tempDir } from './helpers.mjs';

/** A projects folder with a toolkit project in each named folder, and a plain folder beside them. */
function projectsRoot(names) {
  const root = tempDir('devkit projects ');
  for (const name of names) {
    mkdirSync(join(root, name, '.claude'), { recursive: true });
    writeFileSync(join(root, name, '.claude', 'dev-toolkit.json'), JSON.stringify({ project: name, repo: `o/${name}`, commands: { check: 'npm test' } }));
  }
  mkdirSync(join(root, 'notes'));
  return root;
}

/** What refresh.mjs --json says, as one object, with the fields the rollout reads. */
const said = (over = {}) => ({
  version: '0.12.0', steps: [], extra: [], rules: [], rulesInSections: 0, pullRequest: null, issue: null,
  problems: [], stopped: false, applied: false, ...over,
});

/** A stand-in for running refresh.mjs: per project folder name, its exit status and printed object (or stderr). */
function refreshFake(answers) {
  const calls = [];
  const runNode = (script, args) => {
    calls.push([script, ...args]);
    const name = args[args.indexOf('--cwd') + 1].split(/[\\/]/).pop();
    const a = answers[name];
    if (a instanceof Error) return { status: 1, stdout: '', stderr: `${a.message}\n` };
    return { status: a.stopped ? 1 : 0, stdout: `${JSON.stringify(a)}\n`, stderr: '' };
  };
  runNode.calls = calls;
  return runNode;
}

const OWN = { file: 'CLAUDE.md', line: 17, text: '- Our own rule: deploy only on Fridays.' };

test('every toolkit project under the projects folder is refreshed with the shipped refresh.mjs, one after another, none stopping the rest', () => {
  const root = projectsRoot(['keep', 'portal', 'timber', 'wabi']);
  const runNode = refreshFake({
    keep: said({ steps: ['change CLAUDE.md\'s section'], applied: true, issue: 34, pullRequest: { number: 35, url: 'https://github.com/o/keep/pull/35' } }),
    portal: said(),
    timber: said({ steps: ['change CLAUDE.md\'s section'], extra: [OWN], stopped: true }),
    wabi: new Error('origin has no main: push it first'),
  });
  const done = rollout({ root, apply: true, refreshScript: '/shipped/refresh.mjs', runNode });
  assert.deepEqual(runNode.calls.map((c) => c.slice(0, 3)), ['keep', 'portal', 'timber', 'wabi'].map(() => ['/shipped/refresh.mjs', '--pr', '--json']));
  assert.deepEqual(done.map((r) => [r.name, r.state]), [['keep', 'merged'], ['portal', 'current'], ['timber', 'stopped'], ['wabi', 'failed']]);
  assert.equal(done[3].error, 'origin has no main: push it first');
  assert.deepEqual(done[2].extra, [OWN]);
});

test('a dry run asks each project what it would do and changes nothing', () => {
  const root = projectsRoot(['keep']);
  const runNode = refreshFake({ keep: said({ steps: ['make develop the default branch on GitHub'] }) });
  const done = rollout({ root, apply: false, refreshScript: '/shipped/refresh.mjs', runNode });
  assert.deepEqual(runNode.calls[0].slice(1, 3), ['--dry-run', '--json']);
  assert.deepEqual(done.map((r) => [r.name, r.state, r.steps]), [['keep', 'would', ['make develop the default branch on GitHub']]]);
});

test('the report names what merged, what stopped on lines a project wrote with how to go on, and what failed; the rules lines are counted for Jason', () => {
  const root = projectsRoot(['keep', 'portal', 'timber', 'wabi']);
  const memory = { file: 'C:/home/memory/old.md', line: 3, text: 'The Integrator ships.', tracked: false, why: 'names the Integrator' };
  const tracked = { file: 'docs/flow.md', line: 9, text: 'Ask the release manager.', tracked: true, why: 'names the release manager' };
  const runNode = refreshFake({
    keep: said({ steps: ['a', 'b'], applied: true, issue: 34, pullRequest: { number: 35, url: 'https://github.com/o/keep/pull/35' }, rules: [memory] }),
    portal: said({ rules: [tracked] }),
    timber: said({ steps: ['a'], extra: [OWN], stopped: true }),
    wabi: new Error('origin has no main: push it first'),
  });
  const lines = report(rollout({ root, apply: true, refreshScript: '/r.mjs', runNode }), { apply: true });
  assert.deepEqual(lines, [
    'Toolkit v0.12.0 rolled out to 4 projects:',
    '  keep: sections brought up, pull request #35 merged (https://github.com/o/keep/pull/35)',
    '  portal: already current',
    '  timber: stopped, nothing changed: 1 line the project wrote',
    '      CLAUDE.md line 17: - Our own rule: deploy only on Fridays.',
    '    to keep it, move it below <!-- devkit:end -->; to let it go, refresh.mjs --pr --drop there',
    '  wabi: failed: origin has no main: push it first',
    'Lines the rules check names, left for Jason (refresh --dry-run in the project lists them):',
    '  keep: 1 (1 untracked: a memory note or local file)',
    '  portal: 1 (docs/flow.md line 9)',
  ]);
});

test('a dry run report says what each project would do', () => {
  const root = projectsRoot(['keep', 'portal']);
  const runNode = refreshFake({ keep: said({ steps: ['make develop the default branch on GitHub', 'change CLAUDE.md\'s section'] }), portal: said() });
  assert.deepEqual(report(rollout({ root, apply: false, refreshScript: '/r.mjs', runNode }), { apply: false }), [
    'Toolkit v0.12.0 would roll out to 2 projects:',
    '  keep: would make develop the default branch on GitHub; change CLAUDE.md\'s section',
    '  portal: already current',
  ]);
});
