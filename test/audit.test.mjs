import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, main } from '../plugins/devkit/scripts/audit.mjs';
import { deployFindings } from '../plugins/devkit/scripts/lib/deploy.mjs';
import { filledAgentsSection } from '../plugins/devkit/scripts/lib/section.mjs';
import { STATUS_LABELS } from '../plugins/devkit/scripts/labels.mjs';
import { developAhead, fakeExec, tempRepo } from './helpers.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'audit.mjs');
const SECTION = readFileSync(join(dirname(SCRIPT), '..', 'templates', 'claude-md-section.md'), 'utf8');
/** The toolkit's CLAUDE.md section as it stands today, filled for `project`, `check` and the branch work is cut from. */
const section = (project = 'Portal', check = 'npm test', base = 'develop') => SECTION
  .replaceAll('{{project}}', () => project)
  .replaceAll('{{check}}', () => check)
  .replaceAll('{{base}}', () => base)
  .replaceAll('{{live}}', () => (base === 'main' ? '`main` or `production`' : '`main`, `develop` or `production`'));

const IDS = [
  'github-remote', 'settings', 'production-branch', 'deploy-workflow', 'check-build', 'version-tag', 'status-labels', 'milestone',
  'branch-names', 'develop-branch', 'claude-md', 'rules-files', 'feedback', 'shared-packages', 'keep-efforts', 'plugins', 'remote-control',
];

// User settings live in their own temp folder, away from the repo under audit.
const userDir = mkdtempSync(join(tmpdir(), 'devkit audit user '));
process.on('exit', () => rmSync(userDir, { recursive: true, force: true }));
let userFiles = 0;
/** A user settings file holding `obj` (or raw text), or a path where no file is. */
function userSettings(obj) {
  const path = join(userDir, `settings-${userFiles++}.json`);
  if (obj !== undefined) writeFileSync(path, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return path;
}
const NO_USER_SETTINGS = join(userDir, 'not-there.json');

const settings = {
  project: 'Portal', repo: 'o/n', keepEfforts: ['Portal'],
  branches: { main: 'main', develop: 'develop', production: null },
  commands: { check: 'npm test' },
};

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** Run the audit and check it left the repo as it found it. */
function auditReadOnly(repo, opts = {}) {
  const before = repo.git('status', '--porcelain');
  const branchesBefore = repo.git('branch', '--list');
  const tagsBefore = repo.git('tag', '--list');
  const findings = audit(repo.dir, {
    exec: fakeExec({}), userSettingsPath: NO_USER_SETTINGS, ...opts,
  });
  assert.equal(repo.git('status', '--porcelain'), before, 'the audit changed the working tree');
  assert.equal(repo.git('branch', '--list'), branchesBefore, 'the audit changed the branches');
  assert.equal(repo.git('tag', '--list'), tagsBefore, 'the audit changed the tags');
  return findings;
}
const byId = (findings, id) => findings.find((f) => f.id === id);

/** A project that meets every check, and a gh that answers for it. */
function goodProject() {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n.git');
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  write(repo.dir, 'package.json', { name: 'n', version: '0.3.0' });
  write(repo.dir, 'app/package.json', { dependencies: { react: '^19.0.0', 'nsb-feedback': '^1.0.0' } });
  write(repo.dir, 'CLAUDE.md', `# N\n\n${section()}`);
  write(repo.dir, 'AGENTS.md', filledAgentsSection(settings));
  repo.git('add', '.');
  repo.git('commit', '-m', 'The project');
  repo.git('tag', 'v0.3.0');
  repo.git('branch', 'feat/12-main-menu');
  repo.git('branch', 'release/v0.4.0');
  repo.git('branch', 'develop');
  repo.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  const exec = fakeExec({
    'gh label list': JSON.stringify([...STATUS_LABELS, 'bug'].map((name) => ({ name }))),
    'gh api repos/o/n/milestones': JSON.stringify([{ title: 'v0.4.0' }]),
  });
  return { repo, exec };
}

test('a project with no build or deploy passes every check, in order', () => {
  const { repo, exec } = goodProject();
  const findings = auditReadOnly(repo, { exec, userSettingsPath: userSettings({ remoteControlAtStartup: true }) });
  assert.deepEqual(findings.map((f) => f.id), IDS);
  for (const f of findings) {
    assert.equal(f.ok, true, `${f.id}: ${f.found}`);
    assert.equal(f.change, '', `${f.id} is ok and should ask for no change`);
    assert.equal(typeof f.found, 'string');
  }
});

test('a bare repo fails every check it can and still returns all findings', () => {
  const repo = tempRepo();
  const exec = fakeExec({});
  const findings = auditReadOnly(repo, { exec });
  assert.equal(findings.length, IDS.length);
  assert.deepEqual(findings.map((f) => f.id), IDS);
  for (const id of ['github-remote', 'settings', 'version-tag', 'status-labels', 'milestone', 'claude-md', 'keep-efforts']) {
    assert.equal(byId(findings, id).ok, false, id);
    assert.notEqual(byId(findings, id).change, '', `${id} should say what would change`);
  }
  for (const id of ['milestone', 'keep-efforts']) {
    assert.equal(byId(findings, id).found, 'no settings file', id);
  }
  assert.match(byId(findings, 'version-tag').change, /v0\.1\.0/);
  assert.equal(exec.calls.length, 0, 'with no GitHub remote there is nothing to ask gh');
});

test('a settings file with problems says so in the checks that need it', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, builders: 0 });
  const findings = auditReadOnly(repo);
  assert.equal(byId(findings, 'settings').ok, false);
  assert.match(byId(findings, 'settings').found, /builders/);
  for (const id of ['milestone', 'keep-efforts']) {
    assert.equal(byId(findings, id).found, 'settings file has problems', id);
  }
});

