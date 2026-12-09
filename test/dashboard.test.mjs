import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dashboard, defaultRoot, main, projectsUnder, renderHtml, renderText,
} from '../plugins/devkit/scripts/dashboard.mjs';
import { run } from '../plugins/devkit/scripts/lib/run.mjs';
import { fakeExec } from './helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, '..', 'plugins', 'devkit', 'scripts', 'dashboard.mjs');
const CONFIG = join(HERE, '..', 'plugins', 'devkit', 'config.json');

const made = [];
process.on('exit', () => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
/** A new empty folder whose name holds a space. */
function tempDir(prefix = 'devkit dashboard ') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function write(dir, file, content) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** A git repo at root/name with settings for `repo`, and one version tag. */
function project(root, name, { project: title, repo, tag }) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  const git = (...args) => run('git', args, { cwd: dir });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Devkit Test');
  git('config', 'user.email', 'devkit-test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  write(dir, '.claude/dev-toolkit.json', { toolkit: '0.1.0', project: title, repo, level: 'managed', commands: { check: 'npm test' } });
  git('add', '.');
  git('commit', '-m', 'Settings');
  if (tag) git('tag', tag);
  return dir;
}

const issue = (repo, number, labels, title = `Issue ${number}`) => ({
  number, title, labels: labels.map((name) => ({ name })), url: `https://github.com/${repo}/issues/${number}`,
});

/** git runs for real; gh answers from the table. */
function execWith(table) {
  const gh = fakeExec(table);
  return (cmd, args, opts) => (cmd === 'git' ? run(cmd, args, opts) : gh(cmd, args, opts));
}

/** A projects folder: two projects, one with broken settings, and folders that are not projects. */
function projectsFolder() {
  const root = tempDir();
  project(root, 'Timber Frame Analyzer', { project: 'Timber Frame Analyzer', repo: 'o/timber', tag: 'v0.52.0' });
  project(root, 'nsb portal', { project: 'NSB portal', repo: 'o/portal', tag: 'v0.46.0' });
  write(root, 'broken/.claude/dev-toolkit.json', '{ not json');
  mkdirSync(join(root, 'no settings'));
  write(root, 'group/inner/.claude/dev-toolkit.json', { project: 'Too deep' });
  write(root, 'a file.txt', 'not a folder');
  return root;
}

const portalIssues = [
  issue('o/portal', 147, ['in-release'], 'Waiting sheets'),
  issue('o/portal', 143, ['to-look'], 'Work in hand'),
  issue('o/portal', 150, []),
];
const timberIssues = [issue('o/timber', 12, ['building'], 'App rename')];

test('projectsUnder: the direct subfolders holding settings, sorted by name', () => {
  const root = projectsFolder();
  assert.deepEqual(projectsUnder(root), ['broken', 'nsb portal', 'Timber Frame Analyzer'].map((n) => join(root, n)));
});

test('projectsUnder: two folders for one repo show once; a real clone beats a worktree, else the first by name', () => {
  const root = tempDir();
  project(root, 'z clone', { project: 'Portal', repo: 'o/portal' });
  write(root, 'a worktree/.git', 'gitdir: elsewhere');
  write(root, 'a worktree/.claude/dev-toolkit.json', { toolkit: '0.1.0', project: 'Portal', repo: 'o/portal', level: 'managed', commands: { check: 'npm test' } });
  project(root, 'm first', { project: 'Timber', repo: 'o/timber' });
  project(root, 'n second', { project: 'Timber', repo: 'o/timber' });
  assert.deepEqual(projectsUnder(root), ['m first', 'z clone'].map((n) => join(root, n)));
});

test('dashboard: every project, the broken one with its problem, and what needs him', () => {
  const root = projectsFolder();
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const d = dashboard({ root }, exec);
  assert.ok(!Number.isNaN(Date.parse(d.at)));
  assert.equal(d.root, root);
  assert.deepEqual(d.projects.map((p) => p.project), ['broken', 'NSB portal', 'Timber Frame Analyzer']);
  const [broken, portal, timber] = d.projects;
  assert.equal(broken.folder, join(root, 'broken'));
  assert.equal(broken.problems.length, 1);
  assert.match(broken.problems[0], /dev-toolkit\.json is invalid/);
  assert.deepEqual(portal.live.version, 'v0.46.0');
  assert.equal(portal.later, 1);
  assert.deepEqual(timber.items.map((i) => i.number), [12]);
  assert.deepEqual(d.needsYou, [{ project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on your look', url: 'https://github.com/o/portal/issues/143' }]);
});

test('a failing gh for one project leaves the other intact', () => {
  const root = projectsFolder();
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': new Error('gh issue list failed: Could not resolve to a Repository'),
  });
  const d = dashboard({ root }, exec);
  const portal = d.projects.find((p) => p.project === 'NSB portal');
  const timber = d.projects.find((p) => p.project === 'Timber Frame Analyzer');
  assert.equal(portal.items.length, 2);
  assert.deepEqual(portal.problems, []);
  assert.deepEqual(timber.items, []);
  assert.equal(timber.problems.length, 1);
  assert.match(timber.problems[0], /^could not read GitHub issues: /);
  assert.deepEqual(timber.live, { version: 'v0.52.0', date: timber.live.date });
});

test('no projects: an empty list, and the text says how one starts', () => {
  const root = tempDir();
  const d = dashboard({ root }, execWith({}));
  assert.deepEqual(d.projects, []);
  assert.deepEqual(d.needsYou, []);
  const text = renderText(d);
  assert.equal(text.split('\n').length, 1);
  assert.ok(text.includes(root));
  assert.match(text, /\/devkit:adopt/);
});

// A made-up dashboard for the renderers.
const AT = '2026-12-09T15:04:00.000Z';
const portalStanding = {
  project: 'NSB portal', repo: 'o/portal', level: 'managed', shipping: 'light',
  live: { version: 'v0.46.0', date: '2026-12-08' }, next: 'v0.47.0',
  items: [
    { number: 147, title: 'Waiting sheets', status: 'in-release', url: 'https://github.com/o/portal/issues/147' },
    { number: 146, title: 'Log time from chat', status: 'handed-over', url: 'https://github.com/o/portal/issues/146' },
    { number: 143, title: 'Work in hand', status: 'to-look', url: 'https://github.com/o/portal/issues/143' },
  ],
  later: 3,
  needsYou: [{ number: 143, title: 'Work in hand', why: 'waiting on your look', url: 'https://github.com/o/portal/issues/143' }],
  readAt: AT, problems: [],
};
const timberStanding = {
  project: 'Timber Frame Analyzer', repo: 'o/timber', level: 'basics', shipping: 'light',
  live: { version: 'v0.52.0', date: '2026-12-05' }, next: 'v0.53.0',
  items: [{ number: 12, title: 'App rename', status: 'building', url: 'https://github.com/o/timber/issues/12' }],
  later: 0, needsYou: [], readAt: AT, problems: [],
};
const sample = {
  root: 'C:/Projects', at: AT,
  projects: [portalStanding, timberStanding],
  needsYou: [
    { project: 'NSB portal', number: 143, title: 'Work in hand', why: 'waiting on your look', url: 'https://github.com/o/portal/issues/143' },
    { project: 'NSB portal', number: null, title: 'v0.47.0', why: 'everything is back: ready to ship on your yes', url: null },
  ],
};

test('renderText: what needs him, then each project with its items, aligned', () => {
  assert.equal(renderText(sample), [
    'NEEDS YOU',
    '  NSB portal  #143 Work in hand  waiting on your look',
    '  NSB portal  v0.47.0            everything is back: ready to ship on your yes',
    '',
    'NSB portal             live v0.46.0 (2026-12-08)  next v0.47.0',
    '  #147 Waiting sheets      in release',
    '  #146 Log time from chat  handed over',
    '  #143 Work in hand        waiting on your look',
    '  later: 3 not started',
    '',
    'Timber Frame Analyzer  live v0.52.0 (2026-12-05)  next v0.53.0',
    '  #12  App rename          building',
  ].join('\n'));
});

test('renderText: nothing waiting, nothing in flight, nothing shipped, problems, long titles', () => {
  const long = 'A title that runs on well past the forty-eight characters allowed';
  const d = {
    root: 'C:/Projects', at: AT, needsYou: [],
    projects: [
      { ...timberStanding, items: [], live: null, next: 'v0.1.0' },
      { ...portalStanding, items: [{ ...portalStanding.items[0], title: long }], later: 0, problems: ['could not read the version tags: boom'] },
      { project: 'broken', folder: 'C:/Projects/broken', problems: ['.claude/dev-toolkit.json is invalid: not valid JSON'] },
    ],
  };
  const lines = renderText(d).split('\n');
  assert.equal(lines[0], 'NEEDS YOU: nothing');
  assert.ok(lines.includes('Timber Frame Analyzer  nothing shipped yet        next v0.1.0'), lines.join('\n'));
  assert.ok(lines.includes('  nothing in flight'));
  const cut = lines.find((l) => l.startsWith('  #147 '));
  assert.ok(cut.includes(`${long.slice(0, 47)}…`), cut);
  assert.ok(!cut.includes(long.slice(0, 48)));
  assert.ok(lines.includes('  ! could not read the version tags: boom'));
  assert.ok(lines.includes('broken'));
  assert.ok(lines.includes('  ! .claude/dev-toolkit.json is invalid: not valid JSON'));
  assert.ok(!lines.some((l) => l.includes('later:')));
});

// The page

const html = renderHtml(sample);

test('the page: a complete document titled "Development standing", a plain search line after the title', () => {
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.trimEnd().endsWith('</html>'));
  const m = /<title>Development standing<\/title>\s*<meta name="claude:search" content="([^"]*)">/.exec(html);
  assert.ok(m, 'the search meta must follow the title');
  const content = m[1];
  assert.ok(content.length > 0 && content.length < 600);
  const sentences = content.split(/(?<=\.)\s+/).filter(Boolean);
  assert.ok(sentences.length >= 2 && sentences.length <= 4, content);
  assert.match(content, /live version/);
  assert.match(content, /next release/);
  for (const name of ['NSB', 'portal', 'Timber', 'Jason', 'o/portal', 'github']) {
    assert.ok(!content.toLowerCase().includes(name.toLowerCase()), `the search line names ${name}`);
  }
});

