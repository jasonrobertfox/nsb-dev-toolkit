import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit');

/** A file's text, by its path inside the plugin folder (or inside `root`). */
export function read(relPath, root = PLUGIN) {
  return readFileSync(join(root, relPath), 'utf8');
}

/** The `key: value` pairs of a file's leading `---` block; indented lines continue the value above. */
function frontmatter(text) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!block) return null;
  const fields = {};
  let key = null;
  for (const line of block[1].split(/\r?\n/)) {
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (pair) {
      key = pair[1];
      fields[key] = pair[2];
    } else if (key && /^\s+\S/.test(line)) {
      fields[key] += ` ${line.trim()}`;
    }
  }
  return fields;
}

/**
 * Check a skill's SKILL.md: frontmatter with its name and a description holding
 * every trigger; every script it names exists and is named; every `mustSay`
 * regex matches and no `mustNotSay` regex does. Throws on the first miss.
 */
export function checkSkill(name, { triggers = [], scripts = [], mustSay = [], mustNotSay = [] } = {}, root = PLUGIN) {
  const text = read(join('skills', name, 'SKILL.md'), root);
  const fields = frontmatter(text);
  assert.ok(fields, `${name}: SKILL.md has no frontmatter`);
  assert.equal(fields.name, name, `${name}: frontmatter name`);
  assert.ok(fields.description, `${name}: frontmatter has no description`);
  for (const trigger of triggers) {
    assert.ok(fields.description.includes(trigger), `${name}: description lacks "${trigger}"`);
  }
  for (const script of scripts) {
    assert.ok(existsSync(join(root, script)), `${name}: ${script} does not exist`);
    assert.ok(text.includes(script), `${name}: does not name ${script}`);
  }
  for (const pattern of mustSay) assert.match(text, pattern, `${name}: should say ${pattern}`);
  for (const pattern of mustNotSay) assert.doesNotMatch(text, pattern, `${name}: should not say ${pattern}`);
}

test('checkSkill passes a good skill and stops a bad one', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'devkit skills '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'skills', 'demo'), { recursive: true });
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'scripts', 'demo.mjs'), '');
  writeFileSync(
    join(root, 'skills', 'demo', 'SKILL.md'),
    '---\nname: demo\ndescription: Use when Jason says "show a demo"\n  or "try it".\n---\n\nRun `scripts/demo.mjs`. Never push `main`.\n',
  );
  const good = { triggers: ['show a demo', 'try it'], scripts: ['scripts/demo.mjs'], mustSay: [/Never push `main`/], mustNotSay: [/fixes #/] };
  checkSkill('demo', good, root);
  assert.throws(() => checkSkill('demo', { ...good, triggers: ['ship it'] }, root), /lacks "ship it"/);
  assert.throws(() => checkSkill('demo', { ...good, scripts: ['scripts/gone.mjs'] }, root), /does not exist/);
  assert.throws(() => checkSkill('demo', { ...good, mustSay: [/release manager/] }, root), /should say/);
  assert.throws(() => checkSkill('demo', { ...good, mustNotSay: [/push/] }, root), /should not say/);
  writeFileSync(join(root, 'skills', 'demo', 'SKILL.md'), 'No frontmatter.\n');
  assert.throws(() => checkSkill('demo', {}, root), /no frontmatter/);
});

test('STANDARD.md names the whole standard on one page', () => {
  const text = read('STANDARD.md');
  for (const word of [
    'feat/', 'fix/', 'chore/', 'release/vX.Y.0', '`production`',
    '`planned`', '`building`', '`to-look`', '`handed-over`', '`in-release`',
    'Reports: #n', 'v0.1.0', 'patch', 'basics', 'managed',
  ]) {
    assert.ok(text.includes(word), `STANDARD.md lacks ${word}`);
  }
  assert.match(text, /remote controllable by default/i);
  assert.match(text, /never sets `remoteControlAtStartup` to `false`/);
  assert.match(text, /gh pr merge/);
  assert.ok(text.split('\n').length <= 175, 'STANDARD.md is over 175 lines');
});

