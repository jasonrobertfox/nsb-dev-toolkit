import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRoadmap, checkPage, groupItems } from '../plugins/devkit/scripts/roadmap.mjs';

// `roadmap.mjs build`: a session writes each item's words and drawing; the script lays out the page from templates/roadmap.html.

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'roadmap.mjs');
const TEMPLATE = readFileSync(join(dirname(SCRIPT), '..', 'templates', 'roadmap.html'), 'utf8');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const url = (n) => `https://github.com/o/n/issues/${n}`;
/** An open issue as `roadmap.mjs status` gives it. */
const open = (number, status = 'not started', more = {}) => ({
  number, title: `Issue ${number}`, url: url(number), status, chip: { building: 'st-building', 'waiting on you': 'st-waiting', merged: 'st-merged', stale: 'st-stale', 'not started': 'st-not-started' }[status],
  pullRequest: null, draft: null, checks: null,
  area: [12, 15].includes(number) ? 'Accounts' : 'Reports', type: 'feature', ...more,
});
const draw = (label, x = 10) => ({ label, shapes: `<rect class="f" x="${x}" y="10" width="40" height="40"/>` });

/** A small items file: two groups, one merged item, a waiting one with its question. */
function items(over = {}) {
  return {
    project: 'Portal',
    byline: 'written by the Architect, 2026-12-18',
    live: { version: 'v0.3.0', note: 'live since 2026-12-01, commit 1a2b3c4' },
    release: { went: 'Bookings by the week.', notes: 'https://github.com/o/n/releases/tag/v0.3.0', checked: 'A booking in a browser.', notChecked: 'A real phone.', wayBack: 'Run `npm run rollback`.' },
    groups: [{ id: 'accounts', name: 'Accounts', about: 'Who can sign in.' }, { id: 'reports', name: 'Reports', about: 'What the treasurer reads.' }],
    items: [
      { issue: 12, group: 'accounts', title: 'Sign-in by link', about: 'No password to forget.', question: 'An hour or a day?', drawing: draw('A sign-in box', 10) },
      { issue: 21, group: 'reports', about: 'Bars by day.', with: [23], tags: ['large', 'later'], drawing: draw('A bar chart', 20) },
      { issue: 15, group: 'accounts', title: 'Your own details', about: 'See and change them.', drawing: draw('A card', 30) },
      { issue: 9, group: 'reports', title: 'Bookings by the week', about: 'Merged.', drawing: draw('A calendar', 40) },
    ],
    proposal: { version: 'v0.4.0', steps: ['Answer #12, then merge it.', 'Start #15 beside #21.'], later: 'Nothing held.' },
    ...over,
  };
}
const statuses = () => [open(9, 'merged'), open(12, 'waiting on you', { pullRequest: 30 }), open(15), open(21, 'building'), open(23, 'building')];
const build = (over, list = statuses()) => buildRoadmap(items(over), list, { repo: 'o/n', template: TEMPLATE });

test('a page built from its items keeps the form, takes the template off its sample mark and is titled after the project', () => {
  const html = build();
  assert.deepEqual(checkPage(html), []);
  assert.doesNotMatch(html, /data-template/);
  assert.match(html, /<title>Portal roadmap<\/title>/);
  assert.match(html, /<h1>Outstanding work after v0\.3\.0<\/h1>/);
  assert.match(html, /<p class="soft">Portal · written by the Architect, 2026-12-18<\/p>/);
  assert.match(html, /<script type="application\/json" id="capabilities">/, 'the template\'s capability declaration and script are kept');
  assert.match(html, /<div class="sendbar" id="sendbar">/);
});

