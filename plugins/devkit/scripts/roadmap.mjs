#!/usr/bin/env node
// Where a project's roadmap is: one private artifact page in Jason's Claude
// account, its address kept in the toolkit's data folder, so no project
// carries a commit for it. The release manager reads it when it plans a
// release and updates the page when a piece is finished and when a release ships.
// `check` reads a page a session wrote from templates/roadmap.html and names
// every way it has left the form; it changes nothing.
// Usage: node roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>
//        node roadmap.mjs check <file>

import { readFileSync } from 'node:fs';
import { addressCli, addressFile, readAddress, setAddress } from './lib/address.mjs';
import { isMain } from './lib/main.mjs';

const FOLDER = 'roadmaps';
const USAGE = 'Usage: roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>, or roadmap.mjs check <file>';

/** The file that holds a repo's roadmap address: `<dataDir>/roadmaps/<owner>__<name>.json`. */
export const roadmapFile = (dataDir, repo) => addressFile(dataDir, repo, FOLDER);

/** The roadmap's address, or null when the project has none. */
export const readRoadmap = (dataDir, repo) => readAddress(dataDir, repo, FOLDER);

/** Record the roadmap's address. */
export const setRoadmap = (dataDir, repo, url) => setAddress(dataDir, repo, FOLDER, url, 'roadmap');

/** The numbered items of a page: each one's number and its markup, up to the next item's number. */
function itemsOf(html) {
  const marks = [...html.matchAll(/<span class="num">\s*(\d+)\s*<\/span>/g)];
  return marks.map((mark, i) => ({
    n: Number(mark[1]),
    at: mark.index,
    text: html.slice(mark.index, marks[i + 1]?.index ?? html.length),
  }));
}

/**
 * Every way a roadmap page has left the form of templates/roadmap.html, one
 * plain line each; none when it keeps it. Comments are not content.
 * @param {string} source the page's HTML
 * @returns {string[]}
 */
export function checkPage(source) {
  const html = source.replace(/<!--[\s\S]*?-->/g, '');
  const faults = [];
  if (/<html\b[^>]*\bdata-template\b/i.test(html)) {
    faults.push("the page still carries the template's sample mark: replace every sample word, then take data-template off <html>");
  }
  // The tiles are the divs between the status block's opening and whatever follows it: the links, the card or a group.
  const tiles = /<div class="status">([\s\S]*?)(?=<nav\b|<div class="card">|<h2\b|$)/.exec(html);
  if ((tiles?.[1].match(/<div\b/g) ?? []).length < 3) {
    faults.push('the status tiles are fewer than three: what is live, what is open, what waits on Jason');
  }
  if (!/<div class="card">/.test(html)) faults.push('there is no card for the release just shipped');
  if (/<pre\b/i.test(html)) faults.push('a <pre> block: draw it as an inline SVG, never ASCII art');
  if (/<(?:img|image)\b/i.test(html)) faults.push('a picture file (<img> or <image>): a drawing is an inline SVG of shapes');

  const items = itemsOf(html);
  // With nothing open a page has no item lists at all; a list without numbers has lost the form.
  if (!items.length && /<ol class="n">|<li\b/.test(html)) faults.push('the page has no numbered items');
  for (const { n, text } of items) {
    const svg = /<svg\b[^>]*>/.exec(text);
    if (!svg) faults.push(`item ${n} has no drawing`);
    else if (!/\baria-label="[^"]*[^"\s][^"]*"/.test(svg[0])) faults.push(`item ${n}'s drawing has no aria-label saying what it shows`);
    if (!/<span class="t">\s*[^<\s]/.test(text)) faults.push(`item ${n} has no title`);
  }
  const numbers = items.map((i) => i.n);
  if (numbers.some((n, i) => n !== i + 1)) {
    faults.push(`the numbers do not run 1 to ${numbers.length} in order: ${numbers.join(', ')}`);
  }

  const groups = [...html.matchAll(/<h2\b[^>]*>/g)];
  const last = groups[groups.length - 1];
  if (!last || !/\bid="next"/.test(last[0])) {
    faults.push('the last group is not the proposal for the next release (an h2 with id="next")');
  } else if (items.length && !items.some((i) => i.at > last.index)) {
    faults.push('the proposal has no numbered steps');
  }
  return faults;
}

/** The `check <file>` command: says the page keeps the form, or throws every fault, one per line. */
function checkCli(file) {
  if (!file) throw new Error(`Name the page: roadmap.mjs check <file>. ${USAGE}`);
  let html;
  try {
    html = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err.code ?? err.message}`);
  }
  const faults = checkPage(html);
  if (faults.length) throw new Error(faults.join('\n'));
  const count = itemsOf(html.replace(/<!--[\s\S]*?-->/g, '')).length;
  console.log(count ? `The page keeps the form: ${count} items, numbered 1 to ${count}.` : 'The page keeps the form: nothing is open.');
}

if (isMain(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    if (argv[0] === 'check') checkCli(argv[1]);
    else addressCli(argv, { folder: FOLDER, what: 'roadmap', usage: USAGE });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
