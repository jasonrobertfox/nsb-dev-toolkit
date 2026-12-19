import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The page of decisions: templates/decisions.html keeps the working parts a session fills with its own words.

const text = readFileSync(fileURLToPath(new URL('../plugins/devkit/templates/decisions.html', import.meta.url)), 'utf8');
const markup = text.replace(/<script\b[\s\S]*?<\/script>/g, '');
const script = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');

test('the template carries its sample mark, both color schemes and the drawing kit', () => {
  assert.match(text, /<html lang="en" data-template="sample">/);
  assert.match(text, /prefers-color-scheme: dark/);
  for (const name of ['f', 'f2', 'h', 'k', 'a', 'c', 'd', 'e', 'x', 'xs', 'xh']) {
    assert.match(text, new RegExp(`^\\.${name} \\{`, 'm'), `the drawing kit lacks .${name}`);
  }
  assert.match(text, /<title>[^<]+<\/title>\s*<meta name="claude:search" content="[^"]+">/);
});

test('numbered cards, each with a question and lettered options, every option drawn, one recommended', () => {
  const cards = markup.split('<div class="card">').slice(1).filter((c) => /<span class="num">/.test(c));
  assert.ok(cards.length >= 2, 'at least two sample cards');
  cards.forEach((card, i) => {
    assert.match(card, new RegExp(`<span class="num">${i + 1}</span><span class="q">[^<]+</span>`), `card ${i + 1}'s number and question`);
    const options = [...card.matchAll(/<div class="opt( rec)?"><b>([A-D]) · /g)];
    assert.ok(options.length >= 2, `card ${i + 1} has two options or more`);
    assert.deepEqual(options.map((o) => o[2]), 'ABCD'.slice(0, options.length).split(''), `card ${i + 1}'s options are lettered in order`);
    assert.equal(options.filter((o) => o[1]).length, 1, `card ${i + 1} marks one option recommended`);
    assert.equal((card.match(/<svg\b[^>]*viewBox="0 0 220 70" role="img" aria-label="[^"]+"/g) ?? []).length, options.length, `each of card ${i + 1}'s options is drawn`);
    assert.match(card, /<p class="why">/, `card ${i + 1} says why`);
  });
});

test('a Pick button per option and a note per card, made by the script', () => {
  assert.match(script, /'Pick ' \+/);
  assert.match(script, /createElement\('button'\)/);
  assert.match(script, /createElement\('textarea'\)/);
});

test('the bar: the picks line, Take all my picks and Send to Claude', () => {
  assert.match(markup, /<div class="bar" id="bar">[\s\S]*id="line"[\s\S]*id="mine">Take all my picks<\/button>[\s\S]*id="send"[^>]*>Send to Claude<\/button>/);
});

test('picks and notes are kept in the page\'s database under picks/<n>, as the page declares', () => {
  const declared = JSON.parse(/<script type="application\/json" id="capabilities">([\s\S]*?)<\/script>/.exec(text)[1]);
  assert.deepEqual(declared, { db: { rules: [{ path: 'picks', read: 'view', write: 'admin' }] }, comments: {} });
  assert.match(script, /\.doc\('picks\/' \+/);
  assert.match(script, /collection\('picks'\)/);
});

test('Send to Claude sends the answer through the comments capability, and copies it where sending is not offered', () => {
  assert.match(script, /canSendToClaude\(\)/);
  assert.match(script, /anchorFor\(/);
  assert.match(script, /sendToClaude\(\{ anchor, text \}\)/);
  assert.match(script, /navigator\.clipboard\.writeText/);
  assert.match(script, /'Decisions: ' \+/);
});

test('the template names no project', () => {
  assert.doesNotMatch(text, /japanese|carpentry|timber|joinery|nsb|jasonrobertfox|devkit/i);
});
