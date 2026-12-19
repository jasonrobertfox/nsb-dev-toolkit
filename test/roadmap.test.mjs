import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'roadmap.mjs');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

function project() {
  const dir = tempDir('devkit roadmap project ');
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'dev-toolkit.json'), JSON.stringify({
    project: 'demo', repo: 'o/n', commands: { check: 'npm test' },
  }));
  return { dir, data: tempDir('devkit roadmap data ') };
}

const roadmap = (p, ...args) => spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', p.dir, '--data', p.data], { encoding: 'utf8' });

test('show with no roadmap prints nothing', () => {
  const r = roadmap(project(), 'show');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('set then show prints the address, kept in the data folder and not in the project', () => {
  const p = project();
  const url = 'https://claude.ai/artifacts/abc-123';
  assert.equal(roadmap(p, 'set', url).status, 0);
  assert.equal(roadmap(p, 'show').stdout.trim(), url);
  assert.ok(existsSync(join(p.data, 'roadmaps', 'o__n.json')));
});

test('set refuses what is not an address', () => {
  const p = project();
  const r = roadmap(p, 'set', 'my roadmap');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /https? address/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(roadmap(p, 'show').stdout, '');
});

// Each open issue's status: `roadmap.mjs status` and `issueStatuses`.

const { ISSUE_LIMIT, checkPage, issueStatuses, statusesOf, statusLine } = await import('../plugins/devkit/scripts/roadmap.mjs');
const { claim } = await import('../plugins/devkit/scripts/lib/work.mjs');
const { fakeExec } = await import('./helpers.mjs');

const url = (n) => `https://github.com/o/n/issues/${n}`;
const ISSUES = [
  { number: 48, title: 'The lighter workflow', labels: [], url: url(48) },
  { number: 49, title: 'Ticks on the roadmap', labels: [{ name: 'to-look' }], url: url(49) },
  { number: 50, title: 'Deploy steps', labels: [{ name: 'finished' }], url: url(50) },
  { number: 51, title: 'An old start', labels: [{ name: 'building' }], url: url(51) },
  { number: 52, title: 'Not begun', labels: [{ name: 'bug' }], url: url(52) },
  { number: 53, title: 'Waiting, no pull request', labels: [{ name: 'to-look' }], url: url(53) },
];
const PRS = [{ number: 61, headRefName: 'feat/49-ticks', body: 'Reports: #49' }];

test('each open issue\'s status comes from the board, its labels and the open pull requests', () => {
  const p = project();
  claim(p.data, 'o/n', { branch: 'feat/48-lighter', sessionId: 's', title: '#48', issues: [48], paths: [] });
  const exec = fakeExec({
    'gh issue list --repo o/n --state open --limit 500 --json number,title,labels,url': JSON.stringify(ISSUES),
    'gh pr list --repo o/n --state open --json number,headRefName,body,isDraft,statusCheckRollup': JSON.stringify(PRS),
  });
  const gaps = { type: null, area: null, classificationProblems: ['missing type', 'missing area'] };
  assert.deepEqual(issueStatuses(p.dir, p.data, exec), [
    { ...gaps, number: 48, title: 'The lighter workflow', url: url(48), status: 'building', chip: 'st-building', pullRequest: null, draft: null, checks: null },
    { ...gaps, number: 49, title: 'Ticks on the roadmap', url: url(49), status: 'waiting on you', chip: 'st-waiting', pullRequest: 61, draft: false, checks: null },
    { ...gaps, number: 50, title: 'Deploy steps', url: url(50), status: 'merged', chip: 'st-merged', pullRequest: null, draft: null, checks: null },
    { ...gaps, number: 51, title: 'An old start', url: url(51), status: 'stale', chip: 'st-stale', pullRequest: null, draft: null, checks: null },
    { ...gaps, number: 52, title: 'Not begun', url: url(52), status: 'not started', chip: 'st-not-started', pullRequest: null, draft: null, checks: null },
    { ...gaps, number: 53, title: 'Waiting, no pull request', url: url(53), status: 'waiting on you', chip: 'st-waiting', pullRequest: null, draft: null, checks: null },
  ]);
});

test('statusesOf reads a repo against the board it is given, the one status logic the dashboard and the panel read too', () => {
  const exec = fakeExec({ 'gh issue list': JSON.stringify(ISSUES), 'gh pr list': JSON.stringify(PRS) });
  const board = [{ branch: 'feat/48-lighter', issues: [48] }];
  assert.deepEqual(statusesOf('o/n', board, exec).map((i) => [i.number, i.status, i.pullRequest]), [
    [48, 'building', null], [49, 'waiting on you', 61], [50, 'merged', null], [51, 'stale', null], [52, 'not started', null], [53, 'waiting on you', null],
  ]);
  assert.equal(ISSUE_LIMIT, 500);
  assert.ok(exec.calls[0].includes(`--limit ${ISSUE_LIMIT}`));
});

test('a finished label wins over a board entry, and a to-look label over a building one', () => {
  const p = project();
  claim(p.data, 'o/n', { branch: 'feat/50-deploy', sessionId: 's', title: '#50', issues: [50], paths: [] });
  const exec = fakeExec({
    'gh issue list': JSON.stringify([ISSUES[2], { number: 54, title: 'Both', labels: [{ name: 'building' }, { name: 'to-look' }] }]),
    'gh pr list': '[]',
  });
  assert.deepEqual(issueStatuses(p.dir, p.data, exec).map((i) => i.status), ['merged', 'waiting on you']);
});

test('status --json on the command line needs --data, and says plainly when GitHub cannot be read', () => {
  const p = project();
  const none = spawnSync(process.execPath, [SCRIPT, 'status', '--json', '--cwd', p.dir], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /--data/);
  const out = spawnSync(process.execPath, [SCRIPT, 'status', '--json', '--cwd', p.dir, '--data', p.data],
    { encoding: 'utf8', env: { ...process.env, GH_TOKEN: '', GH_CONFIG_DIR: p.data, PATH: process.env.PATH } });
  if (out.status !== 0) {
    assert.match(out.stderr, /could not read the open issues/);
    assert.doesNotMatch(out.stderr, /\n\s+at /);
  }
});

// The page check: `roadmap.mjs check <file>` and `checkPage`, against the form of templates/roadmap.html.

const drawing = '<div class="pic"><svg viewBox="0 0 120 80" role="img" aria-label="A box"><rect class="f" x="10" y="10" width="40" height="40"/></svg></div>';
const CHIPS = { building: 'building', waiting: 'waiting on you', merged: 'merged', stale: 'stale', 'not-started': 'not started' };
/** An item for issue `n`, with its status chip and, while open, its tick. */
const item = (n, { status = 'not-started', tick = status !== 'merged', body = '' } = {}) => `<li>${tick ? `<input type="checkbox" class="tick" data-issue="${n}" aria-label="Tick #${n}">` : ''}<span class="num">#${n}</span>
${drawing}
<div class="body"><span class="t">Item ${n}</span> <span class="st st-${status}">${CHIPS[status] ?? status}</span>${body}<p>What it is.</p></div></li>`;
const STEPS = '<ol class="plan"><li><span class="step">A</span> First #12.</li><li><span class="step">B</span> Then #14.</li></ol>';
const SENDBAR = '<div class="sendbar" id="sendbar"><span id="ticked">Ticked: none</span><button type="button" id="send">Send to Claude</button></div>';

/** A small page in the template's form: three tiles, a card, a group of items, the proposal, then the merged ones. */
function page({ html = '<html lang="en">', tiles = 3, card = true, items = [item(12, { status: 'building' }), item(14, { status: 'waiting' })],
  steps = STEPS, nextId = 'next', done = [item(9, { status: 'merged' })], bar = SENDBAR, extra = '' } = {}) {
  return `<!DOCTYPE html>\n${html}\n<body><main>
<h1>Outstanding work after v0.3.0</h1>
<div class="status">\n${'<div><b>v0.3.0</b><span>live</span></div>\n'.repeat(tiles)}</div>
${card ? '<div class="card"><p><span class="t">What went out.</span> Things.</p></div>' : ''}
<h2 id="accounts">Accounts</h2>
<ol class="n">\n${items.join('\n')}\n</ol>
${extra}
<h2 id="${nextId}">A proposal for v0.4.0</h2>
${steps}
${done === null ? '' : `<h2 id="done">Merged</h2>\n<ol class="n">\n${done.join('\n')}\n</ol>`}
${bar}
</main></body></html>\n`;
}

test('a page in the form has no faults, with the merged group after the proposal or without it', () => {
  assert.deepEqual(checkPage(page()), []);
  assert.deepEqual(checkPage(page({ done: null })), []);
});

test("the template's sample mark is a fault", () => {
  const faults = checkPage(page({ html: '<html lang="en" data-template="sample">' }));
  assert.equal(faults.length, 1);
  assert.match(faults[0], /sample mark/);
});

test('fewer than three status tiles is a fault', () => {
  assert.match(checkPage(page({ tiles: 2 })).join('\n'), /fewer than three/);
});

test('no card for the release just shipped is a fault', () => {
  assert.match(checkPage(page({ card: false })).join('\n'), /release just shipped/);
});

test('an item with no drawing, a drawing with no label, and an item with no title are each named by number', () => {
  const bare = item(14).replace(drawing, '');
  assert.match(checkPage(page({ items: [item(12), bare] })).join('\n'), /item #14 has no drawing/);
  const unlabelled = item(14).replace(' aria-label="A box"', '');
  assert.match(checkPage(page({ items: [item(12), unlabelled] })).join('\n'), /item #14's drawing has no aria-label/);
  const untitled = item(14).replace('<span class="t">Item 14</span>', '');
  assert.match(checkPage(page({ items: [item(12), untitled] })).join('\n'), /item #14 has no title/);
});

test('a number is its issue\'s, #<digits>, once on the page, in any order', () => {
  assert.deepEqual(checkPage(page({ items: [item(14), item(12)] })), [], 'the order is free');
  assert.match(checkPage(page({ items: [item(12), item(12)] })).join('\n'), /#12 is on the page twice/);
  const plain = item(14).replace('<span class="num">#14</span>', '<span class="num">14</span>');
  assert.match(checkPage(page({ items: [item(12), plain] })).join('\n'), /"14" is not an issue number: write it #<digits>/);
});

test('an item with no status chip, or one the form does not know, is a fault', () => {
  const none = item(14).replace(/ <span class="st [^"]*">[^<]*<\/span>/, '');
  assert.match(checkPage(page({ items: [item(12), none] })).join('\n'), /item #14 has no status chip/);
  const odd = item(14).replace('st st-not-started', 'st st-maybe');
  assert.match(checkPage(page({ items: [item(12), odd] })).join('\n'), /item #14's status chip st-maybe is not one of/);
});

test('an open item with no tick, or a tick naming another issue, is a fault; a merged item needs none', () => {
  assert.match(checkPage(page({ items: [item(12), item(14, { tick: false })] })).join('\n'), /open item #14 has no tick/);
  const wrong = item(14).replace('data-issue="14"', 'data-issue="15"');
  assert.match(checkPage(page({ items: [item(12), wrong] })).join('\n'), /item #14's tick names #15/);
  assert.deepEqual(checkPage(page({ done: [item(9, { status: 'merged', tick: false })] })), []);
});

test('a page with ticks and no send bar is a fault', () => {
  assert.match(checkPage(page({ bar: '' })).join('\n'), /ticks but no send bar/);
});

test('merged items sit only in the merged group after the proposal, and it holds nothing else', () => {
  assert.match(checkPage(page({ items: [item(12), item(9, { status: 'merged' })] })).join('\n'), /merged item #9 is not in the merged group/);
  assert.match(checkPage(page({ done: [item(9, { status: 'building' })] })).join('\n'), /item #9 in the merged group is not merged/);
});

test('the last group is the proposal, or the proposal then the merged group; its steps are lettered A, B, C and name items', () => {
  assert.match(checkPage(page({ nextId: 'later' })).join('\n'), /proposal for the next release/);
  assert.match(checkPage(page({ steps: '<p>Later.</p>' })).join('\n'), /proposal has no lettered steps/);
  const skipped = STEPS.replace('<span class="step">B</span>', '<span class="step">C</span>');
  assert.match(checkPage(page({ steps: skipped })).join('\n'), /steps are not lettered A, B, C in order: A, C/);
  const unnamed = STEPS.replace('Then #14.', 'Then the rest.');
  assert.match(checkPage(page({ steps: unnamed })).join('\n'), /step B names no item by its issue number/);
});

test('a pre block and a picture file are faults; the same words in a comment are not', () => {
  assert.match(checkPage(page({ extra: '<pre>+--+\n|  |\n+--+</pre>' })).join('\n'), /ASCII art/);
  assert.match(checkPage(page({ extra: '<img src="shot.png" alt="">' })).join('\n'), /picture file/);
  assert.deepEqual(checkPage(page({ extra: '<!-- never a <pre> block or an <img>, and <html data-template> goes -->' })), []);
});

test('a page for a project with nothing open keeps the form: no item lists, no ticks, no send bar, the proposal still there', () => {
  const empty = page({ items: [], done: null, bar: '', steps: '<p>Nothing is open.</p>' }).replace(/<ol class="n">[\s\S]*?<\/ol>/g, '<p>Nothing is open.</p>');
  assert.deepEqual(checkPage(empty), []);
});

const check = (file) => spawnSync(process.execPath, [SCRIPT, 'check', file], { encoding: 'utf8' });

test('check passes a good file, naming how many items it holds', () => {
  const file = join(tempDir('devkit roadmap page '), 'roadmap.html');
  writeFileSync(file, page());
  const r = check(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /keeps the form: 3 items, 2 of them open/);
});

test('check refuses a bad file, each fault on its own line, with no stack trace', () => {
  const file = join(tempDir('devkit roadmap page '), 'roadmap.html');
  writeFileSync(file, page({ tiles: 1, card: false }));
  const r = check(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /fewer than three/);
  assert.match(r.stderr, /release just shipped/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(r.stdout, '');
});

test('check says in one line when it cannot read the file, or is given none', () => {
  const missing = check(join(tempDir('devkit roadmap page '), 'nothing.html'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /cannot read/);
  assert.doesNotMatch(missing.stderr, /\n\s+at /);
  const none = spawnSync(process.execPath, [SCRIPT, 'check'], { encoding: 'utf8' });
  assert.equal(none.status, 1);
  assert.match(none.stderr, /check <file>/);
});

// The template: a whole sample page, in the form the check holds.

const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'templates', 'roadmap.html');
const template = () => readFileSync(TEMPLATE, 'utf8');

test("the template as shipped has one fault, its sample mark, and none once the mark is off", () => {
  const faults = checkPage(template());
  assert.equal(faults.length, 1, faults.join('\n'));
  assert.match(faults[0], /sample mark/);
  assert.deepEqual(checkPage(template().replace(' data-template="sample"', '')), []);
});

test('the template has both color schemes and the whole drawing kit', () => {
  const text = template();
  assert.match(text, /prefers-color-scheme: dark/);
  for (const name of ['f', 'f2', 'h', 'k', 'a', 'c', 'd', 'e', 'x', 'xs', 'xh']) {
    assert.match(text, new RegExp(`^\\.${name} \\{`, 'm'), `the drawing kit lacks .${name}`);
  }
  for (const [, svg] of text.matchAll(/(<svg\b[^>]*>)/g)) assert.match(svg, /viewBox="0 0 120 80" role="img" aria-label="[^"]+"/);
});

test('the template shows each status chip, an item waiting on Jason with its first question, and the merged group', () => {
  const text = template();
  for (const chip of ['st-building', 'st-waiting', 'st-merged', 'st-stale', 'st-not-started']) assert.match(text, new RegExp(`class="st ${chip}"`), chip);
  assert.match(text, /<p class="q">First question:/);
  assert.match(text, /<h2 id="next">A proposal for /);
  assert.match(text, /<h2 id="done">/);
  assert.match(text, /<title>[^<]+<\/title>\s*<meta name="claude:search" content="[^"]+">/);
  assert.match(text, /the backlog's order is this page's suggestion/i);
});

test('the template keeps ticks with the page, sends "Start: #a, #b" through the comments capability, and copies the line where it cannot', () => {
  const text = template();
  const declared = JSON.parse(/<script type="application\/json" id="capabilities">([\s\S]*?)<\/script>/.exec(text)[1]);
  assert.deepEqual(declared, { db: { rules: [{ path: 'ticks', read: 'view', write: 'admin' }] }, comments: {} });
  assert.match(text, /claude\?\.use\('db'\)/);
  assert.match(text, /\.doc\('ticks\/' \+/);
  assert.match(text, /collection\('ticks'\)/);
  assert.match(text, /'Start: ' \+/);
  assert.match(text, /sendToClaude\(/);
  assert.match(text, /anchorFor\(/);
  assert.match(text, /navigator\.clipboard\.writeText/);
});

test('the template names no project', () => {
  assert.doesNotMatch(template(), /japanese|carpentry|timber|joinery|nsb|jasonrobertfox/i);
});

test('status flags unclassified feedback, conflicting areas and verification left after delivery', () => {
  const make = (number, title, names) => ({ number, title, labels: names.map((name) => ({ name })), url: url(number) });
  const exec = fakeExec({
    'gh issue list': JSON.stringify([
      make(12, 'Simplify the editor', ['area:Editor', 'type:UX improvement', 'finished']),
      make(15, 'Replace the editor model', ['type:architecture', 'area:Editor', 'area:Settings']),
      make(19, 'Still verify saved drafts on a phone', ['type:validation', 'area:Editor']),
      make(20, 'Feedback on the save button', ['feedback', 'bug']),
    ]),
    'gh pr list': '[]',
  });
  const rows = statusesOf('o/n', [{ issues: [15] }], exec);
  assert.deepEqual(rows.map(({ number, type, area, status }) => [number, type, area, status]), [
    [12, 'UX improvement', 'Editor', 'merged'], [15, 'architecture', null, 'building'],
    [19, 'validation', 'Editor', 'not started'], [20, null, null, 'not started'],
  ]);
  assert.match(statusLine(rows[0]), /type:UX improvement.*area:Editor/);
  assert.match(statusLine(rows[1]), /multiple area labels/);
  assert.match(statusLine(rows[3]), /missing type.*missing area/);
  assert.equal(exec.calls.length, 2);
});