test('settings flag live checks that take the latest GitHub run without filtering by commit', () => {
  const repo = tempRepo();
  const liveFinding = (live) => {
    write(repo.dir, '.claude/dev-toolkit.json', { ...settings, commands: { ...settings.commands, live } });
    return byId(auditReadOnly(repo), 'settings');
  };
  for (const live of [
    'gh run list --workflow deploy.yml --branch production --event push --limit 1',
    'gh run list --limit=1 --json headSha,conclusion',
    'gh run list -L1 && gh run list --commit abc',
  ]) {
    const finding = liveFinding(live);
    assert.equal(finding.ok, false, live);
    assert.match(finding.found, /commands\.live.*commit/);
    assert.match(finding.change, /live\.mjs"? workflow/);
  }
  for (const live of [
    'gh run list --limit 1 --commit %DEVKIT_SHIP_SHA%',
    'gh run list -c "$DEVKIT_SHIP_SHA" -L 1',
    'node tools/live.mjs workflow deploy.yml',
    'npm run live',
    null,
  ]) assert.equal(liveFinding(live).ok, true, live);
});

test('a branch named release is found', () => {
  const repo = tempRepo();
  repo.git('branch', 'release');
  const f = byId(auditReadOnly(repo), 'production-branch');
  assert.equal(f.ok, false);
  assert.match(f.found, /release/);
  assert.match(f.change, /main/);
});

test('a remote branch named release is found too', () => {
  const repo = tempRepo();
  repo.git('update-ref', 'refs/remotes/origin/release', 'HEAD');
  assert.equal(byId(auditReadOnly(repo), 'production-branch').ok, false);
});

test('a separate production branch is a project decision to review when moving deployment to main', () => {
  const repo = tempRepo();
  repo.git('update-ref', 'refs/remotes/origin/production', 'HEAD');
  const branch = byId(auditReadOnly(repo), 'production-branch');
  assert.equal(branch.ok, false);
  assert.match(branch.found, /production/);
  assert.match(branch.change, /main/);
});

const deploy = (on = 'on:\n  push:\n    branches: [main]', extra = '') => `name: Deploy
${on}
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
      - run: npm ci
      - run: npm run build
${extra}
      - run: npm run db:migrate
      - run: npm run deploy
`;

test('a deploy that repeats checks is named with each gap, including a missing local build', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  write(repo.dir, '.github/workflows/live.yaml', deploy('on:\n  push:\n    branches: [main, production]', `      - name: Validate
        run: |
          npm run typecheck && npm run lint
          npm test -- --shard 1/4
      - run: npm run docs
      - uses: org/coverage@v1`));
  const findings = auditReadOnly(repo);
  const workflow = byId(findings, 'deploy-workflow');
  assert.equal(workflow?.ok, false);
  for (const word of ['live.yaml', 'production', 'typecheck', 'lint', 'test', 'coverage']) {
    assert.ok(workflow.found.includes(word), workflow.found);
  }
  assert.doesNotMatch(workflow.found, /docs/);
  assert.match(workflow.change, /main/);
  const check = byId(findings, 'check-build');
  assert.equal(check.ok, false);
  assert.match(check.change, /commands\.check/);
  assert.match(check.change, /build/);
});

test('only pushes to main trigger a deploy, including when several workflows coexist', () => {
  const repo = tempRepo();
  for (const [file, on] of Object.entries({
    'deploy-any.yml': 'on: push',
    'deploy-pr.yml': 'on:\n  push:\n    branches: [main]\n  pull_request:',
    'deploy-tag.yml': 'on: {push: {branches: [main], tags: [v*]}}',
    'deploy-ok.yml': '"on":\n  push:\n    branches:\n      - "main" # no tests',
  })) write(repo.dir, `.github/workflows/${file}`, deploy(on));
  const workflow = byId(auditReadOnly(repo), 'deploy-workflow');
  assert.equal(workflow?.ok, false);
  for (const name of ['deploy-any', 'deploy-pr', 'deploy-tag']) assert.ok(workflow.found.includes(name), workflow.found);
  assert.doesNotMatch(workflow.found, /deploy-ok/);
});

test('a declared build must run through commands.check, even without a host workflow', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, commands: { check: 'npm run check' } });
  write(repo.dir, 'package.json', { scripts: { check: 'npm test && npm run check', build: 'vite build' } });
  assert.equal(byId(auditReadOnly(repo), 'check-build')?.ok, false);
});

test('the check can reach the build through package scripts, leaving build checks inside it', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, commands: { check: 'npm run check' } });
  write(repo.dir, 'package.json', { scripts: {
    check: 'npm run lint && npm test && npm run bundle', bundle: 'npm run build', build: 'vite build && node privacy-check.js',
  } });
  write(repo.dir, '.github/workflows/deploy.yml', deploy('on: { push: { branches: [main] } }', '      # - run: npm test'));
  write(repo.dir, '.github/workflows/other.yml', 'on: pull_request\njobs:\n  tests:\n    steps:\n      - run: npm test');
  const findings = auditReadOnly(repo);
  for (const id of ['deploy-workflow', 'check-build']) assert.equal(byId(findings, id)?.ok, true, byId(findings, id)?.found);
});

