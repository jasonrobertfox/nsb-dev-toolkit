import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSettings } from '../plugins/devkit/scripts/lib/settings.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = join(REPO, 'plugins', 'devkit');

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
    'feat/', 'fix/', 'chore/', '`develop`', '`production`',
    '`planned`', '`building`', '`to-look`', '`finished`',
    'Reports: #n', 'v0.1.0', 'patch', 'basics', 'managed',
  ]) {
    assert.ok(text.includes(word), `STANDARD.md lacks ${word}`);
  }
  assert.match(text, /remote controllable by default/i);
  assert.match(text, /never sets `remoteControlAtStartup` to `false`/);
  assert.match(text, /gh pr merge/);
  assert.ok(text.split('\n').length <= 230, 'STANDARD.md is over 230 lines');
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
  for (const word of ['`light`', '`full`', '`commands.check`', '`commands.ship`', '`commands.rollback`', '/code-review', '/security-review', '`develop`', 'scripts/next-version.mjs']) {
    assert.ok(shipping.includes(word), `the Shipping section lacks ${word}`);
  }
  assert.match(shipping, /^1\. /m, 'the Shipping section has numbered steps');
  assert.match(shipping, /after the last/, 'a full release is checked once, after its last merge and fix');
  assert.doesNotMatch(text, /release\/vX\.Y\.0/, 'develop is the candidate: no release branch');
  assert.match(shipping, /fast-forward `main` to `develop`/, 'a managed release is develop going into main');
  assert.match(shipping, /origin\/main\.\.develop/, 'the review pass reads what develop holds that main lacks');
  assert.match(shipping, /merges nothing more into `develop`|nothing more is merged into `develop`/, 'a release freezes develop');
  assert.match(shipping, /`commands\.ship` where it has one/, 'a light project may have no ship command');
  assert.match(shipping, /asks Jason how the project ships/);
  const full = shipping.slice(shipping.indexOf('A full ship'));
  const order = ['merged into it', '/code-review', 'one pass', 'The whole check, once',"Jason's yes"].map((word) => full.indexOf(word));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `the full order is merges, one review pass and its fixes, check, yes: ${order}`);
  const manager = section('The release manager');
  assert.match(manager, /work starts at the release manager/, 'in a managed project work starts at the release manager');
  assert.ok(manager.includes('scripts/start-work.mjs'), 'the release manager sets up each batch with start-work.mjs');
  assert.match(manager, /no new feature work/);
  assert.match(manager, /merge conflicts/i, 'the release manager fixes while consolidating');
  assert.match(manager, /light ship/, 'the release manager rules say what follows a light ship');
  assert.doesNotMatch(manager, /After a full release, or when Jason asks/, 'every release closes the same way, on one question');
  const closing = manager.split('\n').find((l) => l.includes('one closing question'));
  assert.ok(closing, 'the release manager closes a release with one closing question');
  for (const word of ['close and clean up', 'close and start the next release', 'one yes', 'work sessions archived', 'here and on GitHub', 'dashboard', 'Keep effort', 'detached', 'stops shipping']) {
    assert.ok(closing.includes(word), `the closing question rule lacks ${word}`);
  }
  assert.match(section('Shipping'), /GitHub release/, 'a ship writes a GitHub release with notes');
  assert.ok(section('Shipping').indexOf('GitHub release') > section('Shipping').indexOf('Tag the version'), 'the GitHub release comes after the tag');
  const cleanup = section('Cleanup');
  for (const word of ['already on the main branch', '`origin/develop`', 'uncommitted', 'open session', 'unmerged', 'force', 'dry run']) {
    assert.ok(cleanup.includes(word), 'the Cleanup section lacks ' + word);
  }
  assert.match(cleanup, /never `develop` or its checkout/);
  assert.match(cleanup, /after a release it is shown in the closing question, whose one yes covers the sweep and the merged branches on GitHub/);
  assert.match(cleanup, /a sweep Jason asks for by itself removes on his yes, and its merged branches on GitHub go only on a separate yes/);
  assert.match(cleanup, /never with force\./, 'a sweep never forces, whoever asks for it');
  assert.match(text, /dashboard/i);
  assert.match(manager, /up to .origin\/main. before/);
  assert.match(section('Checking'), /basics project[^.]*runs it once when it ships/);
  assert.doesNotMatch(text, /tried one at a time/, 'a failed check is fixed on the candidate');
  assert.doesNotMatch(text, /batch is closed/, 'the release manager starts when everything is back');
  assert.doesNotMatch(text, /start-feature` runs it/, 'start-work.mjs checks for clashes when work is set up');
  assert.doesNotMatch(text, /lends the dev server/);
  assert.doesNotMatch(text, /once more/);
  assert.match(text, /In a managed project a work session never pushes `main`/);
  const light = shipping.slice(shipping.indexOf('A light ship'), shipping.indexOf('A full ship'));
  const lightOrder = ['check.mjs', "Jason's yes", 'Merge the branch into `main`', 'push `main`', 'run `commands.ship`'].map((w) => light.indexOf(w));
  assert.ok(lightOrder.every((at, i) => at !== -1 && (i === 0 || at > lightOrder[i - 1])), `the light order is check, yes, merge, push, ship: ${lightOrder}`);
  assert.match(full, /fix what breaks, on the candidate/);
  assert.match(full, /`commands\.rollback`/);
  assert.match(text, /a fix after a failed check earns the next run/);
  assert.doesNotMatch(section('The two levels'), /cleanup runs after each ship/);
  assert.doesNotMatch(text, /the release closes its issues/);
  assert.match(section('Issues, milestones and labels'), /In a project that ships `full`, the milestone's description/);
  const checking = section('Checking');
  assert.match(checking, /before `main` is pushed, even where the ship command or a workflow runs the checks again/,
    'the whole check passes on the candidate before the push, whatever runs after it');
  assert.doesNotMatch(checking, /gets no separate check/, 'a ship command that checks no longer excuses the check before the push');
  assert.match(checking, /only the tests for what it touched, once/, 'a work session runs only its own tests');
  assert.match(checking, /never the whole check/);
  assert.doesNotMatch(checking, /always checks its own work once/, 'a work session no longer checks before handing over');
  assert.match(checking, /once, on the candidate/);
  assert.match(checking, /clean checkout/);
  assert.match(checking, /on `develop` after each merge, before `develop` is pushed/, 'develop is pushed only once the whole check has passed on it');
  assert.match(checking, /A release is what is on `develop`/);
  assert.doesNotMatch(checking, /A release waits for the whole batch/);
  assert.match(shipping, /Actions page/, 'a ship through a GitHub workflow is watched on its Actions page');
  assert.doesNotMatch(text, /gh run/, 'STANDARD.md names no CI run command');
  assert.doesNotMatch(text, /\bCI\b/, 'testing is local: STANDARD.md does not lean on CI');
  assert.match(checking, /never rerun until green/i);
  assert.match(checking, /one pass/);
  assert.match(checking, /follow-up issues/);
  assert.match(checking, /about three pieces/);
  assert.match(checking, /never checks work still in progress/);
  assert.ok(checking.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"'));
  assert.match(checking, /--again/);
  assert.ok(section('Sessions').includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/overlap.mjs" --cwd .'));
  assert.match(section('The two levels'), /`shipping`/);
  assert.match(section('The two levels'), /`\/devkit:adopt` always brings a project in at `basics`/);
  assert.doesNotMatch(text, /shipRunsCheck/, 'no setting moves the whole check to after the push');
  assert.ok(light.indexOf('`package.json`') !== -1 && light.indexOf('`package.json`') < light.indexOf('push `main`'), 'the light list sets the version before the push');
  assert.match(shipping, /`cmd\.exe`[^.]*Git Bash/, 'the commands run under cmd.exe on Windows');
  assert.match(section('Issues, milestones and labels'), /Keep sweep \(a later step, not built yet\)/);
  assert.match(manager, /light ship[^.]*GitHub release[^.]*issues closed[^.]*sweep[^.]*dashboard/, 'what follows a light ship agrees with every ship');
  assert.doesNotMatch(manager, /nothing follows but/);
});

test('STANDARD.md says how sessions use the board of work in flight', () => {
  const text = read('STANDARD.md');
  const at = text.indexOf('\n## Sessions\n');
  const sessions = text.slice(at, text.indexOf('\n## ', at + 1));
  assert.ok(sessions.includes('scripts/work.mjs'), 'the Sessions section names work.mjs');
  assert.match(sessions, /handed over/);
  assert.match(sessions, /work in progress/);
  assert.doesNotMatch(sessions, /sends it back to that session/, 'a conflict is the release manager\'s to resolve');
  assert.doesNotMatch(sessions, /runs the check, pushes/, 'a work session does not run the whole check before handing over');
  assert.ok(text.split('\n').length <= 230, 'STANDARD.md is over 230 lines');
});

test('STANDARD.md says a work session finishes what it finds, and its area is no fence', () => {
  const text = read('STANDARD.md');
  const at = text.indexOf('\n## Sessions\n');
  const lines = text.slice(at, text.indexOf('\n## ', at + 1)).split('\n');
  const finish = lines.findIndex((l) => l.startsWith('- A work session finishes what it finds'));
  assert.notEqual(finish, -1, 'the Sessions section has the finish-what-you-find rule');
  const rule = lines[finish];
  assert.match(rule, /fault or loose end/);
  assert.match(rule, /even outside its area/);
  assert.match(rule, /where it starts, not a fence/);
  assert.match(rule, /only for what Jason himself sets aside or a different feature that needs its own design/);
  assert.match(rule, /asked of him first/);
  assert.match(rule, /never filed to avoid finishing/);
  assert.match(lines[finish + 1], /^ {2}\*[^*]+\*$/, 'the rule has its italic why on the next line');
  const message = lines.find((l) => l.startsWith("- A work session's hand-over note is its only message"));
  assert.match(message, /hand-over note[^.]*only message/);
  assert.match(message, /file outside its area it touches/);
  assert.doesNotMatch(message, /one line to the release manager/, 'no note but the hand-over note');
  assert.match(message, /release manager resolves any clash at merge/);
  assert.ok(text.split('\n').length <= 230, 'STANDARD.md is over 230 lines');
});

test('start-feature sets up the issue, label, branch and session, then brainstorms', () => {
  checkSkill('start-feature', {
    triggers: ['start a feature', 'new feature', 'fix #'],
    scripts: ['scripts/labels.mjs', 'scripts/names.mjs', 'scripts/start-work.mjs', 'scripts/work.mjs'],
    mustSay: [/building/, /origin\/main/, /superpowers:brainstorming/, /`shipping` is `full`/, /rebase --abort/, /--body-file/,
      /start-work\.mjs/, /work\.mjs claim/, /release manager/, /--dry-run/,
      /superpowers:writing-plans/, /superpowers:executing-plans/, /superpowers:test-driven-development/, /docs\/superpowers\/specs\//,
      /docs\/superpowers\/plans\//, /never `superpowers:finishing-a-development-branch`/],
    mustNotSay: [/git push origin main/, /node -e/, /fixes #/, /tell the release manager the feature has started/, /git worktree add/,
      /[Aa]sk the release manager for/, /Never push `main`/],
  });
  const startFeature = read('skills/start-feature/SKILL.md');
  const fromBrief = startFeature.slice(startFeature.indexOf('## Started from a brief'), startFeature.indexOf('## In a managed project'));
  assert.match(fromBrief, /read the design/, 'a session started from a brief reads its design first');
  assert.match(fromBrief, /Jason's OK before any code/);
  assert.ok(fromBrief.indexOf('prototype first') !== -1 && fromBrief.indexOf('prototype first') < fromBrief.indexOf('write the plan'),
    'a design that says prototype first gets its prototype before the plan');
  const step10 = startFeature.split('\n').find((l) => l.startsWith('10. '));
  assert.match(step10, /prototype first[^.]*before (the|its) plan/, 'step 10 puts a prototype the design asks for before the plan');
  assert.match(startFeature, /outside your area/);
  assert.match(startFeature, /no dev server by yourself and never ask to/);
  assert.ok(startFeature.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"'), 'a dev server Jason asks for runs on its own port');
  assert.match(startFeature, /stop it when you hand over/);
  assert.doesNotMatch(startFeature, /exits 2|--force/, 'start-work.mjs never refuses over shared files');
  assert.match(startFeature, /hand over by yourself/);
  const finish = startFeature.split('\n').find((l) => l.startsWith('- Finish what you find'));
  assert.ok(finish, 'All along says finish what you find');
  assert.match(finish, /fixed here even outside your area, which is where you start, not a fence/);
  assert.match(finish, /only for what Jason himself sets aside or a different feature that needs its own design, after asking him, and never to avoid finishing/);
  const message = startFeature.split('\n').find((l) => l.startsWith('- Send no message to any session but your hand-over note'));
  assert.ok(message, 'All along says the hand-over note is the only message');
  assert.match(message, /a file outside your area you just touch/);
  assert.match(message, /release manager resolves any clash when it merges/);
  assert.doesNotMatch(startFeature, /one line before touching a file outside your area/);
  assert.doesNotMatch(startFeature, /except one when you need a file/, 'the old fence wording is gone');
  assert.match(startFeature, /In a managed project, never push `main`/);
  assert.match(startFeature, /In a basics project.*ship/);
  const allAlong = startFeature.slice(startFeature.indexOf('## All along'));
  assert.ok(allAlong.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>'), 'a work session labels what Jason should look at');
  assert.ok(read('skills/start-feature/SKILL.md').split('\n').length < 60, 'start-feature is 60 lines or more');
});

test('hand-over rebases, runs only its own tests, pushes and hands the branch to whoever ships', () => {
  checkSkill('hand-over', {
    triggers: ['hand over', 'ready to ship'],
    scripts: ['scripts/labels.mjs', 'scripts/role.mjs', 'scripts/work.mjs'],
    mustSay: [/by yourself/, /Reports: #/, /rebase/, /`shipping`/, /STANDARD\.md/, /never on/, /Shipping section/,
      /only the tests for what you touched/, /full suite only if Jason asks/, /work\.mjs hand-over/, /one note/,
      /never `superpowers:finishing-a-development-branch`/, /names the design and plan files/],
    mustNotSay: [/git push origin main/, /node -e/, /fixes #/, /check\.mjs/, /\bCI\b/, /gh run/, /commands\.check`\s+(again|twice)/, /Run `commands\.check`/,
      /overlap\.mjs/, /set <n> handed-over/],
  });
  const handOver = read('skills/hand-over/SKILL.md');
  assert.match(handOver, /every task in your plan is done and the tests for what you touched pass/, 'a session hands over by itself');
  assert.match(handOver, /no "done" from Jason/);
  assert.match(handOver, /set <n> building/, 'a to-look label goes back to building at hand-over');
  assert.match(handOver, /Stop any dev server this session started/);
  assert.match(handOver, /tell Jason in one or two lines/);
  assert.match(handOver, /titled[^.]*role/, 'the note goes to the release manager found by its title');
  assert.match(handOver, /the session that started this one/);
  assert.match(handOver, /pass it on/);
  const rebase = handOver.split('\n').find((l) => l.startsWith('1. '));
  assert.match(rebase, /rebase on the base your brief names: `git rebase origin\/develop` in a managed project, `git rebase origin\/main` in a basics one or for a patch, or `git rebase origin\/<that branch>` when your brief started it from another piece/,
    'a branch rebases on the base its brief names, never main for work cut from develop, which would flatten its merges');
  assert.match(handOver, /git log origin\/<base>\.\.HEAD/, 'the commit check reads only what the branch adds to its base');
  assert.match(handOver, /never on `main`, `develop` or `production`/);
  assert.match(read('STANDARD.md'), /rebases on the base its brief names \(`origin\/develop` in a managed project, `origin\/main` in a basics one or for a patch, or the piece it was cut from\)/);
  const managedPath = handOver.slice(handOver.indexOf('## In a managed project'), handOver.indexOf('## In a basics project'));
  assert.match(managedPath, /note holds[^\n]*anything you found and didn't finish, with why\. "Outside my area" is not a reason\./, 'the note lists what was found and not finished');
  const basicsPath = handOver.slice(handOver.indexOf('## In a basics project'));
  assert.match(basicsPath, /yes to ship[^\n]*anything you found and didn't finish, with why/, 'the ask names what was found and not finished');
  const basicsOrder = ['whole check once', 'yes to ship', 'main checkout', '--ff-only', 'push `main`'].map((w) => basicsPath.indexOf(w));
  assert.ok(basicsOrder.every((at, i) => at !== -1 && (i === 0 || at > basicsOrder[i - 1])), `check, then the yes, then merge in the main checkout, then push: ${basicsOrder}`);
  assert.doesNotMatch(handOver, /shipRunsCheck/, 'no setting skips the whole check before the push');
  assert.doesNotMatch(basicsPath, /skip this/, 'the basics path always runs the whole check before the yes');
  assert.match(basicsPath, /before `main` is pushed, even where the ship command or a workflow runs the checks again/);
  assert.ok(handOver.split('\n').length < 60, 'hand-over is 60 lines or more');
});

