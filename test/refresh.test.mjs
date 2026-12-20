import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookStatus, install } from '../plugins/devkit/scripts/git-hook.mjs';
import { currentSettings, localChanges, main, refresh, toolkitVersion } from '../plugins/devkit/scripts/refresh.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { PAST_LINES, filledAgentsSection, filledSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { settingsFrom } from '../plugins/devkit/scripts/lib/settings.mjs';
import { commitOn, ghFake, project } from './helpers.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/devkit/scripts/refresh.mjs', import.meta.url));
const VERSION = toolkitVersion();
const TITLE = `Bring the toolkit's sections to v${VERSION}`;

/** gh as GitHub would answer: `branch` the default, issue #60, pull request #61, and every edit and merge taken. */
const gh = (branch = 'develop') => ghFake({
  'gh repo view': `${branch}\n`,
  'gh issue create': 'https://github.com/o/n/issues/60\n',
  'gh pr create': 'https://github.com/o/n/pull/61\n',
  gh: '',
});
const DEFAULT_READ = 'gh repo view o/n --json defaultBranchRef --jq .defaultBranchRef.name';
const DEFAULT_SET = 'gh repo edit o/n --default-branch develop';
/** The command line run here, with gh faked: its exit code and what it printed. */
function cli(args, exec = gh()) {
  const out = [];
  const status = main(args, { exec, out: (line) => out.push(line), err: (line) => out.push(line) });
  return { status, stdout: `${out.join('\n')}\n` };
}

/** A settings file in the hand layout of templates/dev-toolkit.json, with keys the toolkit dropped. */
const OLD_SETTINGS = `{
  "toolkit": "0.5.0",
  "project": "Portal",
  "repo": "o/n",
  "roles": "split",
  "level": "managed",
  "acronym": "P",
  "branches": { "main": "main", "develop": "develop", "production": null },
  "commands": {
    "check": "npm test",
    "ship": null
  }
}
`;
/** The same file in the current form. */
const NOW_SETTINGS = `{
  "project": "Portal",
  "repo": "o/n",
  "acronym": "P",
  "branches": { "main": "main", "develop": "develop", "production": null },
  "commands": {
    "check": "npm test",
    "ship": null
  }
}
`;
const fill = settingsFrom(NOW_SETTINGS);
const OWN = '- Our own rule: deploy only on Fridays.';
const lagging = (text) => text.split('\n').filter((l) => !l.startsWith('- Never set `remoteControlAtStartup`')).join('\n');
const CURRENT = { '.claude/dev-toolkit.json': NOW_SETTINGS, 'CLAUDE.md': `# Portal\n\n${filledSection(fill)}`, 'AGENTS.md': filledAgentsSection(fill) };

/** A project whose origin's develop holds `files` on top of the helper's, the git hook installed unless `hook` is false. */
function portal(files, { hook = true } = {}) {
  const p = project();
  commitOn(p.dir, 'develop', files, 'As develop stands.');
  p.git('push', '-q', 'origin', 'develop');
  p.git('fetch', '-q', 'origin');
  if (hook) install(p.dir);
  return p;
}

/** A file as it stands at `sha` in origin. */
const atOrigin = (p, sha, file) => run('git', ['show', `${sha}:${file}`], { cwd: p.bare });
/** The sha the merge was asked to match. */
const mergedSha = (calls) => /--match-head-commit (\w+)/.exec(calls.find((c) => c.startsWith('gh pr merge')))[1];

test('a project in the current form has nothing to change, and asks GitHub only which branch is its default', () => {
  const p = portal(CURRENT);
  const exec = gh();
  const done = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(done.steps, []);
  assert.deepEqual(exec.calls, [DEFAULT_READ]);
  const said = cli(['--dry-run', '--cwd', p.dir]);
  assert.equal(said.status, 0);
  assert.equal(said.stdout.trim(), "nothing to change: the project matches the toolkit's current form");
});