test('the deploy and settings examples pass the same audit as a project', () => {
  const repo = tempRepo();
  const template = (name) => readFileSync(join(dirname(SCRIPT), '..', 'templates', name), 'utf8');
  write(repo.dir, '.claude/dev-toolkit.json', template('dev-toolkit.json'));
  write(repo.dir, '.github/workflows/deploy.yml', template('deploy.yml'));
  const findings = auditReadOnly(repo);
  for (const id of ['production-branch', 'deploy-workflow', 'check-build']) {
    const f = byId(findings, id);
    assert.equal(f?.ok, true, f?.found);
  }
  assert.match(byId(findings, 'deploy-workflow').found, /deploy\.yml/);
});

test('a bare bundler command misses checks inside the production build used by the deploy', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, commands: { check: 'npm test && vite build' } });
  write(repo.dir, 'package.json', { scripts: { build: 'vite build && node privacy-check.js' } });
  write(repo.dir, '.github/workflows/deploy.yml', deploy());
  const f = byId(auditReadOnly(repo), 'check-build');
  assert.equal(f.ok, false, f.found);
  assert.match(f.change, /npm run build/);
});

test('deploy steps cannot hide checks in inline mappings, shards or package scripts', () => {
  const repo = tempRepo();
  write(repo.dir, 'package.json', { scripts: { deploy: 'npm run verify && host deploy', verify: 'npm test' } });
  write(repo.dir, '.github/workflows/deploy.yml', deploy(undefined, `      - { run: npm run lint }
      - run: npm run ci
      - run: npx vitest --shard=1/3
      - run: TOKEN=private node scripts/analyse.js --token=private`));
  const f = byId(auditReadOnly(repo), 'deploy-workflow');
  assert.equal(f.ok, false);
  for (const name of ['lint', 'npm run ci', 'vitest', 'npm test']) assert.ok(f.found.includes(name), f.found);
  assert.doesNotMatch(f.found, /private|analyse/);
});

test('checks run by other tools are named too, by command and subcommand only', () => {
  const repo = tempRepo();
  write(repo.dir, '.github/workflows/deploy.yml', deploy(undefined, `      - run: go test ./...
      - run: cargo test --release
      - run: make lint
      - run: uv run pytest -q
      - run: npx prettier --check .
      - run: npm audit --omit=dev
      - run: bun ci
      - run: node -e "require('./x').test({ key: 'sk_live_secret' })"`));
  const f = byId(auditReadOnly(repo), 'deploy-workflow');
  for (const name of ['go test', 'cargo test', 'make lint', 'uv pytest', 'npx prettier --check', 'npm audit']) {
    assert.ok(f.found.includes(name), f.found);
  }
  assert.doesNotMatch(f.found, /sk_live|require|bun ci|clean install/);
});

test('shell words in multi-line run blocks are not deploy work; only the checks are named', () => {
  const repo = tempRepo();
  write(repo.dir, 'package.json', { scripts: { test: 'vitest run', build: 'vite build', migrate: 'node db/migrate.ts' } });
  write(repo.dir, '.github/workflows/deploy.yml', `name: Deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
      - run: npm ci
      - name: Has this commit passed?
        id: look
        run: |
          already=false
          if [ "$REF_NAME" = "main" ] && [ "$EVENT_NAME" = "push" ]; then
            # the checks; tests run on main
            passed=$(gh run list --commit "$SHA" --json headSha --jq "[.[] | select(.headSha == \\"$SHA\\")] | length" || echo 0)
            case "$passed" in ''|*[!0-9]*) passed=0 ;; esac
            if [ "$passed" -gt 0 ]; then
              echo "::notice title=Checks not repeated::passed the checks; deploying it"
            else
              echo "::notice::the tests run here | then the deploy"
            fi
          fi
          echo "already=$already" >> "$GITHUB_OUTPUT"
      - run: npm test -- --shard=1/4
      - run: npm run build
      - run: npm run migrate
      - name: Ship it
        env:
          TOKEN: \${{ secrets.TOKEN }}
        run: |
          npx --yes netlify-cli@27.17.0 deploy \\
            --no-build --dir=dist \\
            --message="$REF_NAME @ $SHA" > "$RUNNER_TEMP/netlify.json"
          for i in $(seq 1 12); do
            running=$(curl -fsS --max-time 15 "$SITE/api/health" | jq -r '.build.sha // empty' || true)
            [ "$running" = "$SHA" ] && break
            sleep 10
          done
          test -s dist/index.html || exit 1
`);
  const f = byId(auditReadOnly(repo), 'deploy-workflow');
  assert.equal(f.ok, false);
  assert.equal(f.found, '.github/workflows/deploy.yml (review npm test)');
});

test('a deploy missing its fresh install or host build is flagged, even if it runs no tests', () => {
  const repo = tempRepo();
  write(repo.dir, '.github/workflows/deploy.yml', deploy().replace('npm ci', 'npm install').replace('npm run build', 'npm run deploy'));
  const f = byId(auditReadOnly(repo), 'deploy-workflow');
  assert.equal(f.ok, false);
  assert.match(f.found, /clean install/);
  assert.match(f.found, /build/);
});

