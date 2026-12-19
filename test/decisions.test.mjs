import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDecisions } from '../plugins/devkit/scripts/decisions.mjs';

// `decisions.mjs build`: a session writes each decision's words and drawings; the script lays out the page from templates/decisions.html.

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'devkit', 'scripts', 'decisions.mjs');
const made = [];
process.on('exit', () => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const draw = (label, x = 10) => ({ label, shapes: `<rect class="f" x="${x}" y="10" width="60" height="40"/>` });
const option = (name, x) => ({ name, gain: `${name} gains.`, cost: `${name} costs.`, drawing: draw(`${name} drawn`, x) });

function decisions(over = {}) {
  return {
    title: 'Portal: two decisions',
    decisions: [
      { question: 'How does a member sign in?', context: 'Passwords get forgotten.', pick: 'A', why: 'Most sign-ins start with a reset.', options: [option('A link by email', 10), option('Keep passwords', 20)] },
      { question: 'Where does the report go?', context: 'Read once a month.', pick: 'B', why: 'The treasurer asked.', options: [option('A page', 30), option('A mail', 40), option('Both', 50)] },
    ],
    ...over,
  };
}
const build = (over) => buildDecisions(decisions(over));

test('a page of decisions from its file: the template\'s styles, script and capabilities, its sample mark off, titled', () => {
  const html = build();
  assert.doesNotMatch(html, /data-template/);
  assert.match(html, /<title>Portal: two decisions<\/title>/);
  assert.match(html, /<h1>Portal: two decisions<\/h1>/);
  assert.match(html, /<script type="application\/json" id="capabilities">\{ "db": \{ "rules": \[\{ "path": "picks"/);
  assert.match(html, /'Pick ' \+/, 'the script that adds the Pick buttons is kept');
  assert.match(html, /<div class="bar" id="bar">[\s\S]*Take all my picks[\s\S]*Send to Claude/);
  assert.doesNotMatch(html, /<!--/);
});

test('each decision is a numbered card, its options lettered and drawn, its pick marked and its reason said', () => {
  const html = build();
  const cards = html.split('<div class="card">').slice(1);
  assert.equal(cards.length, 2);
  assert.match(cards[0], /^\n<p><span class="num">1<\/span><span class="q">How does a member sign in\?<\/span><\/p>\n<p class="soft">Passwords get forgotten\.<\/p>/);
  assert.match(cards[0], /<div class="opt rec"><b>A · A link by email <span class="tag">my pick<\/span><\/b>\n<svg viewBox="0 0 220 70" role="img" aria-label="A link by email drawn"><rect/);
  assert.match(cards[0], /<p class="gain">A link by email gains\.<\/p>\n<p class="cost">A link by email costs\.<\/p><\/div>/);
  assert.match(cards[0], /<div class="opt"><b>B · Keep passwords<\/b>/);
  assert.match(cards[0], /<p class="why">Why A: Most sign-ins start with a reset\.<\/p>/);
  assert.match(cards[1], /<span class="num">2<\/span>/);
  assert.deepEqual([...cards[1].matchAll(/<div class="opt( rec)?"><b>([A-D]) · /g)].map((m) => m[2] + (m[1] ? '*' : '')), ['A', 'B*', 'C']);
});

test('the words are text, with `code` set as code', () => {
  const html = build({ decisions: [{ ...decisions().decisions[0], context: 'Run `npm test` <now> & then.' }] });
  assert.match(html, /<p class="soft">Run <code>npm test<\/code> &lt;now&gt; &amp; then\.<\/p>/);
});

test('it refuses, naming the card: no decisions, a question with no "?", fewer than two or more than four options, a pick that is not one, no reason', () => {
  const one = (over) => ({ decisions: [{ ...decisions().decisions[0], ...over }] });
  assert.throws(() => build({ decisions: [] }), /no decisions/);
  assert.throws(() => build({ decisions: [null] }), /card 1 is not a decision/);
  assert.throws(() => build(one({ question: 'How does a member sign in' })), /card 1's question does not end with "\?"/);
  assert.throws(() => build(one({ options: [option('Only', 10)] })), /card 1 has 1 option: two to four/);
  assert.throws(() => build(one({ options: [1, 2, 3, 4, 5].map((i) => option(`O${i}`, i * 10)) })), /card 1 has 5 options: two to four/);
  assert.throws(() => build(one({ pick: 'C' })), /card 1's pick "C" is not one of A, B/);
  assert.throws(() => build(one({ why: '' })), /card 1 says no reason for its pick/);
});

test('it refuses an option with no name or no drawing, or a drawing that carries a script', () => {
  const opts = (second) => ({ decisions: [{ ...decisions().decisions[0], options: [option('A link', 10), second] }] });
  assert.throws(() => build(opts({ ...option('', 20) })), /card 1's option B has no name/);
  assert.throws(() => build(opts({ ...option('Keep', 20), drawing: undefined })), /card 1's option B has no drawing/);
  assert.throws(() => build(opts({ ...option('Keep', 20), drawing: { label: 'x', shapes: '<script>go()</script>' } })), /card 1's option B's drawing .*shapes only/);
});

test('build on the command line writes the page beside its file, or to --out, and refuses a bad file in one line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devkit decisions '));
  made.push(dir);
  const file = join(dir, 'decisions.json');
  writeFileSync(file, JSON.stringify(decisions()));
  const r = spawnSync(process.execPath, [SCRIPT, 'build', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dir, 'decisions.html')));
  assert.match(r.stdout, /2 decisions/);
  const out = join(dir, 'page.html');
  assert.equal(spawnSync(process.execPath, [SCRIPT, 'build', file, '--out', out], { encoding: 'utf8' }).status, 0);
  assert.match(readFileSync(out, 'utf8'), /<h1>Portal: two decisions<\/h1>/);
  writeFileSync(file, JSON.stringify(decisions({ decisions: [] })));
  for (const args of [['build'], ['build', join(dir, 'none.json')], ['build', file], ['nothing']]) {
    const bad = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    assert.equal(bad.status, 1, args.join(' '));
    assert.doesNotMatch(bad.stderr, /\n\s+at /);
  }
});