test('a dry run reports deploy gaps on origin/develop even with no refresh steps, leaving them to a project issue', () => {
  const p = portal({
    ...CURRENT,
    '.claude/dev-toolkit.json': NOW_SETTINGS.replace('"production": null', '"production": "production"'),
    '.github/workflows/deploy.yml': `on:
  push:
    branches: [main, develop]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: npm ci
      - run: npm test
      - run: npm run build
      - run: npm run deploy
`,
  });
  // The checkout has no workflow and its local check already builds.
  writeFileSync(join(p.dir, '.claude/dev-toolkit.json'), NOW_SETTINGS.replace('npm test', 'npm test && npm run build'));
  const before = p.git('diff');
  const status = p.git('status', '--porcelain');
  const exec = gh();
  const said = cli(['--dry-run', '--cwd', p.dir], exec);
  assert.equal(said.status, 0);
  assert.match(said.stdout, /separate project issue/i);
  assert.match(said.stdout, /deploy\.yml/);
  assert.match(said.stdout, /npm test/);
  assert.match(said.stdout, /commands\.check/);
  assert.match(said.stdout, /production/);
  assert.doesNotMatch(said.stdout, /Would:|project matches/);
  assert.deepEqual(exec.calls, [DEFAULT_READ]);
  assert.equal(p.git('diff'), before);
  assert.equal(p.git('status', '--porcelain'), status);
  assert.deepEqual(refresh(p.dir, { apply: true, exec }).steps, []);
  assert.deepEqual(exec.calls, [DEFAULT_READ, DEFAULT_READ], 'applying a refresh never takes on the deploy issue');
});