test('workflow defaults and build-time checks are not extra deploy steps', () => {
  const repo = tempRepo();
  write(repo.dir, '.github/workflows/deploy.yml', deploy()
    .replace('jobs:', 'defaults:\n  run:\n    shell: bash\njobs:')
    .replace('npm run build', 'npm --prefix web run build')
    .replace('npm run deploy', 'npx tool deploy'));
  const f = byId(auditReadOnly(repo), 'deploy-workflow');
  assert.equal(f.ok, true, f.found);
});

test('a build only on failure or a missing npm script cannot cover a deploy', () => {
  const repo = tempRepo();
  write(repo.dir, '.github/workflows/deploy.yml', deploy());
  for (const [check, scripts] of [['npm test || npm run build', { build: 'vite build' }], ['npm test && npm run build', { test: 'jest' }]]) {
    write(repo.dir, 'package.json', { scripts });
    const findings = deployFindings(repo.dir, { ref: null, settings: { ...settings, commands: { check } }, refs: [] });
    assert.equal(byId(findings, 'check-build').ok, false, check);
  }
});

test('an unreadable workflow at the fetched ref needs review without hiding other findings', () => {
  const ref = 'refs/remotes/origin/develop';
  const exec = fakeExec({
    'git ls-tree': '.github/workflows/deploy.yml',
    'git show': new Error('cannot read blob'),
  });
  const findings = deployFindings('.', { ref, settings, exec, refs: ['refs/heads/release'] });
  assert.equal(byId(findings, 'production-branch').ok, false);
  const f = byId(findings, 'deploy-workflow');
  assert.equal(f.ok, false);
  assert.match(f.found, /deploy\.yml.*read/);
});

test('a project with no package.json passes version-tag on a tag alone', () => {
  const repo = tempRepo();
  repo.git('tag', 'v0.3.0');
  const f = byId(auditReadOnly(repo), 'version-tag');
  assert.equal(f.ok, true, f.found);
  assert.match(f.found, /v0\.3\.0/);
});

test('package.json 0.52.0 with no tag says to tag the live commit', () => {
  const repo = tempRepo();
  write(repo.dir, 'package.json', { version: '0.52.0' });
  const f = byId(auditReadOnly(repo), 'version-tag');
  assert.equal(f.ok, false);
  assert.match(f.change, /tag the live commit v0\.52\.0/);
});

test('a tag that differs from package.json is found', () => {
  const repo = tempRepo();
  write(repo.dir, 'package.json', { version: '0.52.0' });
  repo.git('tag', 'v0.51.0');
  const f = byId(auditReadOnly(repo), 'version-tag');
  assert.equal(f.ok, false);
  assert.match(f.found, /v0\.51\.0/);
  assert.match(f.found, /0\.52\.0/);
});

test('a project without develop, named or on origin, is told refresh.mjs --pr makes it', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, branches: { main: 'main', production: 'production' } });
  const none = byId(auditReadOnly(repo), 'develop-branch');
  assert.equal(none.ok, false);
  assert.match(none.found, /settings name no develop/);
  assert.match(none.change, /refresh\.mjs --pr/);
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  repo.git('branch', 'develop');
  const local = byId(auditReadOnly(repo), 'develop-branch');
  assert.equal(local.ok, false);
  assert.match(local.found, /origin has no develop/);
  assert.match(local.change, /refresh\.mjs --pr/);
});

test('a project with develop on origin passes develop-branch', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  repo.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  assert.equal(byId(auditReadOnly(repo), 'develop-branch').ok, true);
});

test('settings that still hold keys the toolkit dropped are named, and refresh.mjs --pr takes them out', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, roles: 'split', level: 'managed' });
  const f = byId(auditReadOnly(repo), 'settings');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'the settings hold keys the toolkit dropped: roles, level');
  assert.match(f.change, /refresh\.mjs --pr/);
});

test('develop is not an odd branch', () => {
  const repo = tempRepo();
  repo.git('branch', 'develop');
  assert.equal(byId(auditReadOnly(repo), 'branch-names').ok, true);
});

test('branches that do not fit are listed, not renamed', () => {
  const repo = tempRepo();
  for (const name of ['claude/app-rename-branding-8df68c', 'wip', 'feat/12-main-menu', 'fix/3-typo', 'chore/7-deps', 'production', 'release/v0.2.0']) {
    repo.git('branch', name);
  }
  const f = byId(auditReadOnly(repo), 'branch-names');
  assert.equal(f.ok, false);
  assert.match(f.found, /claude\/app-rename-branding-8df68c/);
  assert.match(f.found, /\bwip\b/);
  for (const fits of ['feat/12', 'fix/3', 'chore/7', 'production', 'release/v0.2.0', 'main']) {
    assert.equal(f.found.includes(fits), false, `${fits} fits and should not be listed`);
  }
  assert.match(repo.git('branch', '--list'), /claude\/app-rename-branding-8df68c/);
});

test('more than ten branches that do not fit are cut at ten', () => {
  const repo = tempRepo();
  for (let i = 1; i <= 13; i++) repo.git('branch', `odd-${String(i).padStart(2, '0')}`);
  const f = byId(auditReadOnly(repo), 'branch-names');
  assert.match(f.found, /odd-10/);
  assert.doesNotMatch(f.found, /odd-11/);
  assert.match(f.found, /and 3 more/);
});

test('a feat branch without an issue number does not fit', () => {
  const repo = tempRepo();
  repo.git('branch', 'feat/main-menu');
  assert.equal(byId(auditReadOnly(repo), 'branch-names').ok, false);
});