test('STANDARD.md says how heavy a ship is, that checks run once, and how batches hand over', () => {
  const text = read('STANDARD.md');
  const section = (title) => {
    const at = text.indexOf(`\n## ${title}\n`);
    assert.notEqual(at, -1, `STANDARD.md has no "${title}" section`);
    const next = text.indexOf('\n## ', at + 1);
    return text.slice(at, next === -1 ? undefined : next);
  };
  const shipping = section('Shipping');
  for (const word of ['`light`', '`full`', '`commands.check`', '`commands.ship`', '`commands.rollback`', '/code-review', '/security-review', 'release/vX.Y.0', 'scripts/next-version.mjs']) {
    assert.ok(shipping.includes(word), `the Shipping section lacks ${word}`);
  }
  assert.match(shipping, /^1\. /m, 'the Shipping section has numbered steps');
  assert.match(shipping, /after the last/, 'a full batch is checked once, after its last branch');
  assert.doesNotMatch(text, /after each merge/, 'the check does not run after each merge');
  assert.match(shipping, /`commands\.ship` where it has one/, 'a light project may have no ship command');
  assert.match(shipping, /asks Jason how the project ships/);
  const full = shipping.slice(shipping.indexOf('A full ship'));
  const order = ['/code-review', 'fix what they find', 'The check, once',"Jason's yes"].map((word) => full.indexOf(word));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `the full order is reviews, fixes, check, yes: ${order}`);
  const manager = section('The release manager');
  assert.match(manager, /light ship/, 'the release manager rules say what follows a light ship');
  assert.match(manager, /After a full release, or when Jason asks, it refreshes the dashboard/, 'the dashboard, Keep line and fresh session follow a full release');
  assert.doesNotMatch(section('The two levels'), /cleanup runs after each ship/);
  assert.doesNotMatch(text, /the release closes its issues/);
  assert.match(section('Issues, milestones and labels'), /In a project that ships `full`, the milestone's description/);
  const checking = section('Checking');
  assert.match(checking, /runs the checks itself/, 'a ship command that checks needs no separate check');
  assert.match(checking, /free when nothing changed since the hand-over/);
  assert.match(checking, /always checks its own work once/);
  assert.match(checking, /never checks work still in progress/);
  assert.ok(checking.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"'));
  assert.match(checking, /--again/);
  assert.ok(section('Sessions').includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/overlap.mjs" --cwd .'));
  assert.match(section('The two levels'), /`shipping`/);
});

test('STANDARD.md says how sessions use the board of work in flight', () => {
  const text = read('STANDARD.md');
  const at = text.indexOf('\n## Sessions\n');
  const sessions = text.slice(at, text.indexOf('\n## ', at + 1));
  assert.ok(sessions.includes('scripts/work.mjs'), 'the Sessions section names work.mjs');
  assert.match(sessions, /handed over/);
  assert.match(sessions, /work in progress/);
  assert.ok(text.split('\n').length <= 175, 'STANDARD.md is over 175 lines');
});

test('start-feature sets up the issue, label, branch and session, then brainstorms', () => {
  checkSkill('start-feature', {
    triggers: ['start a feature', 'new feature', 'fix #'],
    scripts: ['scripts/labels.mjs', 'scripts/names.mjs'],
    mustSay: [/building/, /origin\/main/, /superpowers:brainstorming/, /`shipping` is `full`/, /rebase --abort/, /--body-file/],
    mustNotSay: [/git push origin main/, /node -e/, /fixes #/],
  });
});

test('hand-over rebases, checks, pushes and hands the branch to whoever ships', () => {
  checkSkill('hand-over', {
    triggers: ['hand over', 'ready to ship'],
    scripts: ['scripts/labels.mjs', 'scripts/role.mjs'],
    mustSay: [/handed-over/, /Reports: #/, /rebase/, /`shipping`/, /STANDARD\.md/, /do not run it again|not run again/, /never on/],
    mustNotSay: [/git push origin main/, /node -e/, /fixes #/],
  });
});

test('the CLAUDE.md section stands alone for a session without the plugin', () => {
  const text = read('templates/claude-md-section.md');
  for (const word of ['<!-- devkit:start -->', '<!-- devkit:end -->', 'never push `main`', 'Reports:', 'pull request', '{{check}}', '{{project}}', '/devkit:']) {
    assert.ok(text.includes(word), `the section lacks ${word}`);
  }
  assert.ok(text.split('\n').length < 25, 'the section is 25 lines or more');
});
