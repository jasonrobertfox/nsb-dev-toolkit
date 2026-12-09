import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { tempRepo } from './helpers.mjs';

test('run returns trimmed output from a folder with a space', () => {
  const { dir } = tempRepo();
  assert.match(dir, / /);
  assert.equal(run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir }), 'main');
});
test('run throws with stderr', () => {
  assert.throws(() => run('git', ['no-such-command']), /no-such-command/);
});