test('gh failing marks status-labels and milestone "could not reach GitHub" and the rest still run', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'git@github.com:o/n.git');
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  const exec = fakeExec({ 'gh': new Error('HTTP 401') });
  const f = auditReadOnly(repo, { exec, userSettingsPath: NO_USER_SETTINGS });
  assert.equal(byId(f, 'status-labels').found, 'could not reach GitHub');
  assert.equal(byId(f, 'milestone').found, 'could not reach GitHub');
  assert.equal(byId(f, 'status-labels').ok, false);
  assert.equal(f.length, IDS.length);
  assert.equal(byId(f, 'github-remote').ok, true);
  assert.equal(byId(f, 'settings').ok, true);
});

test('missing status labels are named', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n');
  const exec = fakeExec({ 'gh label list --repo o/n': JSON.stringify([{ name: 'planned' }, { name: 'building' }]) });
  const f = byId(auditReadOnly(repo, { exec }), 'status-labels');
  assert.equal(f.ok, false);
  assert.match(f.found, /missing: to-look, finished/);
});

test('old status labels left in a repo are named, with the fix', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n');
  const names = [...STATUS_LABELS, 'handed-over', 'bug'];
  const exec = fakeExec({ 'gh label list --repo o/n': JSON.stringify(names.map((name) => ({ name }))) });
  const f = byId(auditReadOnly(repo, { exec }), 'status-labels');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'old: handed-over');
  assert.match(f.change, /labels\.mjs ensure/);
});

test('missing and old status labels are named together', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n');
  const names = ['planned', 'building', 'to-look', 'in-release'];
  const exec = fakeExec({ 'gh label list --repo o/n': JSON.stringify(names.map((name) => ({ name }))) });
  const f = byId(auditReadOnly(repo, { exec }), 'status-labels');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'missing: finished; old: in-release');
});

test('a project with no open version milestone is told which to open', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://github.com/o/n.git');
  repo.git('tag', 'v0.3.0');
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  const exec = fakeExec({ 'gh label list': '[]', 'gh api repos/o/n/milestones': JSON.stringify([{ title: 'Someday' }]) });
  const findings = auditReadOnly(repo, { exec });
  assert.equal(findings.length, IDS.length);
  const f = byId(findings, 'milestone');
  assert.equal(f.ok, false);
  assert.match(f.change, /v0\.4\.0/);
});

test('a remote that is not GitHub fails github-remote and asks gh nothing', () => {
  const repo = tempRepo();
  repo.git('remote', 'add', 'origin', 'https://gitlab.com/o/n.git');
  const exec = fakeExec({});
  const findings = auditReadOnly(repo, { exec });
  assert.equal(byId(findings, 'github-remote').ok, false);
  assert.match(byId(findings, 'github-remote').found, /gitlab\.com/);
  assert.equal(exec.calls.length, 0);
});

test('a React app without nsb-feedback is found, at the root or one folder down', () => {
  const repo = tempRepo();
  write(repo.dir, 'web/package.json', { devDependencies: { react: '^19.0.0' } });
  write(repo.dir, 'node_modules/package.json', { dependencies: { react: '1' } });
  write(repo.dir, '.hidden/package.json', { dependencies: { react: '1' } });
  const f = byId(auditReadOnly(repo), 'feedback');
  assert.equal(f.ok, false);
  assert.match(f.found, /web\/package\.json/);
  assert.doesNotMatch(f.found, /node_modules|hidden/);
});

test('an enabled git-workflow-toolkit is found', () => {
  const repo = tempRepo();
  const userSettingsPath = userSettings({
    enabledPlugins: { 'git-workflow-toolkit@market': true, 'superpowers@market': true, 'feature-dev@market': false },
  });
  const f = byId(auditReadOnly(repo, { userSettingsPath }), 'plugins');
  assert.equal(f.ok, false);
  assert.match(f.found, /git-workflow-toolkit@market/);
  assert.doesNotMatch(f.found, /superpowers|feature-dev/);
  assert.match(f.change, /git-workflow-toolkit@market/);
});

/**
 * A desktop app data folder whose plugin list holds `entries`, shaped like the app's own
 * `rpm/<a>/<b>/manifest.json`; an entry with `pluginJson` also gets its `.claude-plugin/plugin.json`.
 */
function desktopData(entries) {
  const dir = mkdtempSync(join(userDir, 'desktop '));
  const lists = join(dir, 'claude_x', 'rpm', 'aa', 'bb');
  const plugins = entries.map(({ pluginJson, ...entry }) => {
    if (pluginJson) write(lists, `${entry.id}/.claude-plugin/plugin.json`, pluginJson);
    return entry;
  });
  write(lists, 'manifest.json', { lastUpdated: 1, plugins });
  return dir;
}

test('a plugin the desktop app turns on is found, named by its plugin.json', () => {
  const desktopDataDir = desktopData([
    { id: 'plugin_1', name: 'a1b2', displayName: 'Feature Dev', marketplaceName: 'claude-plugins-official', pluginJson: { name: 'feature-dev' } },
    { id: 'plugin_2', name: 'c3d4', displayName: 'superpowers', marketplaceName: 'claude-plugins-official', pluginJson: { name: 'superpowers' } },
  ]);
  const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'on: feature-dev (desktop app)');
  assert.match(f.change, /turn off feature-dev in the desktop app's plugin settings/);
});