test('each item gets its number, its chip from the statuses, its issue link and, while open, its tick; its words come from the items file', () => {
  const html = build();
  assert.match(html, /<input type="checkbox" class="tick" data-issue="15" aria-label="Tick #15"><span class="num">#15<\/span>/);
  assert.match(html, /<span class="t">Your own details<\/span> <span class="st st-not-started">not started<\/span> <span class="ref"><a href="https:\/\/github\.com\/o\/n\/issues\/15">issue<\/a><\/span>/);
  assert.match(html, /<span class="t">Issue 21<\/span>/, 'an item with no title takes its issue\'s');
  assert.match(html, /<a href="https:\/\/github\.com\/o\/n\/issues\/21">issue<\/a>, with <a href="https:\/\/github\.com\/o\/n\/issues\/23">#23<\/a>/);
  assert.match(html, /<span class="tag big">large<\/span> <span class="tag">later<\/span>/);
  assert.match(html, /<span class="st st-waiting">waiting on you · PR #30<\/span>/);
  assert.match(html, /<p class="q">First question: An hour or a day\?<\/p>/);
  assert.match(html, /<svg viewBox="0 0 120 80" role="img" aria-label="A sign-in box"><rect class="f" x="10"/);
});

test('merged items go crossed off into the merged group after the proposal, with no tick', () => {
  const html = build();
  const done = html.slice(html.indexOf('<h2 id="done">'));
  assert.match(done, /<li><span class="num">#9<\/span>/);
  assert.match(done, /<span class="st st-merged">merged<\/span>/);
  assert.doesNotMatch(html, /data-issue="9"/);
});

test('the tiles count every issue once, including #23 shown with #21', () => {
  const tilesOf = (html) => /<div class="status">([\s\S]*?)<\/div>\n+<nav>/.exec(html)[1];
  const tiles = tilesOf(build({ byHand: 'the mail key' }));
  assert.match(tiles, /<b>v0\.3\.0<\/b><span>live since 2026-12-01, commit 1a2b3c4<\/span>/);
  assert.match(tiles, /<b>2 building<\/b><span>#21 and #23<\/span>/);
  assert.match(tiles, /<b>1 waits on you<\/b><span>#12, its pull request #30 open<\/span>/);
  assert.match(tiles, /<b>1 not started<\/b><span>#15; by hand: the mail key<\/span>/);
  const stale = tilesOf(build({}, statuses().map((s) => (s.number === 15 ? open(15, 'stale') : s))));
  assert.match(stale, /<b>2 building<\/b><span>#21 and #23, with 1 stale: #15<\/span>/);
  assert.match(stale, /<b>0 not started<\/b><span>none<\/span>/);
});

test('groupItems puts each open item in its group, in the groups\' order, merged ones and empty groups left out', () => {
  const groups = groupItems(items().items, items().groups, new Map(statuses().map((s) => [s.number, s])));
  assert.deepEqual(groups.map((g) => [g.id, g.items.map((i) => i.issue)]), [['accounts', [12, 15]], ['reports', [21]]]);
  const html = build();
  assert.ok(html.indexOf('<h2 id="accounts">') < html.indexOf('<h2 id="reports">'));
  assert.match(html, /<nav>\n<a href="#accounts">Accounts<\/a>\n<a href="#reports">Reports<\/a>\n<a href="#next">Next release<\/a>\n<a href="#done">Merged<\/a>\n<\/nav>/);
});

test('the release card says what went out, with its notes, what was checked and not, and the way back', () => {
  const card = /<div class="card">([\s\S]*?)<\/div>/.exec(build())[1];
  assert.match(card, /What went out\.<\/span> Bookings by the week\. The <a href="https:\/\/github\.com\/o\/n\/releases\/tag\/v0\.3\.0">release notes<\/a> list it all\./);
  assert.match(card, /Not checked\.<\/span> A real phone\./);
  assert.match(card, /The way back\.<\/span> Run <code>npm run rollback<\/code>\./);
  assert.doesNotMatch(card, /Yours by hand/, 'a line with nothing to say is left out');
});

test('with no release yet the title and card say so, and the page keeps the form', () => {
  const html = build({ live: null, release: null });
  assert.match(html, /<h1>Outstanding work<\/h1>/);
  assert.match(html, /<div class="card"><p>No release yet\.<\/p><\/div>/);
  assert.deepEqual(checkPage(html), []);
});

test('the proposal letters its steps A, B, C and names what is held for later', () => {
  const html = build();
  assert.match(html, /<h2 id="next">A proposal for v0\.4\.0<\/h2>/);
  assert.match(html, /<li><span class="step">A<\/span> Answer #12, then merge it\.<\/li>\n<li><span class="step">B<\/span> Start #15 beside #21\.<\/li>/);
  assert.match(html, /<p class="soft">Nothing held\.<\/p>/);
});

test('with nothing open the page says nothing is waiting, and keeps the form', () => {
  const html = build({ items: [], groups: [], proposal: { version: 'v0.4.0', steps: [] } }, []);
  assert.match(html, /<h2 id="next">A proposal for v0\.4\.0<\/h2>\n<p class="soft">Nothing is waiting\.<\/p>/);
  assert.doesNotMatch(html, /class="tick"/);
  assert.deepEqual(checkPage(html), []);
});

test('the words are text: markup in them shows as written', () => {
  const html = build({ items: items().items.map((i) => (i.issue === 15 ? { ...i, about: 'A <b>bold</b> & plain line.' } : i)) });
  assert.match(html, /<p>A &lt;b&gt;bold&lt;\/b&gt; &amp; plain line\.<\/p>/);
});

test('it refuses a with or tags that is not a list, naming the item', () => {
  const one = (over) => ({ items: items().items.map((i) => (i.issue === 21 ? { ...i, ...over } : i)) });
  assert.throws(() => build(one({ with: 23 })), /#21's with must be a list of issue numbers/);
  assert.throws(() => build(one({ tags: 'large' })), /#21's tags must be a list of words/);
});

test('a title with $ in it is written as it is', () => {
  assert.match(build({ project: 'Price $& more' }), /<title>Price \$&amp; more roadmap<\/title>/);
});

test('it refuses, naming each: an open issue on no item, an item not open, an issue twice, an unknown linked issue', () => {
  assert.throws(() => build({}, [...statuses(), open(40)]), /#40 is open but on no item/);
  assert.throws(() => build({}, statuses().filter((s) => s.number !== 15)), /#15 is not an open issue/);
  assert.throws(() => build({ items: [...items().items, { issue: 23, group: 'reports', about: 'x', drawing: draw('Another', 50) }] }), /#23 is on the page twice/);
  assert.throws(() => build({ items: items().items.map((i) => (i.issue === 15 ? { ...i, with: [404] } : i)) }), /#404 is not an open issue/);
});

test('it refuses a drawing that is missing, unlabelled, the same as another, or carries a script or a picture', () => {
  const swap = (drawing) => ({ items: items().items.map((i) => (i.issue === 15 ? { ...i, drawing } : i)) });
  assert.throws(() => build(swap(undefined)), /#15 has no drawing/);
  assert.throws(() => build(swap({ label: '', shapes: '<rect/>' })), /#15's drawing has no label/);
  assert.throws(() => build(swap(draw('A copy', 10))), /#15's drawing is the same as #12's/);
  assert.throws(() => build(swap({ label: 'x', shapes: '<rect onclick="go()"/>' })), /#15's drawing .*shapes only/);
  assert.throws(() => build(swap({ label: 'x', shapes: '<image href="a.png"/>' })), /#15's drawing .*shapes only/);
  assert.throws(() => build(swap({ label: 'x', shapes: '<rect/></svg><form>' })), /#15's drawing .*shapes only/);
  assert.throws(() => build(swap({ label: 'x', shapes: '<style>body{display:none}</style>' })), /#15's drawing .*shapes only/);
  const kit = '<g><rect class="f"/><circle class="h"/><ellipse/><line/><path class="a"/><polygon/><polyline/><text class="x">A<tspan>b</tspan></text></g>';
  assert.doesNotThrow(() => build(swap({ label: 'Every shape', shapes: kit })));
});

test('build on the command line refuses a file it cannot read, in one line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit roadmap build '));
  made.push(dir);
  const bad = join(dir, 'items.json');
  writeFileSync(bad, '{ not json');
  for (const args of [['build'], ['build', join(dir, 'none.json')], ['build', bad]]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args, '--cwd', dir, '--data', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /items|build <items\.json>/);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  }
});

test('area labels override old group choices, with one type per item and one count per issue', () => {
  const list = statuses().map((s) => {
    if (s.number === 12) return { ...s, type: 'UX improvement', area: 'Editor' };
    if (s.number === 15) return { ...s, type: 'architecture', area: 'Editor' };
    return s;
  });
  const hints = [...items().groups, { id: 'another', name: 'Reports' }];
  const groups = groupItems(items().items, hints, new Map(list.map((s) => [s.number, s])));
  assert.deepEqual(groups.map((g) => [g.name, g.items.map((i) => i.issue)]), [['Reports', [21]], ['Editor', [12, 15]]]);
  const html = build({ groups: hints }, list);
  assert.match(html, /<span class="tag">UX improvement<\/span>/);
  assert.match(html, /<span class="tag">architecture<\/span>/);
  assert.match(html, /feature \(2\)/);
  assert.doesNotMatch(html, /feature \(3\)|>Accounts</);
  assert.equal((html.match(/class="num">#21</g) ?? []).length, 1);
});

test('a missing area stays visible, and an area with markup is only text even without group metadata', () => {
  const list = statuses().map((s) => {
    if (s.number === 15) return { ...s, area: null, type: null };
    if (s.number === 12) return { ...s, area: '<Editor & tools>' };
    return s;
  });
  const html = build({ groups: [], items: items().items.map(({ group, ...item }) => item) }, list);
  assert.match(html, /<h2 [^>]*>Unclassified<\/h2>[\s\S]*class="num">#15</);
  assert.match(html, /<h2 [^>]*>&lt;Editor &amp; tools&gt;<\/h2>/);
  assert.match(html, /<span class="tag">Missing type<\/span>/);
  assert.deepEqual(checkPage(html), []);
});

test('a linked issue with its own area, type or status needs its own row', () => {
  for (const change of [{ area: 'Accounts' }, { type: 'bug' }, { status: 'merged' }]) {
    const list = statuses().map((s) => (s.number === 23 ? { ...s, ...change } : s));
    assert.throws(() => build({}, list), /#23.*own item/);
  }
});

test('two waiting issues sharing a pull request count twice but name the pull request once', () => {
  const list = statuses().map((s) => ([21, 23].includes(s.number)
    ? { ...s, status: 'waiting on you', chip: 'st-waiting', pullRequest: 32 } : s));
  const tiles = build({}, list).split('<nav>')[0];
  assert.match(tiles, /3 waits on you/);
  assert.equal(tiles.match(/#32\b/g)?.length, 1);
});