const RELEASE_MANAGER_SECTIONS = [
  'Starting the release session', 'Planning the work with Jason', 'When work comes back',
  'Putting the release together', 'Shipping', 'Afterwards',
];

test('release-manager plans the work, starts the sessions, integrates and ships', () => {
  checkSkill('release-manager', {
    triggers: ['release manager', 'start a release manager', 'ship the release', 'plan the work',
      'next release', 'this is the release session', 'release session'],
    scripts: ['scripts/role.mjs', 'scripts/start-work.mjs', 'scripts/work.mjs', 'scripts/check.mjs', 'scripts/next-version.mjs', 'scripts/names.mjs',
      'scripts/develop.mjs', 'scripts/labels.mjs'],
    mustSay: [/role\.mjs take/, /start-work\.mjs/, /work\.mjs list/, /check\.mjs/, /Jason's yes/i, /leave_off/,
      /never by hand/, /no new feature work/, /`shipping` is `full`/, /one review pass/, /never rerun/, /follow-up/, /nothing uncommitted/,
      /github\.com\/.*\/actions/, /Ready to release\?/, /--dry-run/, /`use_worktree: false`/, /under 60 characters/,
      /gh issue list --repo <repo> --state open --search "<words>"/, /before `main` is pushed/,
      /superpowers:brainstorming/, /--design <doc>/, /--from <branch>/, /docs\/superpowers\/specs\//, /one plain line/, /\/devkit:ask/,
      /handed over/, /never superpowers' browser-tab companion/, /a piece before any piece that builds on it/, /what was not built as designed/],
    mustNotSay: [/exits 2/, /outside its area/, /set <n> (in-release|handed-over)/, /shipRunsCheck/, /skip this step/, /gh run/, /\bCI\b/, /after each merge/, /node -e/, /fixes #/, /send(s)? (it|the branch) back/, /once more/],
  });
  const text = read('skills/release-manager/SKILL.md');
  const part = (title) => { const at = text.indexOf(`\n## ${title}\n`); const next = text.indexOf('\n## ', at + 1); return text.slice(at, next === -1 ? undefined : next); };
  const comesBack = part('When work comes back');
  // Each piece lands on develop as it is handed over: fast-forward, merge, check, and only then push and label.
  const landing = ['git merge --ff-only origin/develop', 'git merge --no-ff origin/<branch>', 'check.mjs', 'Fix what breaks', 'git push origin develop',
    'labels.mjs" set <n> finished --repo <repo>', 'archive', 'cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --branch <branch> --apply', '--apply --remote',
    'ports.mjs" take --cwd "<develop checkout>"', 'roadmap', '"#<n> finished."'].map((w) => comesBack.indexOf(w));
  assert.ok(landing.every((at, i) => at !== -1 && (i === 0 || at > landing[i - 1])), `fast-forward, merge, check, fix, push develop, label, close, preview, roadmap, one line: ${landing}`);
  assert.match(comesBack, /needs nothing from him, do the work and write nothing/, 'an event that needs nothing from Jason gets no line');
  assert.match(comesBack, /`preview`/);
  assert.match(comesBack, /stops the preview only to restart it/);
  assert.match(comesBack, /no yes from Jason/);
  assert.match(comesBack, /develop checkout/);
  assert.match(comesBack, /a fix after a failed check earns the next run/);
  assert.match(comesBack, /a piece before any piece that builds on it/);
  assert.match(comesBack, /Only once it has passed/);
  assert.doesNotMatch(comesBack, /a release waits for the whole batch/);
  const back = part('Putting the release together');
  const order = ['Merge nothing more into `develop`', '/code-review', 'check.mjs', 'Ready to release?'].map((w) => back.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `freeze, review, check, ask: ${order}`);
  assert.match(back, /origin\/main\.\.develop/);
  assert.match(back, /staging/);
  assert.match(back, /`commands\.rollback`/);
  assert.match(part('Starting the release session'), /scripts\/develop\.mjs" --cwd \./, 'the release manager makes its develop checkout at the start');
  assert.match(comesBack, /resolve the clash when you merge/, 'shared files are the release manager\'s to resolve at merge');
  assert.match(text, /Never ask a session to file an issue instead of finishing/);
  const planningPart = part('Planning the work with Jason');
  assert.ok(planningPart.includes("As pieces finish I'll close their sessions and remove their worktrees. OK?"), 'one yes per release to close sessions');
  assert.ok(planningPart.includes('roadmap.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"'), 'the roadmap is read when the release is planned');
  assert.match(planningPart, /You start no new feature work yourself\./);
  const designStep = planningPart.split('\n').find((l) => l.startsWith('2. Its design'));
  for (const word of [/design canvas/, /project's look/, /copied, then changed/, /prototype first/, /builds the prototype, not you/, /canvas's link/]) {
    assert.match(designStep, word, `the design step lacks ${word}`);
  }
  assert.match(planningPart, /only to resolve merge conflicts, to fix what the whole check breaks on `develop` at a merge, and to write the version commit/);
  assert.match(planningPart, /one-line fix[^.]*own issue, branch and session/, 'feedback from the preview is a piece of its own');
  assert.ok(part('Starting the release session').includes('labels.mjs" ensure --repo <repo>'), 'the labels are made at the start of a release');
  assert.doesNotMatch(comesBack, /say yes, or say which piece holds/, 'the release manager no longer refuses');
  assert.match(part('Starting the release session'), /git merge --ff-only origin\/main/);
  assert.match(text, /never stash, reset or force/);
  assert.ok(comesBack.includes('labels.mjs" set <n> finished --repo <repo>'), 'a piece on develop is labelled finished');
  const ship = part('Shipping');
  assert.match(ship, /git merge --ff-only origin\/develop/, 'main fast-forwards to develop');
  assert.match(ship, /never force/);
  assert.match(ship, /git merge origin\/main/, 'a patch is merged back into develop');
  assert.match(ship, /git push origin develop/);
  assert.match(ship, /release-notes\.mjs" --cwd \. --json/);
  assert.match(ship, /gh release create <version> --repo <repo> --title <version> --notes-file/);
  assert.doesNotMatch(text, /gh release create[^\n]*(--notes "|--generate-notes)/);
  assert.match(ship, /never from memory/);
  assert.ok(ship.includes('gh api repos/<repo>/milestones --jq ".[] | [.number, .title] | @tsv"'), 'the milestone lookup survives PowerShell 5.1 quoting');
  assert.doesNotMatch(ship, /select\(\.title==/, 'no inner double quotes inside a double-quoted filter');
  const starting = part('Starting the release session');
  assert.match(starting.split('\n').find((l) => /^1\. /.test(l)), /first line of `git worktree list`/, 'finding the main checkout is the first act');
  assert.match(starting, /cd "<main checkout>"/);
  const planning = part('Planning the work with Jason');
  assert.ok(planning.indexOf('gh issue list') < planning.indexOf('gh issue create'), 'an existing issue is used before one is created');
  assert.ok(planning.indexOf('superpowers:brainstorming') !== -1 && planning.indexOf('superpowers:brainstorming') < planning.indexOf('start-work.mjs'),
    'each piece is designed before it is set up');
  assert.match(back, /check\.mjs[^\n]*always, before `main` is pushed[^\n]*even where the ship command or a workflow runs the checks again/,
    'the whole check runs on the candidate before the push, whatever the ship command runs');
  assert.doesNotMatch(back, /git push/, 'nothing is pushed before the check has run');
  assert.match(part('Shipping'), /git push origin main/, 'the release is pushed only in Shipping, after the check and the yes');
  const after = part('Afterwards');
  assert.match(after, /\/devkit:cleanup/);
  assert.match(after, /--keep/);
  assert.match(after, /--apply --remote/);
  assert.match(after, /one question and one yes, never a yes per step/);
  assert.match(after, /\/devkit:ask/, 'the closing question is asked the decision-card way');
  const closeOrder = ['cleanup.mjs', '/devkit:ask', '**A. Close and clean up**', '**B. Close and start the next release**', 'His one yes',
    'archive the release\'s work sessions', '`--apply`, then with `--apply --remote`', '/devkit:dashboard', '`keepEfforts`', 'On B', 'detach tool'].map((w) => after.indexOf(w));
  assert.ok(closeOrder.every((at, i) => at !== -1 && (i === 0 || at > closeOrder[i - 1])), `dry run, the question, A, B, one yes, archive, sweep, dashboard, Keep, then B's fresh session: ${closeOrder}`);
  assert.match(after, /dry run's few lines/, 'the dry run is shown in the question, so the one yes is an informed yes');
  assert.match(after, /issues closed at the ship/);
  assert.match(after, /the ones this session started and has not closed yet; every other open session's folder[^.]*goes in `--keep`/, 'only the release\'s own work sessions are archived and swept');
  assert.match(after, /cannot tell which sessions are open, the answers sweep nothing/);
  assert.match(after, /`use_worktree: false`[^.]*on Fable[^.]*`\/devkit:release-manager` as its first message/);
  assert.match(after, /stop shipping here/);
  assert.match(after, /archive this session last/, 'on B the old release manager session closes itself');
  assert.doesNotMatch(after, /separate yes/, 'after a release the merged branches on GitHub need no second yes');
  assert.doesNotMatch(after, /git worktree remove/, 'the sweep replaces the hand-written removal');
  assert.ok(ship.indexOf('next-version.mjs') !== -1 && ship.indexOf('next-version.mjs') < ship.indexOf('package.json'), 'the version is worked out before package.json is set');
  assert.match(ship, /gh api -X PATCH repos\/<repo>\/milestones\/<number> -f state=closed/);
  const headings = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(headings, RELEASE_MANAGER_SECTIONS, 'the sections, in order');
  assert.ok(text.split('\n').length < 70, 'release-manager is 70 lines or more');
});

test('the CLAUDE.md section stands alone for a session without the plugin', () => {
  const text = read('templates/claude-md-section.md');
  for (const word of ['<!-- devkit:start -->', '<!-- devkit:end -->', 'never push {{live}}', 'cut from `origin/{{base}}`', 'rebase on `origin/{{base}}`', 'against `{{base}}`', 'Reports:', 'pull request', '{{check}}', '{{project}}', '/devkit:']) {
    assert.ok(text.includes(word), `the section lacks ${word}`);
  }
  assert.ok(text.split('\n').length < 25, 'the section is 25 lines or more');
  assert.doesNotMatch(text, /run the project's checks/, 'the five rules: no whole check before pushing');
  assert.match(text, /only the tests for what you touched, once/);
  assert.match(text, /whoever ships/);
  assert.match(text, /approved a design and then a plan/, 'no code before an approved design and plan');
  assert.match(text, /test-first/);
  const pullRequest = text.split('\n').find((l) => l.includes('pull request') && l.includes('draft'));
  assert.match(pullRequest, /cloud session/, 'only a cloud session opens a draft pull request');
  assert.match(text, /A local session opens none/);
  const asking = text.split('\n').find((l) => l.includes('decision card'));
  assert.ok(asking, 'the section tells a cloud session how to ask Jason');
  for (const word of ['one question at a time', 'problem', 'alternatives', 'recommendation', 'evidence', 'side by side', 'ASCII', "the app's own look"]) {
    assert.ok(asking.includes(word), `the asking rule lacks ${word}`);
  }
});

test('ask makes every question to Jason one decision card, drawn when it is visual, never ASCII art', () => {
  checkSkill('ask', {
    triggers: ['ask Jason', 'decision', 'AskUserQuestion', 'next-step box', 'screen', 'layout', 'where something sits', 'never ASCII art'],
    scripts: ['scripts/look.mjs'],
    mustSay: [/One question at a time/, /side by side/, /show_widget/, /on his phone/,
      /\(Recommended\)/, /HTML file/, /plain go-ahead/, /one plain line with no options/, /describe/,
      /design canvas/, /Design System/, /look\.mjs" show/, /look\.mjs" set/, /copied, then changed/, /prototype/,
      /only when he asks for one/, /mockups\.md/, /in the design doc/],
    mustNotSay: [/node -e/, /fixes #/],
  });
  const text = read('skills/ask/SKILL.md');
  const card = text.slice(text.indexOf('## The card'), text.indexOf('## Its three sizes'));
  const order = ['**Question**', '**Problem**', '**Alternatives**', '**Recommendation**', '**Pick**'].map((w) => card.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `question, problem, alternatives, recommendation, pick: ${order}`);
  assert.match(card, /evidence/);
  const sizes = text.slice(text.indexOf('## Its three sizes'), text.indexOf('## Never'));
  for (const size of ['**Words**', '**Visual**', '**Big feature**']) assert.ok(sizes.includes(size), `ask lacks the ${size} size`);
  const visual = sizes.split('\n').find((l) => l.includes('**Visual**'));
  for (const word of [/stylesheet/, /real sample content/, /never the chat's/, /grey boxes/]) assert.match(visual, word, 'a screen is drawn from the app\'s real look');
  assert.match(sizes, /diagram/, 'what is not a screen is still drawn in the chat');
  assert.match(sizes, /prototype[^.]*project's own code/, 'something new is prototyped in the project\'s code');
  const recipe = read('skills/ask/mockups.md');
  for (const word of [/built stylesheet/, /upload/, /own origin/, /measure/, /Design System type/, /look\.mjs" set/, /live screen/]) {
    assert.match(recipe, word, `mockups.md lacks ${word}`);
  }
  assert.ok(recipe.split('\n').length < 40, 'mockups.md is 40 lines or more');
  assert.match(text.slice(text.indexOf('## Never')), /Never ASCII art[^.]*AskUserQuestion preview/);
  assert.match(text.slice(text.indexOf('## Never')), /no alternatives, except/, 'a describe-it question is the one without alternatives');
  assert.ok(text.split('\n').length < 40, 'ask is 40 lines or more');
});

test('STANDARD.md says each piece is designed, then planned, then built test-first, the toolkit winning every clash', () => {
  const text = read('STANDARD.md');
  const section = (title) => {
    const at = text.indexOf(`\n## ${title}\n`);
    assert.notEqual(at, -1, `STANDARD.md has no "${title}" section`);
    const next = text.indexOf('\n## ', at + 1);
    return text.slice(at, next === -1 ? undefined : next);
  };
  const building = section('Designing and building');
  for (const word of ['superpowers:brainstorming', 'docs/superpowers/specs/', 'superpowers:writing-plans', 'docs/superpowers/plans/',
    'superpowers:executing-plans', 'superpowers:test-driven-development', 'superpowers:finishing-a-development-branch', '/devkit:hand-over', 'handed over']) {
    assert.ok(building.includes(word), `Designing and building lacks ${word}`);
  }
  const lines = building.split('\n');
  const rules = lines.flatMap((l, i) => (l.startsWith('- ') ? [i] : []));
  assert.equal(rules.length, 5, 'Designing and building has five rules');
  // The plan's tasks are grouped into lanes, because the panel shows a bar for each.
  const plan = rules.map((i) => [lines[i], lines[i + 1]]).find(([rule]) => rule.includes('superpowers:writing-plans'));
  assert.match(plan[0], /its tasks grouped into lanes where they split/);
  assert.match(plan[1], /panel shows a bar for each/);
  for (const i of rules) assert.match(lines[i + 1], /^ {2}\*[^*]+\*$/, `the rule "${lines[i].slice(0, 40)}" has its italic why on the next line`);
  assert.match(section('Branches'), /or from the piece it builds on/);
  assert.match(section('Branches'), /cut from the project's base, `origin\/develop` in a managed project and `origin\/main` in a basics one/);
  const develop = section('Branches').split('\n').find((l) => l.startsWith('- ') && l.includes('comes together on `develop`'));
  assert.ok(develop, 'Branches has a develop rule');
  assert.match(develop, /known good/);
  assert.match(develop, /a release is `develop` going into `main`/);
  assert.match(building, /waits until that one is handed over and on `develop`/, 'a piece that builds on another waits until it is on develop');
  assert.match(section('Sessions'), /merges each piece into `develop` as it is handed over/);
  assert.match(section('Sessions'), /never pushes `main` or `develop`/);
  const patch = section('Patches').split('\n').find((l) => l.startsWith('- A patch is'));
  assert.match(patch, /cut from `origin\/main`/);
  assert.match(patch, /never from `develop`/);
  assert.match(patch, /merges `main` into `develop`/, 'a patch is merged back into develop');
  assert.match(section('Cloud sessions'), /draft pull request against the project's base/);
  assert.match(section('The release manager'), /`main`, `develop` and `production`/);
  assert.match(section('The release manager'), /scripts\/develop\.mjs/);
  const sessions = section('Sessions');
  assert.match(sessions, /only Jason's OK on its plan/);
  assert.match(sessions, /two pieces/);
  assert.match(section('Asking Jason'), /one plain line/);
  const review = section('Shipping').split('\n').find((l) => l.startsWith('3. `/code-review`'));
  assert.match(review, /design/, 'the review pass reads each piece\'s design');
  assert.ok(text.split('\n').length <= 230, 'STANDARD.md is over 230 lines');
});

test('refresh only re-reads the rules, answers Jason first, and changes nothing in the project', () => {
  checkSkill('refresh', {
    triggers: ['the toolkit has been updated', 'refresh yourself', 'use the latest rules', 'refresh to the latest toolkit'],
    scripts: [],
    mustSay: [/STANDARD\.md/, /CHANGELOG\.md/, /redo nothing/, /answer[^.]*first/, /rules it started with/,
      /\/devkit:release-manager/, /\/devkit:hand-over/, /never as a patch/],
    mustNotSay: [/node -e/, /fixes #/, /refresh\.mjs/, /toolkit-refresh/, /gh issue create/, /when a note says/],
  });
  assert.ok(read('skills/refresh/SKILL.md').split('\n').length < 30, 'refresh is 30 lines or more');
});

test('STANDARD.md says a session finishes on its rules, and a toolkit release asks nothing of a project', () => {
  const text = read('STANDARD.md');
  const section = (title) => {
    const at = text.indexOf(`\n## ${title}\n`);
    assert.notEqual(at, -1, `STANDARD.md has no "${title}" section`);
    const next = text.indexOf('\n## ', at + 1);
    return text.slice(at, next === -1 ? undefined : next).split('\n');
  };
  const sessions = section('Sessions');
  const at = sessions.findIndex((l) => l.startsWith('- ') && l.includes('/devkit:refresh'));
  assert.notEqual(at, -1, 'the Sessions section has the toolkit-update rule');
  assert.match(sessions[at], /rules it started with/);
  assert.doesNotMatch(sessions[at], /next message|patch/);
  assert.match(sessions[at + 1], /^ {2}\*[^*]+\*$/, 'the rule has its italic why on the next line');
  assert.doesNotMatch(text, /refresh patch|as their own patch|toolkit version/);
  const rule = section('The release manager').find((l) => l.includes('starts each release by checking'));
  assert.match(rule, /scripts\/refresh\.mjs/);
  assert.match(rule, /rides with the release/);
  const change = text.split('\n').find((l) => l.includes('A change to the toolkit itself'));
  assert.match(change, /a setting it adds has a default, and one it drops is ignored/);
  assert.ok(text.split('\n').length <= 230, 'STANDARD.md is over 230 lines');
});

test('STANDARD.md says how every session asks Jason', () => {
  const text = read('STANDARD.md');
  const at = text.indexOf('\n## Asking Jason\n');
  assert.notEqual(at, -1, 'STANDARD.md has no "Asking Jason" section');
  const asking = text.slice(at, text.indexOf('\n## ', at + 1));
  for (const word of ['/devkit:ask', 'decision card', 'one at a time', 'evidence', 'side by side', 'clickable', 'ASCII art',
    'design canvas', "project's own look", 'copied, then changed', 'prototype']) {
    assert.ok(asking.includes(word), `the Asking Jason section lacks ${word}`);
  }
});

test('adopt shows one table, waits for a yes, and brings a project up to standard without making it heavier', () => {
  checkSkill('adopt', {
    triggers: ['bring this project up to standard', 'integrate our best practices toolkit', 'adopt the toolkit', 'new project'],
    scripts: ['scripts/audit.mjs', 'scripts/labels.mjs', 'scripts/new-project.mjs', 'scripts/names.mjs', 'scripts/work.mjs', 'templates/claude-md-section.md'],
    mustSay: [/audit\.mjs/, /Remote Control/, /one at a time/, /production/, /claude-md-management/, /not interrupted/,
      /new-project\.mjs/, /--dry-run/, /shipping/, /never heavier/, /Checking/, /asks? Jason whether to keep/, /remoteControlAtStartup: true/],
    mustNotSay: [/git push origin main/, /node -e/, /fixes #/, /gh run/, /every pushed branch/, /remoteControlAtStartup: false/],
  });
  const adopt = read('skills/adopt/SKILL.md');
  const order = ['Wait for his yes', 'labels.mjs" ensure', 'worktree add', "rename's edits", '/devkit:hand-over'].map((w) => adopt.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `yes, labels, repo work with the rename's edits, hand-over last: ${order}`);
  assert.ok(adopt.indexOf('git push origin --delete release') > adopt.indexOf('/devkit:hand-over'), 'the old release branch is deleted after the hand-over, on its own yes');
  assert.match(adopt, /\/devkit:cleanup/);
  assert.match(adopt, /dry run/);
  const lastSection = adopt.slice(adopt.indexOf('\n## After it ships\n'));
  assert.match(lastSection, /\/devkit:dashboard/, 'adopt ends by refreshing the dashboard');
  assert.match(adopt, /`level` is always `basics`/, 'adoption always lands at basics');
  assert.doesNotMatch(adopt, /`level` is `basics` unless/);
  assert.match(lastSection, /say 'this is the release session' in a new session to turn on the release manager/);
  assert.ok(adopt.indexOf('.git/info/exclude') !== -1 && adopt.indexOf('.git/info/exclude') < adopt.indexOf('worktree add'), 'the worktrees folder is excluded before adopt makes its worktree');
  assert.doesNotMatch(adopt, /shipRunsCheck/, 'adopt sets nothing that skips the check before the push');
  assert.match(adopt, /the whole check still runs on the candidate before `main` is pushed/, 'a ship script that checks does not excuse the check before the push');
  assert.ok(read('skills/adopt/SKILL.md').split('\n').length < 60, 'adopt is 60 lines or more');
});

/** A skill's git commands: in backticks, or on an indented line of their own. */
function gitCommandsIn(text) {
  return [...text.matchAll(/`(git [^`]*)`|^\s+(git .*)$/gm)].map((m) => m[1] ?? m[2]);
}

test('improve-toolkit changes the toolkit in a worktree, tests it, and hands it over to the toolkit\'s release manager on Jason\'s yes', () => {
  checkSkill('improve-toolkit', {
    triggers: ['improve the toolkit', 'change the toolkit', 'fix the toolkit'],
    scripts: ['scripts/audit.mjs', 'scripts/next-version.mjs', 'scripts/names.mjs', 'scripts/work.mjs'],
    mustSay: [/worktree/, /CHANGELOG/, /reload-plugins/, /check out its tag/, /never in its main checkout/, /Jason's yes/,
      /asks nothing of them/, /\/devkit:hand-over/, /managed/,
      /superpowers:brainstorming/, /superpowers:writing-plans/, /test-first/, /only the tests for what you touched/, /`npm test` only if Jason asks/,
      /rules it started with/],
    mustNotSay: [/node -e/, /fixes #/, /gh run/, /first release/, /basics project/, /Run `npm test` in the worktree/, /projectsNeed/, /`toolkit`/, /refresh patch/],
  });
  const improve = read('skills/improve-toolkit/SKILL.md');
  const gitCommands = gitCommandsIn(improve);
  assert.ok(gitCommands.length >= 6, 'improve-toolkit gives its git commands');
  for (const command of gitCommands) {
    assert.ok(command.startsWith('git -C "C:/Software Development/nsb-dev-toolkit" '), `improve-toolkit runs git without -C: ${command}`);
  }

  const shipAt = improve.indexOf('\n## Shipping the toolkit');
  const backAt = improve.indexOf('\n## Putting the last good version back');
  assert.ok(shipAt !== -1 && backAt > shipAt, 'improve-toolkit has the release manager\'s section for shipping the toolkit, then the one for putting a version back');
  const work = improve.slice(0, shipAt);
  const ship = improve.slice(shipAt, backAt);
  const back = improve.slice(backAt);

  // The work session: on the board, tested, compared, shown, then handed over; never merged, tagged or pushed.
  assert.match(work, /scripts\/work\.mjs" claim <branch>[^\n]*--cwd "C:\/Software Development\/nsb-dev-toolkit"/, 'the work session claims its branch on the toolkit\'s board');
  const order = ['worktree add', 'work.mjs" claim', 'only the tests for what you touched', 'audit.mjs', 'Show Jason', '/devkit:hand-over'].map((w) => work.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `the work session's steps are in order: ${order}`);
  assert.match(work, /On Jason's yes[^\n]*\/devkit:hand-over/, 'it hands over on Jason\'s yes');
  assert.match(work, /hand-over`[^\n]*from the toolkit worktree/, 'it runs hand-over from the toolkit worktree');
  assert.match(work, /never merges into or pushes the toolkit's `main`, and never tags/);
  for (const command of gitCommandsIn(work)) {
    assert.doesNotMatch(command, /\b(merge|tag|push)\b/, `a work session on the toolkit runs ${command}`);
  }
  for (const step of [/next-version\.mjs/, /CHANGELOG/, /plugin\.json/, /reload-plugins/]) {
    assert.doesNotMatch(work, step, `the release manager's step ${step} is in the work session's part`);
  }

  // The release manager's ship steps for the toolkit, which has no commands.ship.
  assert.match(ship, /no `commands\.ship`/);
  assert.match(ship, /release candidate in a worktree/);
  assert.match(ship, /main checkout[^.]*only on Jason's yes/, 'the main checkout moves only on Jason\'s yes');
  const shipOrder = ['worktree add', '.claude-plugin/plugin.json', 'next-version.mjs', 'CHANGELOG.md', 'merge --ff-only',
    'tag vX.Y.Z', 'push --atomic origin main vX.Y.Z', 'Close the issues', 'reload-plugins'].map((w) => ship.indexOf(w));
  assert.ok(shipOrder.every((at, i) => at !== -1 && (i === 0 || at > shipOrder[i - 1])), `the toolkit's ship steps are in order: ${shipOrder}`);
  assert.match(ship, /feature[^.]*next minor[^.]*fix[^.]*next patch|fix[^.]*next patch[^.]*feature[^.]*next minor/);
  assert.ok(ship.indexOf('one closing question') > ship.indexOf('reload-plugins'), 'the toolkit\'s release closes on the closing question, after Jason hears it is live');
  assert.match(back, /release manager/, 'putting a version back is the release manager\'s');
  assert.match(back, /on Jason's yes, check out its tag|check out its tag[^.]*on Jason's yes|Jason's yes[^.]*check out its tag/);
  assert.ok(improve.split('\n').length < 60, 'improve-toolkit is 60 lines or more');
});

const FIRST_SKILLS = ['start-feature', 'hand-over', 'release-manager', 'adopt', 'improve-toolkit', 'cleanup', 'dashboard'];
const SKILLS = [...FIRST_SKILLS, 'ask', 'refresh'];

/** The options a script's command line accepts, read from its source. */
function acceptedFlags(script) {
  const source = read(join('scripts', script));
  const flags = new Set();
  for (const [, list] of source.matchAll(/const (?:VALUED|SWITCHES) = \[([^\]]*)\]/g)) {
    for (const [, name] of list.matchAll(/'([\w-]+)'/g)) flags.add(name);
  }
  for (const [, name] of source.matchAll(/name === '([\w-]+)'/g)) flags.add(name);
  for (const [, name] of source.matchAll(/'--([\w-]+)'/g)) flags.add(name);
  return flags;
}

test('every flag a skill gives release-notes, cleanup or dashboard is one the script accepts', () => {
  for (const skill of ['release-manager', 'adopt']) {
    const text = read(join('skills', skill, 'SKILL.md'));
    for (const script of ['release-notes.mjs', 'cleanup.mjs', 'dashboard.mjs']) {
      const accepted = acceptedFlags(script);
      assert.ok(accepted.size > 0, 'no flags read from ' + script);
      // Only the script's own command: from its path to the end of the code span or line.
      for (const [line] of text.matchAll(new RegExp('scripts/' + script.replace('.', '\\.') + '[^`\\n]*', 'g'))) {
        for (const [, flag] of line.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)) {
          assert.ok(accepted.has(flag), skill + ' gives ' + script + ' --' + flag + ', which it does not accept');
        }
      }
    }
  }
});

test('every skill names only scripts that exist, and only release-manager, and improve-toolkit in its section for the toolkit\'s release manager, push a main branch', () => {
  assert.deepEqual(readdirSync(join(PLUGIN, 'skills')).sort(), [...SKILLS].sort(), 'the skills, and no others');
  const mainPushes = (text) => gitCommandsIn(text).filter((c) => /\bpush\b/.test(c) && /(^|[\s:/])main(\s|$)/.test(c));
  for (const name of SKILLS) {
    const text = read(join('skills', name, 'SKILL.md'));
    for (const [, script] of text.matchAll(/scripts\/([\w./-]+?\.mjs)/g)) {
      assert.ok(existsSync(join(PLUGIN, 'scripts', script)), `${name} names scripts/${script}, which does not exist`);
    }
    const pushes = mainPushes(text);
    if (name === 'release-manager') continue;
    if (name === 'improve-toolkit') {
      const shipAt = text.indexOf('\n## Shipping the toolkit');
      const backAt = text.indexOf('\n## Putting the last good version back');
      assert.ok(shipAt !== -1 && backAt > shipAt, 'improve-toolkit has its section for the toolkit\'s release manager');
      const shipPushes = mainPushes(text.slice(shipAt, backAt));
      assert.ok(shipPushes.length > 0, 'the toolkit\'s release manager pushes the toolkit\'s main');
      assert.deepEqual(pushes, shipPushes, 'improve-toolkit pushes main only in the release manager\'s section');
      for (const c of pushes) assert.ok(c.startsWith('git -C "C:/Software Development/nsb-dev-toolkit" push'), `improve-toolkit pushes a main other than the toolkit's: ${c}`);
    } else {
      assert.deepEqual(pushes, [], `${name} pushes main`);
    }
  }
});

test("the toolkit's own settings file is managed, light, and valid", () => {
  const settings = JSON.parse(readFileSync(join(REPO, '.claude', 'dev-toolkit.json'), 'utf8'));
  assert.deepEqual(validateSettings(settings), []);
  assert.equal(settings.level, 'managed');
  assert.equal(settings.shipping, 'light');
  assert.equal(settings.repo, 'jasonrobertfox/nsb-dev-toolkit');
  assert.equal(settings.commands.check, 'npm test');
  assert.equal(settings.commands.ship, null);
  // Kept until 0.8.0 is live: 0.7.x's scripts, which the release manager runs on develop until then, require it. Nothing reads it.
  assert.match(settings.toolkit, /^\d+\.\d+\.\d+$/, 'the toolkit\'s own settings still name a toolkit, for the scripts live before 0.8.0');
});

test('the README says what the toolkit is, how it is installed, and names every script and skill', () => {
  const text = read('README.md', REPO);
  for (const word of ['light', 'full', 'once', 'board', 'release manager', 'npm test',
    'claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"', 'claude plugin install devkit@nsb', 'not yet run']) {
    assert.ok(text.includes(word), `the README lacks ${word}`);
  }
  const scripts = readdirSync(join(PLUGIN, 'scripts')).filter((f) => f.endsWith('.mjs'));
  const lib = readdirSync(join(PLUGIN, 'scripts', 'lib')).filter((f) => f.endsWith('.mjs'));
  for (const file of [...scripts, ...lib.map((f) => `lib/${f}`), ...SKILLS, 'session-start.mjs', 'guard.mjs', 'toolkit-update.mjs', 'STANDARD.md']) {
    assert.ok(text.includes(file), `the README's layout lacks ${file}`);
  }
});

test('the changelog has the 0.1.0 entry', () => {
  const text = read('CHANGELOG.md', REPO);
  assert.match(text, /^## 0\.1\.0/m);
  for (const name of FIRST_SKILLS) assert.ok(text.includes(name), `the 0.1.0 entry lacks ${name}`);
});

test('a release session starts by checking the shared packages, and brings the toolkit\'s section up on develop', () => {
  const text = read('skills/release-manager/SKILL.md');
  const starting = text.slice(text.indexOf('## Starting the release session'), text.indexOf('## Planning the work with Jason'));
  for (const word of ['scripts/audit.mjs', 'scripts/refresh.mjs', '--dry-run', '--drop', '<!-- devkit:end -->', 'rides with this release', '`shared-packages`', '`nsb-feedback`', 'on his yes', 'piece of this release']) {
    assert.ok(starting.includes(word), `the start of a release session lacks ${word}`);
  }
  const standard = read('STANDARD.md');
  const rule = standard.split('\n').find((line) => line.includes('starts each release by checking'));
  assert.ok(rule, 'STANDARD.md says the release manager checks the project is current');
  assert.doesNotMatch(starting, /toolkit-version|\/devkit:refresh|own patch/);
  for (const word of ['scripts/audit.mjs', 'shared NSB package', '`nsb-feedback`', "on Jason's yes"]) {
    assert.ok(rule.includes(word), `the rule lacks ${word}`);
  }
});

test('the other skills cut, rebase, refresh and sweep against develop', () => {
  const startFeature = read('skills/start-feature/SKILL.md');
  assert.match(startFeature, /`git rebase origin\/develop` where the project names `develop`/, 'an app-made branch rebases on the base');
  assert.match(startFeature, /off the project's base, `origin\/develop` where it has one/, 'start-work cuts from the base');

  const improve = read('skills/improve-toolkit/SKILL.md');
  const ship = improve.slice(improve.indexOf('\n## Shipping the toolkit'), improve.indexOf('\n## Putting the last good version back'));
  assert.match(ship, /develop\.mjs" --cwd "C:\/Software Development\/nsb-dev-toolkit"/, 'the toolkit ships from its develop checkout once it has one');
  assert.match(ship, /merge --ff-only origin\/develop/);
  assert.match(ship, /git -C "C:\/Software Development\/nsb-dev-toolkit" push --atomic origin main develop vX\.Y\.Z|push origin develop/);
  assert.match(improve.slice(0, improve.indexOf('\n## Shipping the toolkit')), /off the toolkit's base/, 'toolkit work is cut from its base');

  const rm = read('skills/release-manager/SKILL.md');
  const start = rm.slice(rm.indexOf('## Starting the release session'), rm.indexOf('## Planning the work with Jason'));
  assert.match(start, /--from main/, 'develop is made from the light candidate when the local main holds unshipped work');
  assert.match(start, /--from release\/vX\.Y\.0/, 'from a full project\'s release branch');
  const makeDevelop = start.split('\n').find((l) => l.includes('--from main'));
  const order = ['develop.mjs', 'check.mjs', 'git push origin develop', 'refresh.mjs'].map((w) => makeDevelop.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `make develop, check it, push it, then bring the section up on it: ${order}`);

  const adopt = read('skills/adopt/SKILL.md');
  assert.match(adopt, /`branches\.develop` null/, 'adopt leaves develop null: it brings a project in at basics');
  assert.match(adopt, /\{\{base\}\}/);
  assert.match(adopt, /\{\{live\}\}/);

  const cleanup = read('skills/cleanup/SKILL.md');
  assert.match(cleanup, /or on `origin\/develop`/, 'work on develop counts as finished');
  assert.match(cleanup, /never `develop` or its checkout/);
});

test('the section is brought up in the develop checkout, which refresh.mjs sends a lagging checkout to', () => {
  const said = 'run the refresh in the develop checkout';
  assert.ok(read('scripts/refresh.mjs').includes(said), 'refresh.mjs no longer says it');
  const step7 = read('skills/release-manager/SKILL.md').split('\n').find((l) => l.startsWith('7. '));
  assert.match(step7, /In the develop checkout, bring the toolkit's `CLAUDE\.md` section up/);
});

test('in a basics project the hand-over brings the section up on the branch before the whole check', () => {
  const handOver = read('skills/hand-over/SKILL.md');
  const basics = handOver.slice(handOver.indexOf('## In a basics project'));
  const order = ['scripts/refresh.mjs', '--drop', 'whole check'].map((w) => basics.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `the section, then the whole check: ${order}`);
});

test('STANDARD.md says a piece is finished on develop, closed as it is, and that dev servers never wait on Jason', () => {
  const text = read('STANDARD.md');
  const section = (title) => {
    const at = text.indexOf(`\n## ${title}\n`);
    assert.notEqual(at, -1, `STANDARD.md has no "${title}" section`);
    const next = text.indexOf('\n## ', at + 1);
    return text.slice(at, next === -1 ? undefined : next);
  };
  const labels = section('Issues, milestones and labels').split('\n').find((l) => l.includes('status label'));
  for (const word of ['`planned`', '`building`', '`to-look`', '`finished`']) assert.ok(labels.includes(word), `the labels rule lacks ${word}`);
  assert.doesNotMatch(labels, /`handed-over`|`in-release`/, 'handed-over and in-release are no labels');
  assert.doesNotMatch(text, /set <n> (handed-over|in-release)/);

  const sessions = section('Sessions');
  assert.match(sessions, /every task in its plan is done and the tests for what it touched pass[^.]*hands over by itself/);
  assert.doesNotMatch(sessions, /When Jason says the work is done/);
  assert.match(sessions, /start-work\.mjs` names the same when work is set up and goes on/);
  assert.doesNotMatch(text, /makes nothing on a clash/);

  const servers = section('Dev servers');
  assert.match(servers, /starts no dev server by itself and never asks to/);
  assert.ok(servers.includes('node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"'));
  assert.match(servers, /`PORT`/);
  assert.match(servers, /`\{port\}`/);
  assert.match(servers, /stops only a dev server it started/);
  assert.match(servers, /`devServer\.oneAtATime`/);
  assert.match(servers, /one preview/);
  assert.match(servers, /`preview`/);
  assert.match(servers, /piece of its own/, 'what Jason finds on the preview becomes a piece');

  const manager = section('The release manager');
  const landing = manager.split('\n').find((l) => l.startsWith('- On each hand-over'));
  const order = ['merges the piece into `develop`', 'whole check', 'pushes `develop`', '`finished`', 'archived', 'cleanup.mjs --branch', 'preview', 'roadmap', '"#n finished."']
    .map((w) => landing.indexOf(w));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), `merge, check, push, label, close, preview, roadmap, one line: ${order}`);
  assert.match(manager, /once, as it plans a release/, 'one yes per release lets it archive sessions');
  assert.match(manager, /work coordinator and planner/);
  assert.match(manager, /only to resolve merge conflicts, to fix what the whole check breaks on `develop`/);
  assert.match(manager, /version commit/);
  assert.match(manager, /writes nothing/, 'a status event that needs nothing gets no line');
  assert.match(manager, /roadmap\.mjs/);

  const cleanup = section('Cleanup');
  assert.match(cleanup, /`\.superpowers\/`/);
  assert.match(cleanup, /cleanup\.mjs --branch/);
});