test('the page: one inline style, nothing external, no script, frame or form, the system font', () => {
  assert.equal(html.match(/<style>/g)?.length, 1);
  for (const banned of [/<script/i, /<link/i, /<img/i, /<iframe/i, /<form/i, /<object/i, /@import/i, /url\(/i, /@font-face/i, /src=/i]) {
    assert.doesNotMatch(html, banned);
  }
  assert.match(html, /font-family:\s*system-ui/);
});

test('the page: a phone viewport without viewport-fit, light and dark, no sideways scrolling', () => {
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.doesNotMatch(html, /viewport-fit/);
  assert.match(html, /prefers-color-scheme:\s*dark/);
  assert.match(html, /overflow-wrap:\s*anywhere/);
  assert.match(html, /max-width:/);
});

test('the page: text from a project or GitHub is escaped', () => {
  const evil = '<script>alert(1)</script> & "x"';
  const d = {
    ...sample,
    projects: [{
      ...portalStanding,
      project: `${evil} project`,
      next: `v1<b>`,
      live: { version: '<v>', date: '2026-12-08' },
      items: [{ number: 1, title: evil, status: 'to-look', url: 'https://github.com/o/portal/issues/1?a="b"&c' }],
      problems: [`problem ${evil}`],
    }, { project: `<i>broken</i>`, folder: 'x', problems: [evil] }],
    needsYou: [{ project: `${evil} project`, number: 1, title: evil, why: 'waiting on your look' }],
  };
  const page = renderHtml(d);
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /<i>broken/);
  assert.doesNotMatch(page, /v1<b>/);
  assert.ok(page.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;'));
  assert.ok(page.includes('href="https://github.com/o/portal/issues/1?a=&quot;b&quot;&amp;c"'));
});

test('the page: issue numbers link to GitHub, and only to GitHub', () => {
  assert.ok(html.includes('<a href="https://github.com/o/portal/issues/147">#147</a>'));
  const d = {
    ...sample, needsYou: [],
    projects: [{ ...portalStanding, items: [
      { number: 5, title: 'Elsewhere', status: 'building', url: 'https://example.com/o/portal/issues/5' },
      { number: 6, title: 'Script', status: 'building', url: 'javascript:alert(1)' },
      { number: 7, title: 'Lookalike', status: 'building', url: 'https://github.com.evil.example/x' },
      { number: 8, title: 'Userinfo', status: 'building', url: 'https://github.com@evil.example/x' },
    ] }],
  };
  const page = renderHtml(d);
  assert.ok(!page.includes('example.com'));
  assert.ok(!page.includes('javascript:'));
  assert.ok(!page.includes('evil.example'));
  assert.match(page, />#5</);
  assert.equal(page.match(/<a /g), null);
});

test('the page: needs you first, then each project, then when it was built', () => {
  const needs = html.indexOf('Needs you');
  const portal = html.indexOf('NSB portal</h2>');
  const timber = html.indexOf('Timber Frame Analyzer</h2>');
  const built = html.indexOf('Built ');
  assert.ok(needs !== -1 && needs < portal && portal < timber && timber < built, `${needs} ${portal} ${timber} ${built}`);
  assert.match(html, /Live v0\.46\.0 \(2026-12-08\)/);
  assert.match(html, /next v0\.47\.0/);
  assert.match(html, /Waiting sheets/);
  assert.match(html, /in release/);
  assert.match(html, /Later: 3 not started/);
  assert.doesNotMatch(html, /Later: \d+ planned/);
  assert.match(html, /Release v0\.47\.0/);
  assert.match(html, /everything is back: ready to ship on your yes/);
  assert.match(html, new RegExp(`Read <time datetime="${AT}">`));
  assert.match(html, new RegExp(`Built <time datetime="${AT}">`));
  assert.doesNotMatch(html, /in flight/, 'the page says "in progress", consistently');
});

test('the page: nothing waiting, nothing shipped, nothing in progress, problems, no projects', () => {
  const d = {
    ...sample, needsYou: [],
    projects: [
      { ...timberStanding, items: [], live: null, problems: ['could not read the issues on GitHub: offline'] },
      { project: 'broken', folder: 'x', problems: ['settings are invalid'] },
    ],
  };
  const page = renderHtml(d);
  assert.match(page, /Nothing is waiting on you/);
  assert.match(page, /Nothing shipped yet/);
  assert.match(page, /could not read the issues on GitHub: offline/);
  assert.match(page, /settings are invalid/);
  const none = renderHtml({ ...sample, projects: [], needsYou: [] });
  assert.match(none, /No project under C:\/Projects uses the toolkit yet/);
  const quiet = renderHtml({ ...sample, needsYou: [], projects: [{ ...timberStanding, items: [] }] });
  assert.match(quiet, /Nothing in progress/);
});

test('the page: text keeps 4.5:1 contrast on its background, light and dark', () => {
  const lum = (hex) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i + 1, i + 3), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const blocks = [...html.matchAll(/--bg:\s*(#[0-9a-f]{6});([^}]*)/gi)];
  assert.equal(blocks.length, 2, 'one colour set for light, one for dark');
  for (const [, bg, rest] of blocks) {
    for (const name of ['text', 'muted', 'link']) {
      const fg = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(rest)[1];
      assert.ok(ratio(fg, bg) >= 4.5, `--${name} ${fg} on ${bg}: ${ratio(fg, bg).toFixed(2)}`);
    }
  }
});

// The command line

test('the CLI writes index.html, prints the text, and names the page on the last line', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  const exec = execWith({
    'gh issue list --repo o/portal': JSON.stringify(portalIssues),
    'gh issue list --repo o/timber': JSON.stringify(timberIssues),
  });
  const printed = [];
  await main(['--data', data, '--root', root], { exec, out: (t) => printed.push(t) });
  const page = join(data, 'dashboard', 'index.html');
  assert.ok(existsSync(page));
  assert.match(readFileSync(page, 'utf8'), /^<!DOCTYPE html>/);
  const lines = printed.join('\n').split('\n');
  assert.equal(lines.at(-1), `Page: ${page}`);
  assert.equal(lines[0], 'NEEDS YOU');

  const out = tempDir('devkit out ');
  await main(['--data', data, '--root', root, '--out', join(out, 'here')], { exec, out: () => {} });
  assert.ok(existsSync(join(out, 'here', 'index.html')));
});

test('the CLI with --json prints the data and writes nothing', async () => {
  const root = projectsFolder();
  const data = tempDir('devkit data ');
  const printed = [];
  await main(['--data', data, '--root', root, '--json'], {
    exec: execWith({ 'gh issue list': '[]' }), out: (t) => printed.push(t),
  });
  const d = JSON.parse(printed.join('\n'));
  assert.equal(d.projects.length, 3);
  assert.ok(!existsSync(join(data, 'dashboard')));
});

test('the CLI needs --data, and --root defaults to the config\'s projectsRoot', async () => {
  await assert.rejects(main([], { exec: execWith({}), out: () => {} }), /--data/);
  assert.equal(defaultRoot(), JSON.parse(readFileSync(CONFIG, 'utf8')).projectsRoot);
});

test('the CLI runs from a path with a space', () => {
  const root = tempDir();
  const data = tempDir('devkit data ');
  const res = spawnSync(process.execPath, [SCRIPT, '--data', data, '--root', root], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.trim().split('\n');
  assert.match(lines[0], /^No project under /);
  assert.equal(lines.at(-1), `Page: ${join(data, 'dashboard', 'index.html')}`);
});
