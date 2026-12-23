import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { SECTION_END, SECTION_START, filledSection, withSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { removeOldHooks, update } from '../plugins/devkit/scripts/update.mjs';
import { project, tempDir } from './helpers.mjs';

const settings = { project: 'Portal', acronym: 'PT', repo: 'o/n', commands: { check: 'npm test' } };

test('a section is filled for the project, with no blank left', () => {
  for (const file of ['CLAUDE.md', 'AGENTS.md']) {
    const text = filledSection(file, settings);
    assert.ok(text.startsWith(SECTION_START) && text.trimEnd().endsWith(SECTION_END), file);
    assert.doesNotMatch(text, /\{\{/, file);
    assert.match(text, /`npm test`/, file);
    assert.match(text, /only the tests for what you changed\. The whole suite, `npm test`, runs once, before a production release/, file);
  }
  assert.match(filledSection('CLAUDE.md', settings), /`PT #<issue> · <few words>`/);
});

test('the section replaces the one between the markers and keeps the project\'s own text; a file without one gets it at the end', () => {
  const section = filledSection('CLAUDE.md', settings);
  const was = `# Portal\n\nOur own notes.\n\n${SECTION_START}\nold rules\n${SECTION_END}\n\nMore of ours.\n`;
  const now = withSection(was, section);
  assert.match(now, /^# Portal\n\nOur own notes\.\n\n<!-- devkit:start -->/);
  assert.doesNotMatch(now, /old rules/);
  assert.match(now, /<!-- devkit:end -->\n\nMore of ours\.\n$/);
  assert.equal(withSection(now, section), now, 'running it again changes nothing');
  assert.equal(withSection('# Portal\n', section), `# Portal\n\n${section}`);
});

test('the toolkit\'s old hooks come out of a clone, and a hook of the project\'s own goes back in place', () => {
  const hooks = tempDir('devkit hooks ');
  writeFileSync(join(hooks, 'pre-push'), '#!/bin/sh\n# devkit: pre-push guard\n');
  writeFileSync(join(hooks, 'devkit-pre-push.mjs'), '');
  writeFileSync(join(hooks, 'pre-push.before-devkit'), '#!/bin/sh\necho mine\n');
  writeFileSync(join(hooks, 'commit-msg'), '#!/bin/sh\n# devkit: commit-msg check\n');
  writeFileSync(join(hooks, 'devkit-commit-msg.mjs'), '');
  writeFileSync(join(hooks, 'post-commit'), '#!/bin/sh\n');
  assert.deepEqual(removeOldHooks(hooks, true), ['take out the pre-push hook', 'take out the commit-msg hook']);
  assert.ok(existsSync(join(hooks, 'devkit-pre-push.mjs')), 'a dry run changes nothing');
  removeOldHooks(hooks);
  assert.equal(readFileSync(join(hooks, 'pre-push'), 'utf8'), '#!/bin/sh\necho mine\n');
  for (const gone of ['devkit-pre-push.mjs', 'commit-msg', 'devkit-commit-msg.mjs', 'pre-push.before-devkit']) assert.equal(existsSync(join(hooks, gone)), false, gone);
  assert.ok(existsSync(join(hooks, 'post-commit')), 'other hooks are left alone');
  assert.deepEqual(removeOldHooks(hooks), [], 'a second run finds nothing');
});

test('update writes both sections on develop and pushes the commit; run again, it has nothing to do', () => {
  const p = project();
  const dry = update(p.dir, { dryRun: true });
  assert.match(dry.steps.join('\n'), /section in CLAUDE\.md and AGENTS\.md/);
  assert.equal(dry.commit, null);
  const done = update(p.dir);
  assert.ok(done.commit);
  const onDevelop = (file) => run('git', ['--git-dir', p.bare, 'show', `develop:${file}`]);
  assert.match(onDevelop('CLAUDE.md'), /## How Portal is worked on/);
  assert.match(onDevelop('AGENTS.md'), /<!-- devkit:start -->/);
  assert.deepEqual(update(p.dir).steps, []);
});