test('with no plugin.json, the display name names it, in any case and with spaces', () => {
  for (const displayName of ['feature-dev', 'Feature Dev', 'FEATURE-DEV']) {
    const desktopDataDir = desktopData([{ id: 'plugin_9', name: 'e5f6', displayName, marketplaceName: 'm' }]);
    const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
    assert.equal(f.ok, false, displayName);
    assert.equal(f.found, 'on: feature-dev (desktop app)', displayName);
  }
});

test('desktop plugins that cannot be read say so, never "none of them on", and fail nothing', () => {
  const empty = mkdtempSync(join(userDir, 'desktop empty '));
  const broken = desktopData([]);
  writeFileSync(join(broken, 'claude_x', 'rpm', 'aa', 'bb', 'manifest.json'), 'not json');
  for (const desktopDataDir of [null, join(empty, 'not-there'), empty, broken]) {
    const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
    assert.equal(f.ok, true, String(desktopDataDir));
    assert.match(f.found, /^none on in your user settings; could not tell for the desktop app: ./, String(desktopDataDir));
  }
});

test('nothing it replaces on anywhere is none of them on', () => {
  const desktopDataDir = desktopData([{ id: 'plugin_2', name: 'c3d4', displayName: 'superpowers', marketplaceName: 'm' }]);
  const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
  assert.deepEqual([f.ok, f.found], [true, 'none of them on']);
});

test('a plugin on in user settings and an unread desktop list are both said', () => {
  const userSettingsPath = userSettings({ enabledPlugins: { 'feature-dev@m': true } });
  const f = byId(auditReadOnly(tempRepo(), { userSettingsPath, desktopDataDir: null }), 'plugins');
  assert.equal(f.ok, false);
  assert.match(f.found, /^on: feature-dev@m; could not tell for the desktop app: /);
  assert.match(f.change, /feature-dev@m in your user settings/);
});

test('a project that turns Remote Control off is found', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/settings.json', { remoteControlAtStartup: false });
  const f = byId(auditReadOnly(repo), 'remote-control');
  assert.equal(f.ok, false);
  assert.match(f.found, /\.claude\/settings\.json/);
  assert.match(f.change, /remove/i);
  assert.match(f.change, /remoteControlAtStartup/);
  assert.match(f.change, /\.claude\/settings\.json/);
});

test('user settings that turn Remote Control off are found', () => {
  const repo = tempRepo();
  for (const user of [{ disableRemoteControl: true }, { remoteControlAtStartup: false }]) {
    const f = byId(auditReadOnly(repo, { userSettingsPath: userSettings(user) }), 'remote-control');
    assert.equal(f.ok, false, JSON.stringify(user));
    assert.match(f.change, new RegExp(Object.keys(user)[0]));
  }
});

test('Remote Control passes when nothing turns it off, and says whether terminal sessions connect too', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/settings.local.json', { remoteControlAtStartup: true });
  const left = byId(auditReadOnly(repo), 'remote-control');
  assert.equal(left.ok, true);
  assert.match(left.found, /left to the desktop app's switch/);

  const on = byId(auditReadOnly(repo, { userSettingsPath: userSettings({ remoteControlAtStartup: true }) }), 'remote-control');
  assert.equal(on.ok, true);
  assert.match(on.found, /on for terminal sessions too/);

  const broken = byId(auditReadOnly(repo, { userSettingsPath: userSettings('{ not json') }), 'remote-control');
  assert.equal(broken.ok, true, 'a user settings file that does not parse sets nothing');
});

test('no check is of the toolkit\'s version', () => {
  for (const s of [settings]) {
    const { repo, exec } = goodProject();
    write(repo.dir, '.claude/dev-toolkit.json', s);
    const findings = auditReadOnly(repo, { exec, userSettingsPath: userSettings({ remoteControlAtStartup: true }) });
    assert.equal(findings.some((f) => f.id === 'toolkit-version'), false);
    for (const f of findings) assert.equal(f.ok, true, `${f.id}: ${f.found}`);
  }
});

test('a rules file naming a retired thing, or restating a section rule, is found, with how refresh takes it out', () => {
  const { repo, exec } = goodProject();
  developAhead(repo, { 'CLAUDE.md': `# N\n\nThe Integrator ships.\n\n${section()}` });
  const found = byId(auditReadOnly(repo, { exec }), 'rules-files');
  assert.equal(found.ok, false);
  assert.equal(found.found, '1 line: CLAUDE.md:3 names the Integrator, which the toolkit retired');
  assert.match(found.change, /refresh\.mjs --dry-run[^\n]*--drop-rules/);
});

test('sections older than the templates pass, saying refresh.mjs --pr brings them up', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  write(repo.dir, 'CLAUDE.md', '# N\n\n<!-- devkit:start -->\n## How Portal is worked on\n\n- An older rule.\n<!-- devkit:end -->\n\nThe project\'s own notes.\n');
  write(repo.dir, 'AGENTS.md', filledAgentsSection(settings));
  const f = byId(auditReadOnly(repo), 'claude-md');
  assert.deepEqual([f.ok, f.change], [true, '']);
  assert.equal(f.found, "the toolkit's sections are there, in CLAUDE.md and AGENTS.md; they differ from the toolkit's templates, and refresh.mjs --pr brings them up");
});

