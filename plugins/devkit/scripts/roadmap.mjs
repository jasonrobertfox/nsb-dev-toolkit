#!/usr/bin/env node
// Where a project's roadmap is: one private artifact page in Jason's Claude
// account, its address kept in the toolkit's data folder, so no project
// carries a commit for it. The Architect keeps it, numbered by issue.
// `status` gives each open issue's status for the page's chips, from the
// board, the issues' labels and the open pull requests. `check` reads a page
// a session wrote from templates/roadmap.html and names every way it has left
// the form; it changes nothing.
// Usage: node roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>
//        node roadmap.mjs status [--json] --cwd <projectDir> --data <dir>
//        node roadmap.mjs check <file>

import { readFileSync } from 'node:fs';
import { addressCli, addressFile, readAddress, setAddress } from './lib/address.mjs';
import { isMain } from './lib/main.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { readWork } from './lib/work.mjs';
import { reportedIssues } from './release-notes.mjs';

const FOLDER = 'roadmaps';
const USAGE = 'Usage: roadmap.mjs show|set <address>|status [--json] --cwd <projectDir> --data <dir>, or roadmap.mjs check <file>';

/** The `status [--json]` command: one line per open issue, or the list as JSON. */
function statusCli(argv) {
  const at = (flag) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const data = at('--data');
  if (!data || data.startsWith('--')) throw new Error(`--data is required. ${USAGE}`);
  const list = issueStatuses(at('--cwd') ?? process.cwd(), data);
  if (argv.includes('--json')) console.log(JSON.stringify(list, null, 2));
  else for (const i of list) console.log(`#${i.number}  ${i.status}${i.pullRequest ? ` (pull request #${i.pullRequest})` : ''}  ${i.title}`);
}

/** The file that holds a repo's roadmap address: `<dataDir>/roadmaps/<owner>__<name>.json`. */
export const roadmapFile = (dataDir, repo) => addressFile(dataDir, repo, FOLDER);

/** The roadmap's address, or null when the project has none. */
export const readRoadmap = (dataDir, repo) => readAddress(dataDir, repo, FOLDER);

/** Record the roadmap's address. */
export const setRoadmap = (dataDir, repo, url) => setAddress(dataDir, repo, FOLDER, url, 'roadmap');

/** The status chips a page's items carry, by the status `status` gives. */
export const CHIPS = Object.freeze({
  building: 'st-building', 'waiting on you': 'st-waiting', finished: 'st-finished', stale: 'st-stale', 'not started': 'st-not-started',
});

/** The most open issues read at once; gh stops there without saying so. */
export const ISSUE_LIMIT = 500;

/**
 * Each open issue's status, read for the project at `projectDir` against its
 * board in `dataDir`. See `statusesOf`.
 * @param {string} projectDir
 * @param {string} dataDir
 * @param {import('./lib/run.mjs').Exec} [exec]
 */
export function issueStatuses(projectDir, dataDir, exec = run) {
  const { repo } = projectSettings(topOf(projectDir, exec), exec).settings;
  return statusesOf(repo, readWork(dataDir, repo), exec);
}

/**
 * Each open issue of `repo` and its status, from `board` (the board's
 * entries), its labels and the open pull requests: `finished` (labelled
 * finished: on develop, shipping next), `waiting on you` (labelled to-look,
 * with its pull request's number where one reports it or is its branch),
 * `building` (on the board), `stale` (labelled building with no board entry),
 * `not started` (anything else). One waiting on you with a pull request
 * carries whether it is a draft and its checks: `passing`, `failing`,
 * `pending`, or null for none. The one status logic: the roadmap page, the
 * dashboard and the side panel all read it.
 * @param {string} repo
 * @param {{ issues: number[] }[]} board
 * @param {import('./lib/run.mjs').Exec} [exec]
 * @returns {{ number: number, title: string, url: string, status: string, chip: string, pullRequest: number | null,
 *   draft: boolean | null, checks: 'passing' | 'failing' | 'pending' | null }[]}
 */
export function statusesOf(repo, board, exec = run) {
  const onBoard = new Set(board.flatMap((e) => e.issues));
  let issues;
  let prs;
  try {
    issues = JSON.parse(exec('gh', ['issue', 'list', '--repo', repo, '--state', 'open', '--limit', String(ISSUE_LIMIT), '--json', 'number,title,labels,url']) || '[]');
    prs = JSON.parse(exec('gh', ['pr', 'list', '--repo', repo, '--state', 'open', '--json', 'number,headRefName,body,isDraft,statusCheckRollup']) || '[]');
  } catch (err) {
    throw new Error(`could not read the open issues and pull requests of ${repo}: ${err.message.split('\n')[0]}`);
  }
  const prOf = (n) => prs.find((pr) => new RegExp(`^[a-z]+/${n}-`).test(pr.headRefName ?? '') || reportedIssues(pr.body ?? '').includes(n)) ?? null;
  return issues.map(({ number, title, labels, url }) => {
    const has = new Set((labels ?? []).map((l) => l.name));
    let status = 'not started';
    if (has.has('finished')) status = 'finished';
    else if (has.has('to-look')) status = 'waiting on you';
    else if (onBoard.has(number)) status = 'building';
    else if (has.has('building')) status = 'stale';
    const pr = status === 'waiting on you' ? prOf(number) : null;
    return {
      number, title, url, status, chip: CHIPS[status], pullRequest: pr?.number ?? null,
      draft: pr === null ? null : Boolean(pr.isDraft), checks: pr === null ? null : checksOf(pr.statusCheckRollup),
    };
  });
}

/** A pull request's checks in a word: failing when any failed, pending while any runs, passing, or null for none. */
function checksOf(rollup) {
  const checks = Array.isArray(rollup) ? rollup : [];
  if (!checks.length) return null;
  const said = checks.map((c) => String(c.conclusion || c.state || c.status || '').toUpperCase());
  if (said.some((w) => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(w))) return 'failing';
  if (said.some((w) => !['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(w))) return 'pending';
  return 'passing';
}

/** The top of the checkout holding `dir`, or `dir` itself outside one. */
function topOf(dir, exec) {
  try {
    return exec('git', ['rev-parse', '--show-toplevel'], { cwd: dir });
  } catch {
    return dir;
  }
}

/** The numbered items of a page: each one's number as written and its markup, up to the next item's number. */
function itemsOf(html) {
  const marks = [...html.matchAll(/<span class="num">\s*([^<]*?)\s*<\/span>/g)];
  return marks.map((mark, i) => {
    // An item's markup runs from the start of its <li> (its tick comes before its number) to the next item's.
    const from = html.lastIndexOf('<li', mark.index);
    const nextMark = marks[i + 1];
    const to = nextMark ? html.lastIndexOf('<li', nextMark.index) : html.length;
    return { label: mark[1], n: /^#\d+$/.test(mark[1]) ? Number(mark[1].slice(1)) : null, at: mark.index, text: html.slice(from, to) };
  });
}

const STATUS_CLASSES = Object.values(CHIPS);

/**
 * Every way a roadmap page has left the form of templates/roadmap.html, one
 * plain line each; none when it keeps it. Comments and scripts are not content.
 * @param {string} source the page's HTML
 * @returns {string[]}
 */
export function checkPage(source) {
  const html = source.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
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

  const groups = [...html.matchAll(/<h2\b[^>]*>/g)];
  const idOf = (g) => /\bid="([^"]*)"/.exec(g[0])?.[1] ?? '';
  const last = groups.at(-1);
  const done = last && idOf(last) === 'done' ? last : null;
  const next = done ? groups.at(-2) : last;
  if (!next || idOf(next) !== 'next') {
    faults.push('the last group is not the proposal for the next release (an h2 with id="next"), alone or followed by the finished one (id="done")');
  }
  const inDone = (at) => done !== null && at > done.index;
  const inNext = (at) => next !== undefined && idOf(next) === 'next' && at > next.index && !inDone(at);

  const items = itemsOf(html).filter((i) => !inNext(i.at));
  if (!items.length && /<ol class="n">/.test(html)) faults.push('the page has no numbered items');
  const seen = new Set();
  for (const { label, n, at, text } of items) {
    if (n === null) {
      faults.push(`"${label}" is not an issue number: write it #<digits>, the issue's own number`);
      continue;
    }
    if (seen.has(n)) faults.push(`#${n} is on the page twice: an item is numbered by its issue, once`);
    seen.add(n);
    const svg = /<svg\b[^>]*>/.exec(text);
    if (!svg) faults.push(`item #${n} has no drawing`);
    else if (!/\baria-label="[^"]*[^"\s][^"]*"/.test(svg[0])) faults.push(`item #${n}'s drawing has no aria-label saying what it shows`);
    if (!/<span class="t">\s*[^<\s]/.test(text)) faults.push(`item #${n} has no title`);
    const chip = /<span class="st (st-[\w-]+)"/.exec(text)?.[1];
    if (!chip) faults.push(`item #${n} has no status chip (<span class="st st-…">)`);
    else if (!STATUS_CLASSES.includes(chip)) faults.push(`item #${n}'s status chip ${chip} is not one of ${STATUS_CLASSES.join(', ')}`);
    const finished = chip === 'st-finished';
    if (finished && !inDone(at)) faults.push(`finished item #${n} is not in the finished group after the proposal`);
    if (!finished && inDone(at)) faults.push(`item #${n} in the finished group is not finished`);
    const tick = /<input\b[^>]*\bclass="tick"[^>]*>/.exec(text)?.[0];
    if (!finished && !tick) faults.push(`open item #${n} has no tick (<input type="checkbox" class="tick" data-issue="${n}">)`);
    const ticked = tick ? /\bdata-issue="(\d+)"/.exec(tick)?.[1] : null;
    if (tick && ticked !== String(n)) faults.push(`item #${n}'s tick names #${ticked ?? '?'}`);
  }
  if (/\bclass="tick"/.test(html) && !/<div class="sendbar"/.test(html)) faults.push('the page has ticks but no send bar (<div class="sendbar">)');

  if (next && idOf(next) === 'next' && items.some((i) => !/st-finished/.test(i.text))) {
    const proposal = html.slice(next.index, done ? done.index : html.length);
    const steps = [...proposal.matchAll(/<li>\s*<span class="step">([^<]*)<\/span>([\s\S]*?)<\/li>/g)];
    if (!steps.length) faults.push('the proposal has no lettered steps (<span class="step">A</span>)');
    const letters = steps.map((s) => s[1].trim());
    if (letters.some((l, i) => l !== String.fromCharCode(65 + i))) faults.push(`the steps are not lettered A, B, C in order: ${letters.join(', ')}`);
    for (const [, letter, words] of steps) {
      if (!/#\d+/.test(words)) faults.push(`step ${letter.trim()} names no item by its issue number`);
    }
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
  const plain = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const items = itemsOf(plain).filter((i) => /<span class="st /.test(i.text));
  const open = items.filter((i) => !/st-finished/.test(i.text)).length;
  console.log(items.length ? `The page keeps the form: ${items.length} items, ${open} of them open.` : 'The page keeps the form: nothing is open.');
}

if (isMain(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    if (argv[0] === 'check') checkCli(argv[1]);
    else if (argv[0] === 'status') statusCli(argv.slice(1));
    else addressCli(argv, { folder: FOLDER, what: 'roadmap', usage: USAGE });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
