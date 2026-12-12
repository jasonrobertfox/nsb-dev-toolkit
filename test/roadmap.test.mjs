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
    toolkit: '0.8.0', project: 'demo', repo: 'o/n', level: 'managed', commands: { check: 'npm test' },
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

// The page check: `roadmap.mjs check <file>` and `checkPage`, against the form of templates/roadmap.html.

const { checkPage } = await import('../plugins/devkit/scripts/roadmap.mjs');

const drawing = '<div class="pic"><svg viewBox="0 0 120 80" role="img" aria-label="A box"><rect class="f" x="10" y="10" width="40" height="40"/></svg></div>';
const item = (n, body = '') => `<li><span class="num">${n}</span>\n${drawing}\n<div class="body"><span class="t">Item ${n}</span> <span class="ref"><a href="https://github.com/o/n/issues/${n}">#${n}</a></span>${body}<p>What it is.</p></div></li>`;
const STEPS = '<ol class="steps"><li>First this.</li><li>Then that.</li></ol>';

/** A small page in the template's form: three tiles, a card, two groups, the proposal last, items 1 to 4. */
function page({ html = '<html lang="en">', tiles = 3, card = true, items = [item(1, STEPS), item(2)], next = [item(3), item(4)], nextId = 'next', extra = '' } = {}) {
  return `<!DOCTYPE html>\n${html}\n<body><main>
<h1>Outstanding work after v0.3.0</h1>
<div class="status">\n${'<div><b>v0.3.0</b><span>live</span></div>\n'.repeat(tiles)}</div>
${card ? '<div class="card"><p><span class="t">What went out.</span> Things.</p></div>' : ''}
<h2 id="accounts">Accounts</h2>
<ol class="n">\n${items.join('\n')}\n</ol>
${extra}
<h2 id="${nextId}">A proposal for v0.4.0</h2>
<ol class="n">\n${next.join('\n')}\n</ol>
</main></body></html>\n`;
}

test('a page in the form has no faults', () => {
  assert.deepEqual(checkPage(page()), []);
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
  const bare = item(2).replace(drawing, '');
  assert.match(checkPage(page({ items: [item(1), bare] })).join('\n'), /item 2 has no drawing/);
  const unlabelled = item(2).replace(' aria-label="A box"', '');
  assert.match(checkPage(page({ items: [item(1), unlabelled] })).join('\n'), /item 2's drawing has no aria-label/);
  const untitled = item(2).replace('<span class="t">Item 2</span>', '');
  assert.match(checkPage(page({ items: [item(1), untitled] })).join('\n'), /item 2 has no title/);
});

test('numbers that skip, repeat or go back are a fault that lists them', () => {
  const faults = checkPage(page({ next: [item(4)] }));
  assert.match(faults.join('\n'), /do not run 1 to 3 in order: 1, 2, 4/);
  assert.match(checkPage(page({ items: [item(2), item(1)] })).join('\n'), /in order: 2, 1, 3, 4/);
});

test('the steps inside an item are not counted as items', () => {
  assert.deepEqual(checkPage(page({ items: [item(1, STEPS), item(2, STEPS)] })), []);
});

test('the last group must be the proposal, and it must have numbered steps', () => {
  assert.match(checkPage(page({ nextId: 'later' })).join('\n'), /last group is not the proposal/);
  assert.match(checkPage(page({ items: [item(1), item(2), item(3), item(4)], next: [] })).join('\n'), /proposal has no numbered steps/);
});

test('a pre block and a picture file are faults; the same words in a comment are not', () => {
  assert.match(checkPage(page({ extra: '<pre>+--+\n|  |\n+--+</pre>' })).join('\n'), /ASCII art/);
  assert.match(checkPage(page({ extra: '<img src="shot.png" alt="">' })).join('\n'), /picture file/);
  assert.deepEqual(checkPage(page({ extra: '<!-- never a <pre> block or an <img>, and <html data-template> goes -->' })), []);
});

test('a page with item lists but no numbered items says so once and does not throw', () => {
  const faults = checkPage(page({ items: [], next: [] }));
  assert.equal(faults.filter((f) => /no numbered items/.test(f)).length, 1);
});

test('a page for a project with nothing open keeps the form: no item lists, the proposal still last', () => {
  const empty = page({ items: [], next: [] }).replace(/<ol class="n">[\s\S]*?<\/ol>/g, '<p>Nothing is open.</p>');
  assert.deepEqual(checkPage(empty), []);
  assert.match(checkPage(empty.replace('id="next"', 'id="later"')).join('\n'), /last group is not the proposal/);
});

test('an empty label is a fault wherever it stands in the tag, and so is a picture file inside a drawing', () => {
  const empty = item(2).replace('role="img" aria-label="A box"', 'aria-label=" " role="img"');
  assert.match(checkPage(page({ items: [item(1), empty] })).join('\n'), /item 2's drawing has no aria-label/);
  const blank = item(2).replace('role="img" aria-label="A box"', 'aria-label="" role="img"');
  assert.match(checkPage(page({ items: [item(1), blank] })).join('\n'), /item 2's drawing has no aria-label/);
  const picture = item(2).replace('<rect class="f"', '<image href="a.png"/><rect class="f"');
  assert.match(checkPage(page({ items: [item(1), picture] })).join('\n'), /picture file/);
});

test('a hand task with no issue link is allowed', () => {
  const hand = item(1).replace(/ <span class="ref">.*?<\/span>/, '');
  assert.deepEqual(checkPage(page({ items: [hand, item(2)] })), []);
});

const check = (file) => spawnSync(process.execPath, [SCRIPT, 'check', file], { encoding: 'utf8' });

test('check passes a good file, naming how many items it holds', () => {
  const file = join(tempDir('devkit roadmap page '), 'roadmap.html');
  writeFileSync(file, page());
  const r = check(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /keeps the form: 4 items, numbered 1 to 4/);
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

test('the template shows one of each part: an item waiting on Jason with its first question, a hand task with no issue, the proposal', () => {
  const text = template();
  assert.match(text, /<span class="tag you">/);
  assert.match(text, /<p class="q">First question:/);
  assert.match(text, /<span class="t">The mail key<\/span> <span class="tag you">first<\/span>\s*<ol class="steps">/);
  assert.match(text, /<h2 id="next">A proposal for /);
  assert.match(text, /<title>[^<]+<\/title>\s*<meta name="claude:search" content="[^"]+">/);
});

test('the template names no project', () => {
  assert.doesNotMatch(template(), /japanese|carpentry|timber|joinery|nsb|jasonrobertfox/i);
});