test('the current section, filled for the project, passes, whatever its line endings and what surrounds it', () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  write(repo.dir, 'CLAUDE.md', `# N\r\n\r\nNotes of its own.\r\n\r\n${section().replace(/\n/g, '\r\n')}\r\nMore notes.\r\n`);
  write(repo.dir, 'AGENTS.md', filledAgentsSection(settings));
  const f = byId(auditReadOnly(repo), 'claude-md');
  assert.deepEqual([f.ok, f.found], [true, "the toolkit's sections are there and current, in CLAUDE.md and AGENTS.md"]);
});

test('with no settings to fill it, the section is only seen to be there', () => {
  const repo = tempRepo();
  write(repo.dir, 'CLAUDE.md', `# N\n\n${section()}`);
  const f = byId(auditReadOnly(repo), 'claude-md');
  assert.equal(f.ok, true);
  assert.equal(f.found, "the toolkit's section is there; with no settings to fill it, it could not be compared");
});

test('a check that throws is reported for its id and the others still run', () => {
  const repo = tempRepo();
  mkdirSync(join(repo.dir, 'CLAUDE.md'));
  write(repo.dir, 'package.json', '{ not json');
  const findings = auditReadOnly(repo);
  assert.equal(findings.length, IDS.length);
  for (const id of ['claude-md', 'version-tag']) {
    assert.equal(byId(findings, id).ok, false);
    assert.match(byId(findings, id).found, /^could not check: /, id);
  }
  assert.equal(byId(findings, 'production-branch').ok, true);
});

test('a folder that is not a git repo still gets every finding', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit not a repo '));
  try {
    const findings = audit(dir, { exec: fakeExec({}), userSettingsPath: NO_USER_SETTINGS });
    assert.deepEqual(findings.map((f) => f.id), IDS);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The command line

function runMain(argv, opts) {
  let text = '';
  main(argv, { out: (s) => { text += `${s}\n`; }, userSettingsPath: NO_USER_SETTINGS, desktopDataDir: null, ...opts });
  return text;
}

test('--json prints the findings array only', () => {
  const { repo, exec } = goodProject();
  const findings = JSON.parse(runMain(['--cwd', repo.dir, '--json'], { exec }));
  assert.deepEqual(findings.map((f) => f.id), IDS);
  assert.deepEqual(Object.keys(findings[0]).sort(), ['change', 'found', 'id', 'ok']);
});

test('the table has three columns, a mark on each row, and fits 100 columns', () => {
  const repo = tempRepo();
  repo.git('branch', 'claude/app-rename-branding-8df68c');
  const text = runMain(['--cwd', repo.dir], { exec: fakeExec({}) });
  assert.match(text, /The standard/);
  assert.match(text, /This project/);
  assert.match(text, /The change/);
  for (const line of text.split('\n')) assert.ok(line.length <= 100, `too wide: "${line}"`);
  const marks = text.split('\n').filter((line) => /^[✓✗] /.test(line));
  assert.equal(marks.length, IDS.length);
  assert.ok(marks.some((line) => line.startsWith('✓')));
  assert.ok(marks.some((line) => line.startsWith('✗')));
  assert.match(text, /claude\/app-rename-/);
});

test('the command line runs from a path with a space and prints JSON', () => {
  const repo = tempRepo();
  const result = spawnSync(process.execPath, [SCRIPT, '--cwd', repo.dir, '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).map((f) => f.id), IDS);
});

/** A project using nsb-feedback at `version` (by its lock, or by `spec` with no lock), in `folder`. */
function sharedProject({ version, spec = 'https://github.com/o/f/archive/abc.tar.gz', folder = '', lock = true }) {
  const repo = tempRepo();
  const at = (file) => (folder === '' ? file : `${folder}/${file}`);
  write(repo.dir, at('package.json'), { dependencies: { 'nsb-feedback': spec } });
  if (lock) write(repo.dir, at('package-lock.json'), { lockfileVersion: 3, packages: { 'node_modules/nsb-feedback': { version } } });
  return repo;
}
const SHARED = [{ package: 'nsb-feedback', repo: 'o/f' }];
const tags = (...names) => fakeExec({ 'gh api repos/o/f/tags': names.join('\n') });

test('shared packages: behind its latest release is found, with the latest named', () => {
  const exec = tags('v0.1.0', 'v0.2.0', 'not-a-version');
  const f = byId(auditReadOnly(sharedProject({ version: '0.1.0' }), { exec, shared: SHARED }), 'shared-packages');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'nsb-feedback 0.1.0, latest v0.2.0');
  assert.match(f.change, /latest release, as a piece of the next release/);
  assert.deepEqual(exec.calls, ['gh api repos/o/f/tags --paginate --jq .[].name']);
});

test('shared packages: on the latest, or ahead of it, passes; one folder down is named', () => {
  const latest = byId(auditReadOnly(sharedProject({ version: '0.2.0', folder: 'web' }), { exec: tags('v0.2.0'), shared: SHARED }), 'shared-packages');
  assert.equal(latest.ok, true);
  assert.equal(latest.found, 'nsb-feedback in web 0.2.0');
  const ahead = byId(auditReadOnly(sharedProject({ version: '0.3.0' }), { exec: tags('v0.2.0'), shared: SHARED }), 'shared-packages');
  assert.equal(ahead.ok, true);
});

test('shared packages: with no lock, a tagged archive says the version, and anything else is not known', () => {
  const tagged = sharedProject({ lock: false, spec: 'https://github.com/o/f/archive/refs/tags/v0.1.0.tar.gz' });
  assert.equal(byId(auditReadOnly(tagged, { exec: tags('v0.2.0'), shared: SHARED }), 'shared-packages').found, 'nsb-feedback 0.1.0, latest v0.2.0');
  const unknown = byId(auditReadOnly(sharedProject({ lock: false }), { exec: tags('v0.2.0'), shared: SHARED }), 'shared-packages');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.found, 'nsb-feedback at a version not known, latest v0.2.0');
});

test('shared packages: none used, none released, or GitHub out of reach', () => {
  const none = byId(auditReadOnly(tempRepo(), { exec: fakeExec({}), shared: SHARED }), 'shared-packages');
  assert.equal(none.ok, true);
  assert.equal(none.found, 'uses none');
  const unreleased = byId(auditReadOnly(sharedProject({ version: '0.1.0' }), { exec: tags(), shared: SHARED }), 'shared-packages');
  assert.equal(unreleased.ok, true);
  assert.equal(unreleased.found, 'nsb-feedback 0.1.0, no release yet');
  const exec = fakeExec({ 'gh api repos/o/f/tags': new Error('gh: not signed in') });
  const off = byId(auditReadOnly(sharedProject({ version: '0.1.0' }), { exec, shared: SHARED }), 'shared-packages');
  assert.equal(off.ok, false);
  assert.equal(off.found, 'could not reach GitHub');
});

test('a project refreshed onto develop, its main still on the older settings, is audited as origin/develop has it', () => {
  const { repo, exec } = goodProject();
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, branches: { main: 'main', production: 'production' } });
  write(repo.dir, 'CLAUDE.md', `# N\n\n${section('Portal', 'npm test', 'main')}`);
  repo.git('commit', '-q', '-am', 'As main stands: the older toolkit, no develop');
  repo.git('update-ref', '-d', 'refs/remotes/origin/develop');
  const lagging = auditReadOnly(repo, { exec });
  assert.equal(byId(lagging, 'develop-branch').ok, false, 'develop-branch before develop holds the refresh');

  developAhead(repo, { '.claude/dev-toolkit.json': settings, 'CLAUDE.md': `# N\n\n${section()}`, 'AGENTS.md': filledAgentsSection(settings) });
  const findings = auditReadOnly(repo, { exec });
  for (const id of ['settings', 'develop-branch', 'claude-md']) {
    assert.equal(byId(findings, id).ok, true, `${id}: ${byId(findings, id).found}`);
  }
  assert.equal(byId(findings, 'settings').found, "the settings file reads cleanly; origin/develop's copy is the one in use until main has it");
});