test('a section that stops refresh still shows the missing build from the package on origin/develop', () => {
  const p = portal({
    ...CURRENT,
    'CLAUDE.md': CURRENT['CLAUDE.md'].replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`),
    'package.json': JSON.stringify({ scripts: { build: 'vite build' } }),
  });
  const said = cli(['--dry-run', '--cwd', p.dir]);
  assert.equal(said.status, 1);
  assert.match(said.stdout, /commands\.check/);
  assert.match(said.stdout, /build/);
  assert.ok(said.stdout.includes(OWN));
});

test('lagging sections and dropped settings go as one pull request: an issue, a commit on chore/60-toolkit-sections, the pull request, merged at once', () => {
  const p = portal({ ...CURRENT, '.claude/dev-toolkit.json': OLD_SETTINGS, 'CLAUDE.md': `# Portal\n\nOwn notes.\n\n${lagging(filledSection(fill))}\nMore notes.\n` });
  const exec = gh();
  const done = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(done.problems, []);
  assert.equal(done.issue, 60);
  assert.deepEqual(done.pullRequest, { number: 61, url: 'https://github.com/o/n/pull/61' });
  assert.ok(exec.calls.some((c) => c.startsWith(`gh issue create --repo o/n --title ${TITLE}`)), exec.calls.join('\n'));
  assert.ok(exec.calls.includes(`gh pr create --repo o/n --base develop --head chore/60-toolkit-sections --title ${TITLE} --body Reports: #60`), exec.calls.join('\n'));
  const sha = mergedSha(exec.calls);
  assert.ok(exec.calls.includes(`gh pr merge 61 --repo o/n --merge --match-head-commit ${sha} --subject ${TITLE} --body Reports: #60`));
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue edit 60 --repo o/n --add-label finished')), exec.calls.join('\n'));

  assert.equal(atOrigin(p, sha, '.claude/dev-toolkit.json'), NOW_SETTINGS.trimEnd(), 'the dropped keys taken out, the layout kept');
  assert.equal(atOrigin(p, sha, 'CLAUDE.md'), `# Portal\n\nOwn notes.\n\n${filledSection(fill)}\nMore notes.`);
  assert.equal(run('git', ['log', '-1', '--format=%B', sha], { cwd: p.bare }), `The toolkit's sections and settings are brought to v${VERSION}.\n\nReports: #60`);
  assert.equal(run('git', ['rev-parse', `${sha}^`], { cwd: p.bare }), run('git', ['rev-parse', 'refs/heads/develop'], { cwd: p.bare }), 'cut from origin/develop');
  assert.equal(run('git', ['branch', '--list', 'chore/*'], { cwd: p.bare }), '', 'the branch is deleted on GitHub');
  assert.equal(p.git('branch', '--list', 'chore/*'), '', 'and here, with its worktree');
  assert.equal(p.git('worktree', 'list').split('\n').length, 1);
});

test('a project with no develop on origin gets one, made from origin/main through the guard, made the default, then the pull request into it', () => {
  const p = project({ develop: false });
  install(p.dir);
  const exec = gh('main');
  const dry = refresh(p.dir, { exec });
  assert.deepEqual(dry.steps.slice(0, 2), ['make develop from origin/main and push it', 'make develop the default branch on GitHub, so a new worktree is cut from it']);
  assert.ok(dry.steps.includes(".claude/dev-toolkit.json's branches.develop, set to develop".replace(/^/, 'change ')), dry.steps.join('\n'));
  assert.deepEqual(exec.calls, [DEFAULT_READ], 'a dry run only reads GitHub');
  assert.equal(run('git', ['branch', '--list', 'develop'], { cwd: p.bare }), '', 'and makes no develop');

  const done = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(done.problems, []);
  assert.equal(run('git', ['rev-parse', 'refs/heads/develop'], { cwd: p.bare }), run('git', ['rev-parse', 'refs/heads/main'], { cwd: p.bare }),
    'develop is origin/main, pushed past the git hook with DEVKIT_PUSH');
  assert.ok(exec.calls.indexOf(DEFAULT_SET) > -1 && exec.calls.indexOf(DEFAULT_SET) < exec.calls.findIndex((c) => c.startsWith('gh issue create')),
    'develop is the default before the pull request');
  assert.equal(p.git('symbolic-ref', 'refs/remotes/origin/HEAD'), 'refs/remotes/origin/develop', 'and this clone knows it');
  const sha = mergedSha(exec.calls);
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr create --repo o/n --base develop ')));
  const settings = JSON.parse(atOrigin(p, sha, '.claude/dev-toolkit.json'));
  assert.equal(settings.branches.develop, 'develop');
  assert.match(atOrigin(p, sha, 'CLAUDE.md'), /cut from `origin\/develop`/);
  assert.match(atOrigin(p, sha, 'AGENTS.md'), /<!-- devkit:start -->/);
});

test('a section holding a project\'s own line stops it with nothing changed, named; --drop lets the line go', () => {
  const own = filledSection(fill).replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`);
  const p = portal({ ...CURRENT, 'CLAUDE.md': `# Portal\n\n${own}` });
  const exec = gh();
  const at = `# Portal\n\n${own}`.split('\n').indexOf(OWN) + 1;
  const stopped = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(stopped.extra, [{ file: 'CLAUDE.md', line: at, text: OWN }]);
  assert.deepEqual(exec.calls, [DEFAULT_READ], 'nothing filed, nothing pushed');
  const said = cli(['--pr', '--cwd', p.dir]);
  assert.equal(said.status, 1);
  assert.equal(said.stdout, [
    'Nothing changed. It would:',
    "  1. change CLAUDE.md's section, from the toolkit's template",
    '     stops here: 1 line the project wrote',
    `       line ${at}: ${OWN}`,
    '     to keep it, move it to just below <!-- devkit:end -->; to let it go, run again with --drop',
    `  2. file the issue "${TITLE}", commit on chore/<n>-toolkit-sections, open its pull request into develop and merge it`,
    '',
  ].join('\n'));

  const dropped = refresh(p.dir, { apply: true, drop: true, exec });
  assert.ok(dropped.steps.includes("change CLAUDE.md's section, from the toolkit's template, letting go 1 line"), dropped.steps.join('\n'));
  assert.equal(atOrigin(p, mergedSha(exec.calls), 'CLAUDE.md'), `# Portal\n\n${filledSection(fill).trimEnd()}`);
});

test('with --json the command line prints what it did or would do as one object, for the rollout to read', () => {
  const own = filledSection(fill).replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`);
  const p = portal({ ...CURRENT, 'CLAUDE.md': `# Portal\n\n${own}` });
  const stopped = cli(['--pr', '--json', '--cwd', p.dir]);
  assert.equal(stopped.status, 1);
  const said = JSON.parse(stopped.stdout);
  assert.equal(said.version, VERSION);
  assert.equal(said.stopped, true);
  assert.equal(said.applied, false);
  assert.deepEqual(said.extra.map((e) => e.text), [OWN]);
  assert.equal(said.pullRequest, null);
  const done = JSON.parse(cli(['--pr', '--json', '--drop', '--cwd', p.dir]).stdout);
  assert.equal(done.stopped, false);
  assert.equal(done.applied, true);
  assert.deepEqual(done.pullRequest, { number: 61, url: 'https://github.com/o/n/pull/61' });
  assert.ok(done.steps.length > 0);
});

test('the dry run lists the whole plan even where it would stop, with the stop under its own step', () => {
  const own = filledAgentsSection(fill).replace('<!-- devkit:end -->', `${OWN}\n<!-- devkit:end -->`);
  const p = portal({ ...CURRENT, '.claude/dev-toolkit.json': OLD_SETTINGS, 'AGENTS.md': own }, { hook: false });
  const at = own.split('\n').indexOf(OWN) + 1;
  const said = cli(['--dry-run', '--cwd', p.dir], gh('main'));
  assert.equal(said.status, 1, 'it would stop');
  assert.equal(said.stdout, [
    'Would:',
    '  1. make develop the default branch on GitHub, so a new worktree is cut from it',
    '  2. change .claude/dev-toolkit.json: toolkit, roles, level taken out, as the toolkit no longer reads them',
    "  3. change AGENTS.md's section, from the toolkit's template",
    '     stops here: 1 line the project wrote',
    `       line ${at}: ${OWN}`,
    '     to keep it, move it to just below <!-- devkit:end -->; to let it go, run again with --drop',
    `  4. file the issue "${TITLE}", commit on chore/<n>-toolkit-sections, open its pull request into develop and merge it`,
    "  5. install the push guard's git hook in this clone",
    '',
  ].join('\n'));
});

/** A line an earlier CLAUDE.md template wrote, filled as it was then. */
const EARLIER = PAST_LINES.find((l) => l.startsWith('- Work on `feat/') && l.includes('{{base}}')).replace('{{base}}', 'main');

test('a section holding earlier toolkit text is brought up by itself, with no --drop, saying how many lines it replaces', () => {
  const old = filledSection(fill).replace('<!-- devkit:end -->', `${EARLIER}\n<!-- devkit:end -->`);
  const p = portal({ ...CURRENT, 'CLAUDE.md': `# Portal\n\n${old}` });
  const exec = gh();
  const done = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(done.extra, []);
  assert.ok(done.steps.includes("change CLAUDE.md's section, from the toolkit's template, replacing 1 line of earlier toolkit text"), done.steps.join('\n'));
  assert.equal(atOrigin(p, mergedSha(exec.calls), 'CLAUDE.md'), `# Portal\n\n${filledSection(fill).trimEnd()}`);
});

test("the rules check's lines inside a section refresh replaces are not listed, only counted", () => {
  const retired = PAST_LINES.find((l) => l.includes('release role')).replaceAll('{{live}}', '`main`');
  const claude = `# Portal\n\nThe Integrator ships on Fridays.\n\n${filledSection(fill).replace('<!-- devkit:end -->', `${retired}\n<!-- devkit:end -->`)}`;
  const p = portal({ ...CURRENT, 'CLAUDE.md': claude });
  p.git('merge', '-q', '--ff-only', 'origin/develop');
  const dry = refresh(p.dir, { exec: gh(), home: p.data });
  assert.deepEqual(dry.rules.map((f) => [f.file, f.line]), [['CLAUDE.md', 3]]);
  assert.equal(dry.rulesInSections, 1);
  const said = cli(['--dry-run', '--cwd', p.dir]);
  assert.match(said.stdout, /^The rules check names these lines:\n {2}CLAUDE\.md:3: names the Integrator[^\n]*\n {2}and 1 inside the toolkit's sections, which the new sections replace\n$/m);
});

test('an AGENTS.md with its own text and no section gets the section after it; a missing CLAUDE.md is made', () => {
  const p = portal({ '.claude/dev-toolkit.json': NOW_SETTINGS, 'AGENTS.md': '# Agents\r\n\r\nOur notes.\r\n' });
  const exec = gh();
  const done = refresh(p.dir, { apply: true, exec });
  assert.ok(done.steps.includes("change AGENTS.md's section, added after the file's own text"), done.steps.join('\n'));
  assert.ok(done.steps.includes("change CLAUDE.md, made with the toolkit's section"), done.steps.join('\n'));
  const sha = mergedSha(exec.calls);
  // Line endings as committed are git's to say (core.autocrlf), so they are read past here.
  const agents = atOrigin(p, sha, 'AGENTS.md').replace(/\r\n/g, '\n');
  assert.ok(agents.startsWith(`# Agents\n\nOur notes.\n\n${filledAgentsSection(fill).trimEnd()}`), agents);
});

test('a project with develop that is not the default on GitHub gets it made the default, said in a line, with nothing else to change', () => {
  const p = portal(CURRENT);
  const exec = gh('main');
  assert.deepEqual(refresh(p.dir, { exec }).steps, ['make develop the default branch on GitHub, so a new worktree is cut from it']);
  const done = refresh(p.dir, { apply: true, exec });
  assert.deepEqual(done.problems, []);
  assert.deepEqual(exec.calls, [DEFAULT_READ, DEFAULT_READ, DEFAULT_SET]);
  assert.equal(done.pullRequest, null);
  const said = cli(['--pr', '--cwd', p.dir], gh('main'));
  assert.equal(said.stdout, 'done: make develop the default branch on GitHub, so a new worktree is cut from it\n');
});

test('a default branch GitHub will not say stops it, plainly', () => {
  const p = portal(CURRENT);
  const exec = ghFake({ 'gh repo view': new Error('gh: Could not resolve to a Repository') });
  assert.throws(() => refresh(p.dir, { exec }), /could not read which branch is o\/n's default on GitHub: gh: Could not resolve/);
});

test('the rules check is part of what refresh says; with --drop-rules the tracked lines go in its pull request and the untracked stay', () => {
  const claude = `# Portal\n\nThe Integrator ships on Fridays.\n\n${filledSection(fill)}`;
  const p = portal({ ...CURRENT, 'CLAUDE.md': claude });
  // The main checkout as origin's develop has it, and a local file nobody commits.
  p.git('merge', '-q', '--ff-only', 'origin/develop');
  writeFileSync(join(p.dir, 'CLAUDE.local.md'), 'Ask the release manager.\n');
  const exec = gh();
  const dry = refresh(p.dir, { exec, home: p.data });
  assert.deepEqual(dry.rules.map((f) => [f.file, f.line, f.tracked]), [['CLAUDE.local.md', 1, false], ['CLAUDE.md', 3, true]]);
  assert.deepEqual(dry.steps, [], 'without --drop-rules nothing is to change');
  const said = cli(['--dry-run', '--cwd', p.dir], exec);
  assert.match(said.stdout, /^The rules check names these lines:\n {2}CLAUDE\.local\.md:1: names the release manager[^\n]*\(not tracked: change it by hand on Jason's yes\)\n {2}CLAUDE\.md:3: names the Integrator[^\n]*\n/m);

  const done = refresh(p.dir, { apply: true, dropRules: true, exec, home: p.data });
  assert.ok(done.steps.includes('take out 1 line the rules check names, in CLAUDE.md'), done.steps.join('\n'));
  const sha = mergedSha(exec.calls);
  assert.equal(atOrigin(p, sha, 'CLAUDE.md'), `# Portal\n\n${filledSection(fill).trimEnd()}`);
  assert.equal(readFileSync(join(p.dir, 'CLAUDE.local.md'), 'utf8'), 'Ask the release manager.\n', 'an untracked file is never changed');
});

test("the rules check reads the tracked files at origin's develop, as the refresh writes them, not the main checkout's copies on main (#87)", () => {
  const p = portal(CURRENT);
  // The main checkout stays on main, whose copy still names a retired thing; develop is already current.
  writeFileSync(join(p.dir, 'CLAUDE.md'), '# Portal\n\nThe Integrator ships on Fridays.\n');
  p.git('add', 'CLAUDE.md');
  p.git('commit', '-q', '-m', 'Old rules on main.\n\nReports: #1');
  writeFileSync(join(p.dir, 'CLAUDE.local.md'), 'Ask the release manager.\n');
  const dry = refresh(p.dir, { exec: gh(), home: p.data });
  assert.deepEqual(dry.rules.map((f) => [f.file, f.line, f.tracked]), [['CLAUDE.local.md', 1, false]], 'an untracked file is read where it is');
  assert.deepEqual(dry.steps, []);
  assert.deepEqual(localChanges(p.dir, { home: p.data }), ['1 line the rules check names']);
  rmSync(join(p.dir, 'CLAUDE.local.md'));
  const said = cli(['--dry-run', '--cwd', p.dir]);
  assert.equal(said.status, 0);
  assert.equal(said.stdout.trim(), "nothing to change: the project matches the toolkit's current form");
  assert.deepEqual(localChanges(p.dir, { home: p.data }), []);
});

test('the git hook is installed where it is missing, as a step of its own', () => {
  const p = portal(CURRENT, { hook: false });
  const done = refresh(p.dir, { apply: true, exec: gh() });
  assert.deepEqual(done.steps, ["install the push guard's git hook in this clone"]);
  assert.equal(hookStatus(p.dir).state, 'installed');
});

const ADOPT = { project: 'Portal', repo: 'o/n', acronym: 'P', check: 'npm run check' };
/** A project not on the toolkit: origin has main only, with no settings file. */
function bare() {
  const p = project({ develop: false });
  p.git('rm', '-q', '.claude/dev-toolkit.json');
  p.git('commit', '-q', '-m', 'Not on the toolkit yet.');
  p.git('push', '-q', 'origin', 'main');
  p.git('fetch', '-q', 'origin');
  return p;
}

test('a dry run of adoption checks the proposed command against the build on origin/main', () => {
  const p = bare();
  writeFileSync(join(p.dir, 'package.json'), JSON.stringify({ scripts: { build: 'vite build' } }));
  p.git('add', 'package.json');
  p.git('commit', '-q', '-m', 'Add a build.');
  p.git('push', '-q', 'origin', 'main');
  const args = ['--dry-run', '--cwd', p.dir, '--project', 'Portal', '--repo', 'o/n', '--acronym', 'P', '--check'];
  const missing = cli([...args, 'npm test'], gh('main'));
  assert.equal(missing.status, 0);
  assert.match(missing.stdout, /commands\.check/);
  assert.match(missing.stdout, /^Would:/m);
  const complete = cli([...args, 'npm test && npm run build'], gh('main'));
  assert.equal(complete.status, 0);
  assert.doesNotMatch(complete.stdout, /separate project issue/i);
});

test('a project not on the toolkit is brought on by the same pull request: settings from the template with the values given, develop made and the default, both sections', () => {
  const p = bare();
  const exec = gh('main');
  const dry = refresh(p.dir, { exec, adopt: ADOPT });
  assert.deepEqual(dry.steps.slice(0, 3), [
    'make develop from origin/main and push it',
    'make develop the default branch on GitHub, so a new worktree is cut from it',
    "change .claude/dev-toolkit.json, written from the toolkit's template",
  ]);
  const done = refresh(p.dir, { apply: true, exec, adopt: ADOPT });
  assert.deepEqual(done.problems, []);
  assert.ok(exec.calls.includes(DEFAULT_SET));
  assert.ok(exec.calls.some((c) => c.startsWith('gh issue create --repo o/n --title Bring Portal onto the toolkit')), exec.calls.join('\n'));
  assert.ok(exec.calls.some((c) => c.startsWith('gh pr create --repo o/n --base develop --head chore/60-toolkit-sections')), exec.calls.join('\n'));
  const sha = mergedSha(exec.calls);
  const settings = JSON.parse(atOrigin(p, sha, '.claude/dev-toolkit.json'));
  assert.deepEqual([settings.project, settings.repo, settings.acronym, settings.commands.check], ['Portal', 'o/n', 'P', 'npm run check']);
  assert.deepEqual(settings.branches, { main: 'main', develop: 'develop', production: null });
  assert.equal(settings.devServer, null, "the template's example dev server is not the project's");
  assert.deepEqual(currentSettings(atOrigin(p, sha, '.claude/dev-toolkit.json')).changes, []);
  assert.match(atOrigin(p, sha, 'CLAUDE.md'), /cut from `origin\/develop`/);
  assert.match(atOrigin(p, sha, 'AGENTS.md'), /<!-- devkit:start -->/);
  assert.equal(run('git', ['log', '-1', '--format=%s', sha], { cwd: p.bare }), `Portal is brought onto the toolkit's v${VERSION}.`);
});

test('the values to bring a project on are refused for one already on the toolkit, and each is needed', () => {
  assert.throws(() => refresh(portal(CURRENT).dir, { exec: gh(), adopt: ADOPT }), /already on the toolkit/);
  for (const key of Object.keys(ADOPT)) {
    const said = (() => {
      try {
        main(['--dry-run', '--cwd', bare().dir, ...Object.entries(ADOPT).filter(([k]) => k !== key).flatMap(([k, v]) => [`--${k}`, v])], { exec: gh('main') });
      } catch (err) {
        return err.message;
      }
      return '';
    })();
    assert.match(said, /--project, --repo, --acronym and --check go together/, key);
  }
  const cli = main(['--dry-run', '--cwd', bare().dir, ...Object.entries(ADOPT).flatMap(([k, v]) => [`--${k}`, v])], { exec: gh('main'), out: () => {} });
  assert.equal(cli, 0);
});

test('a project with no settings is refused and pointed at adopt', () => {
  const p = project();
  p.git('rm', '-q', '.claude/dev-toolkit.json');
  p.git('commit', '-q', '-m', 'Off.');
  p.git('update-ref', '-d', 'refs/remotes/origin/develop');
  assert.throws(() => refresh(p.dir, { exec: gh() }), /\/devkit:adopt/);
});

test('currentSettings takes the dropped keys out and names develop, keeping the layout where it can', () => {
  assert.deepEqual(currentSettings(NOW_SETTINGS), { next: NOW_SETTINGS, changes: [] });
  const nullDevelop = NOW_SETTINGS.replace('"develop": "develop"', '"develop": null');
  assert.equal(currentSettings(nullDevelop).next, NOW_SETTINGS);
  const noDevelop = NOW_SETTINGS.replace(', "develop": "develop"', '');
  assert.equal(currentSettings(noDevelop).next, NOW_SETTINGS);
  const counters = OLD_SETTINGS.replace('"acronym": "P",', '"acronym": "P",\n  "counters": { "migration": "db" },');
  const whole = currentSettings(counters);
  assert.deepEqual(JSON.parse(whole.next), JSON.parse(NOW_SETTINGS), 'an object value falls to the whole rewrite');
  assert.match(whole.changes[0], /toolkit, counters, roles, level taken out/);
});

test('the command line asks for --pr or --dry-run, and knows no other option', () => {
  const p = portal(CURRENT);
  for (const [args, message] of [[[], /--pr .* or --dry-run/], [['--pr', '--dry-run'], /--pr .* or --dry-run/],
    [['--move'], /"--move" is not an option/], [['--pr', '--as', 'x'], /"--as" is not an option/], [['--pr', '--data', 'x'], /"--data" is not an option/]]) {
    const result = spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir], { encoding: 'utf8' });
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
  }
});

test('the dry run from a folder whose path holds a space lists what it would do and changes nothing', () => {
  const p = portal({ ...CURRENT, '.claude/dev-toolkit.json': OLD_SETTINGS });
  assert.match(p.dir, / /);
  writeFileSync(join(p.dir, 'untracked.txt'), 'x');
  const result = cli(['--dry-run', '--cwd', p.dir]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Would:\n {2}1\. change \.claude\/dev-toolkit\.json: toolkit, roles, level taken out/);
  assert.match(result.stdout, /file the issue "Bring the toolkit's sections to v/);
  assert.equal(run('git', ['branch', '--list', 'chore/*'], { cwd: p.bare }), '');
});