test("a project refreshed on develop, its main checkout on main with the old sections, rules and settings, is audited as develop has them, as refresh reads it (#95)", () => {
  const { repo, exec } = goodProject();
  // main names develop already, so its settings are the ones in use; only the refresh's files wait on develop.
  write(repo.dir, '.claude/dev-toolkit.json', { ...settings, level: 'managed' });
  write(repo.dir, 'CLAUDE.md', '# N\n\nThe Integrator ships.\n\n<!-- devkit:start -->\n## How Portal is worked on\n\n- An older rule.\n<!-- devkit:end -->\n');
  write(repo.dir, 'AGENTS.md', '# Agents\n');
  repo.git('commit', '-q', '-am', 'As main stands: the older toolkit');
  repo.git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  const before = auditReadOnly(repo, { exec });
  assert.deepEqual(['settings', 'claude-md', 'rules-files'].map((id) => byId(before, id).found), [
    'the settings hold keys the toolkit dropped: level',
    "AGENTS.md without the toolkit's section",
    '1 line: CLAUDE.md:3 names the Integrator, which the toolkit retired',
  ]);

  developAhead(repo, { '.claude/dev-toolkit.json': settings, 'CLAUDE.md': `# N\n\n${section()}`, 'AGENTS.md': filledAgentsSection(settings) });
  const after = auditReadOnly(repo, { exec });
  assert.deepEqual(['settings', 'claude-md', 'rules-files'].map((id) => [byId(after, id).ok, byId(after, id).found]), [
    [true, 'the settings file reads cleanly'],
    [true, "the toolkit's sections are there and current, in CLAUDE.md and AGENTS.md"],
    [true, 'none'],
  ]);
});

// AGENTS.md carries the section for any other agent

test("every project needs the AGENTS.md section beside CLAUDE.md's, and refresh.mjs --pr writes it", () => {
  const repo = tempRepo();
  write(repo.dir, '.claude/dev-toolkit.json', settings);
  write(repo.dir, 'CLAUDE.md', `# N\n\n${section()}`);
  const none = byId(auditReadOnly(repo), 'claude-md');
  assert.equal(none.ok, false);
  assert.equal(none.found, "no AGENTS.md: other agents read the toolkit's rules there");
  assert.match(none.change, /refresh\.mjs --pr/);
  write(repo.dir, 'AGENTS.md', '# Agents\n');
  const bare = byId(auditReadOnly(repo), 'claude-md');
  assert.deepEqual([bare.ok, bare.found], [false, "AGENTS.md without the toolkit's section"]);
  write(repo.dir, 'AGENTS.md', `# Agents\n\n${filledAgentsSection(settings)}`);
  const both = byId(auditReadOnly(repo), 'claude-md');
  assert.equal(both.ok, true, both.found);
  assert.match(both.found, /AGENTS\.md/);
});
