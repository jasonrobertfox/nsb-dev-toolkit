#!/usr/bin/env node
// Where a project's roadmap is: one private artifact page in Jason's Claude
// account, its address kept in the toolkit's data folder, so no project
// carries a commit for it. The Architect keeps it, numbered by issue.
// `status` gives each open issue's status for the page's chips, from the
// board, the issues' labels and the open pull requests. `check` reads a page
// a session wrote from templates/roadmap.html and names every way it has left
// the form; it changes nothing. `build` writes the page from a session's items
// file (each item's words and drawing) and each open issue's status, in that form.
// Usage: node roadmap.mjs show|set <address> --cwd <projectDir> --data <dir>
//        node roadmap.mjs status [--json] --cwd <projectDir> --data <dir>
//        node roadmap.mjs build <items.json> [--out <file>] --cwd <projectDir> --data <dir>
//        node roadmap.mjs check <file>

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addressCli, addressFile, readAddress, setAddress } from './lib/address.mjs';
import { isMain } from './lib/main.mjs';
import { escapeHtml, fillTemplate, lineOf, outFile, readJson, svgOf, words } from './lib/page.mjs';
import { projectSettings } from './lib/project.mjs';
import { run } from './lib/run.mjs';
import { readWork } from './lib/work.mjs';
import { classificationOf } from './labels.mjs';
import { reportedIssues } from './release-notes.mjs';

const FOLDER = 'roadmaps';
const USAGE = 'Usage: roadmap.mjs show|set <address>|status [--json]|build <items.json> [--out <file>] --cwd <projectDir> --data <dir>, '
  + 'or roadmap.mjs check <file>';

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
  else for (const issue of list) console.log(statusLine(issue));
}

/** Keep gaps next to their issue and independent of its workflow status. */
export function statusLine(issue) {
  const { number, status, pullRequest, type, area, classificationProblems, title } = issue;
  const details = [type && `type:${type}`, area && `area:${area}`, ...classificationProblems].filter(Boolean);
  return `#${number}  ${status}${pullRequest ? ` (pull request #${pullRequest})` : ''}  ${details.join(' · ')}  ${title}`;
}

/** The file that holds a repo's roadmap address: `<dataDir>/roadmaps/<owner>__<name>.json`. */
export const roadmapFile = (dataDir, repo) => addressFile(dataDir, repo, FOLDER);

/** The roadmap's address, or null when the project has none. */
export const readRoadmap = (dataDir, repo) => readAddress(dataDir, repo, FOLDER);

/** Record the roadmap's address. */
export const setRoadmap = (dataDir, repo, url) => setAddress(dataDir, repo, FOLDER, url, 'roadmap');

/** The status chips a page's items carry, by the status `status` gives. */
export const CHIPS = Object.freeze({
  building: 'st-building', 'waiting on you': 'st-waiting', merged: 'st-merged', stale: 'st-stale', 'not started': 'st-not-started',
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
 * entries), its labels and the open pull requests: `merged` (labelled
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
 *   type: string | null, area: string | null, classificationProblems: string[],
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
    if (has.has('finished')) status = 'merged';
    else if (has.has('to-look')) status = 'waiting on you';
    else if (onBoard.has(number)) status = 'building';
    else if (has.has('building')) status = 'stale';
    const pr = status === 'waiting on you' ? prOf(number) : null;
    return {
      ...classificationOf(labels ?? []), number, title, url, status, chip: CHIPS[status], pullRequest: pr?.number ?? null,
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
    faults.push('the last group is not the proposal for the next release (an h2 with id="next"), alone or followed by the merged one (id="done")');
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
    const merged = chip === 'st-merged';
    if (merged && !inDone(at)) faults.push(`merged item #${n} is not in the merged group after the proposal`);
    if (!merged && inDone(at)) faults.push(`item #${n} in the merged group is not merged`);
    const tick = /<input\b[^>]*\bclass="tick"[^>]*>/.exec(text)?.[0];
    if (!merged && !tick) faults.push(`open item #${n} has no tick (<input type="checkbox" class="tick" data-issue="${n}">)`);
    const ticked = tick ? /\bdata-issue="(\d+)"/.exec(tick)?.[1] : null;
    if (tick && ticked !== String(n)) faults.push(`item #${n}'s tick names #${ticked ?? '?'}`);
  }
  if (/\bclass="tick"/.test(html) && !/<div class="sendbar"/.test(html)) faults.push('the page has ticks but no send bar (<div class="sendbar">)');

  if (next && idOf(next) === 'next' && items.some((i) => !/st-merged/.test(i.text))) {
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

/** The template a page is built from. */
const TEMPLATE_FILE = fileURLToPath(new URL('../templates/roadmap.html', import.meta.url));

/** A tag's class: "large" is big, "ready to build" is go, "waits on you" is you; any other is plain. */
const TAG_CLASSES = { large: 'big', 'ready to build': 'go', 'waits on you': 'you' };

/** A chip's words: the status, and the pull request for one waiting on Jason. */
const chipWords = (s) => (s.status === 'waiting on you' && s.pullRequest ? `waiting on you · PR #${s.pullRequest}` : s.status);

/** Numbers as words: "#15", "#15 and #18", "#1, #2 and #3". */
function numbers(list) {
  const named = list.map((n) => `#${n}`);
  return named.length < 2 ? named.join('') : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`;
}

/**
 * Labels place the work. The items file can supply order and descriptions
 * for known areas. New or unclassified work must still get a heading.
 * @param {{ issue: number }[]} items
 * @param {{ id: string, name: string, about?: string }[]} groups
 * @param {Map<number, { status: string, area: string | null }>} statuses
 * @returns {{ id: string, name: string, about: string, items: object[] }[]}
 */
export function groupItems(items, groups, statuses) {
  const byArea = new Map();
  for (const group of groups) {
    const key = group.name.trim().toLowerCase();
    if (!byArea.has(key)) byArea.set(key, { ...group, about: group.about ?? '', items: [] });
  }
  for (const item of items) {
    const { status, area } = statuses.get(item.issue);
    if (status === 'merged') continue;
    const key = area?.toLowerCase() ?? null;
    if (!byArea.has(key)) byArea.set(key, { id: `area-${item.issue}`, about: '', items: [] });
    const group = byArea.get(key);
    if (!group.items.length) group.name = area ?? 'Unclassified';
    group.items.push(item);
  }
  return [...byArea.values()].filter((group) => group.items.length);
}

/** Every way an items file does not fit the open issues, one line each. */
function itemFaults(input, byNumber) {
  const faults = [];
  const items = Array.isArray(input.items) ? input.items : [];
  const seen = new Map();
  const drawn = new Map();
  for (const item of items) {
    const n = item.issue;
    if (!Number.isInteger(n)) {
      faults.push(`an item's issue is not a number: ${JSON.stringify(n)}`);
      continue;
    }
    const lead = byNumber.get(n);
    if (item.with !== undefined && !(Array.isArray(item.with) && item.with.every(Number.isInteger))) {
      faults.push(`#${n}'s with must be a list of issue numbers`);
      continue;
    }
    if (item.tags !== undefined && !(Array.isArray(item.tags) && item.tags.every((t) => typeof t === 'string'))) faults.push(`#${n}'s tags must be a list of words`);
    for (const m of [n, ...(item.with ?? [])]) {
      const linked = byNumber.get(m);
      if (!linked) faults.push(`#${m} is not an open issue`);
      else if (lead && (lead.area !== linked.area || lead.type !== linked.type || lead.status !== linked.status)) {
        faults.push(`#${m} differs from #${n} in area, type or status: give it its own item`);
      }
      if (seen.has(m)) faults.push(`#${m} is on the page twice: on #${seen.get(m)}'s item and on #${n}'s`);
      else seen.set(m, n);
    }
    const { fault } = svgOf(item.drawing, '0 0 120 80', `#${n}`);
    if (fault) faults.push(fault);
    else {
      const shapes = item.drawing.shapes.trim();
      if (drawn.has(shapes)) faults.push(`#${n}'s drawing is the same as #${drawn.get(shapes)}'s: each item has its own`);
      else drawn.set(shapes, n);
    }
  }
  for (const n of byNumber.keys()) if (!seen.has(n)) faults.push(`#${n} is open but on no item: put it on its own item, or with the item it goes with`);
  return faults;
}

/** One item's <li>: its tick while open, its number, its drawing, its title, chip, links, tags, words and question. */
function itemHtml(item, s, issueUrl) {
  const n = item.issue;
  const merged = s.status === 'merged';
  const tick = merged ? '' : `<input type="checkbox" class="tick" data-issue="${n}" aria-label="Tick #${n}">`;
  const also = (item.with ?? []).map((m) => `<a href="${escapeHtml(issueUrl(m))}">#${m}</a>`);
  const ref = `<span class="ref"><a href="${escapeHtml(s.url || issueUrl(n))}">issue</a>${also.length ? `, with ${also.join(', ')}` : ''}</span>`;
  const classified = [s.type ?? 'Missing type'];
  if (merged) classified.push(s.area ?? 'Unclassified');
  const tags = [...new Set([...classified, ...(item.tags ?? [])])].map((t) => ` <span class="tag${TAG_CLASSES[t] ? ` ${TAG_CLASSES[t]}` : ''}">${escapeHtml(t)}</span>`).join('');
  return `<li>${tick}<span class="num">#${n}</span>
<div class="pic">${svgOf(item.drawing, '0 0 120 80', `#${n}`).svg}</div>
<div class="body"><span class="t">${words(item.title ?? s.title)}</span> <span class="st ${s.chip}">${escapeHtml(chipWords(s))}</span> ${ref}${tags}
${item.about ? `<p>${words(item.about)}</p>` : ''}${item.question ? `\n<p class="q">First question: ${words(item.question)}</p>` : ''}</div></li>`;
}

/** Count open issues, including those sharing a row. Merged work has its own section. */
function typeSummary(statuses) {
  const counts = new Map();
  for (const { type, status } of statuses) {
    if (status === 'merged') continue;
    const key = type ?? 'Missing type';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const parts = [...counts].map(([name, count]) => `${escapeHtml(name)} (${count})`);
  return parts.length ? `<p class="soft">By type · ${parts.join(' · ')}</p>` : '';
}

/** The status tiles include every issue, even when several share one chip. */
function tilesHtml(input, statuses) {
  const of = (status) => statuses.filter((s) => s.status === status).map((s) => s.number);
  const building = of('building');
  const stale = of('stale');
  const waiting = statuses.filter((s) => s.status === 'waiting on you');
  const notStarted = of('not started');
  const live = input.live
    ? `<div><b>${escapeHtml(input.live.version)}</b><span>${words(input.live.note ?? 'live')}</span></div>`
    : '<div><b>No release yet</b><span>nothing is live</span></div>';
  const prs = [...new Set(waiting.filter((s) => s.pullRequest).map((s) => `#${s.pullRequest}`))];
  const waitingWords = waiting.length
    ? `${numbers(waiting.map((s) => s.number))}${prs.length ? `, ${prs.length > 1 ? 'their pull requests' : waiting.length > 1 ? 'pull request' : 'its pull request'} ${prs.join(', ')} open` : ''}`
    : 'none';
  const buildingWords = [building.length ? numbers(building) : '', stale.length ? `with ${stale.length} stale: ${numbers(stale)}` : '']
    .filter(Boolean).join(', ') || 'none';
  const notStartedWords = `${notStarted.length ? numbers(notStarted) : 'none'}${input.byHand ? `; by hand: ${words(input.byHand)}` : ''}`;
  return [
    live,
    `<div><b>${building.length} building</b><span>${buildingWords}</span></div>`,
    `<div><b>${waiting.length} waits on you</b><span>${waitingWords}</span></div>`,
    `<div><b>${notStarted.length} not started</b><span>${notStartedWords}</span></div>`,
  ].join('\n');
}

/** The release card: what went out, what was checked and not, the way back, what is Jason's by hand; a line with nothing to say left out. */
function cardHtml(release) {
  if (!release) return '<div class="card"><p>No release yet.</p></div>';
  const went = release.went
    ? `${words(release.went)}${release.notes ? ` The <a href="${escapeHtml(release.notes)}">release notes</a> list it all.` : ''}` : '';
  const lines = [['What went out.', went], ['Checked after the ship.', words(release.checked)], ['Not checked.', words(release.notChecked)],
    ['The way back.', words(release.wayBack)], ['Yours by hand.', words(release.byHand)]];
  return `<div class="card">\n${lines.filter(([, text]) => text).map(([head, text]) => `<p><span class="t">${head}</span> ${text}</p>`).join('\n')}\n</div>`;
}

/**
 * A roadmap page in the form of templates/roadmap.html, from a session's
 * items file and each open issue's status (`statusesOf`). The session writes
 * each item's words and drawing; this lays out the rest: the byline, title
 * and lead, the tiles, the group links, the release card, the groups, each
 * item's number, chip, links and tick, the proposal lettered A, B, C, the
 * merged group and the send bar. Throws every way the items do not fit the
 * open issues, or the page leaves the form, one per line.
 * @param {object} input the items file: project, byline, live, release, groups, items, proposal, byHand
 * @param {ReturnType<typeof statusesOf>} statuses
 * @param {{ repo: string, template?: string }} opts
 * @returns {string} the page's HTML
 */
export function buildRoadmap(input, statuses, { repo, template = readFileSync(TEMPLATE_FILE, 'utf8') }) {
  const byNumber = new Map(statuses.map((s) => [s.number, s]));
  const faults = itemFaults(input, byNumber);
  if (faults.length) throw new Error(faults.join('\n'));
  const issueUrl = (n) => byNumber.get(n)?.url ?? `https://github.com/${repo}/issues/${n}`;
  const items = input.items ?? [];
  const groups = groupItems(items, input.groups ?? [], byNumber);
  const merged = items.filter((i) => byNumber.get(i.issue).status === 'merged');
  const list = (its) => `<ol class="n">\n${its.map((i) => itemHtml(i, byNumber.get(i.issue), issueUrl)).join('\n\n')}\n</ol>`;
  const steps = input.proposal?.steps ?? [];
  const proposal = [
    `<h2 id="next">A proposal for ${escapeHtml(input.proposal?.version ?? 'the next release')}</h2>`,
    ...(groups.length && steps.length
      ? ['<p class="soft">My suggestion, yours to reorder: it puts first what unblocks the most for the least of your time.</p>',
        `<ol class="plan">\n${steps.map((s, i) => `<li><span class="step">${String.fromCharCode(65 + i)}</span> ${words(s)}</li>`).join('\n')}\n</ol>`,
        ...(input.proposal.later ? [`<p class="soft">${words(input.proposal.later)}</p>`] : [])]
      : ['<p class="soft">Nothing is waiting.</p>']),
  ];
  const live = input.live?.version;
  const main = [
    `<p class="soft">${escapeHtml(input.project)} · ${words(input.byline ?? '')}</p>`,
    `<h1>Outstanding work${live ? ` after ${escapeHtml(live)}` : ''}</h1>`,
    lineOf(template, '<p>Everything left'),
    '',
    `<div class="status">\n${tilesHtml(input, statuses)}\n</div>`,
    '',
    `<nav>\n${[...groups.map((g) => `<a href="#${escapeHtml(g.id)}">${escapeHtml(g.name)}</a>`), '<a href="#next">Next release</a>',
      ...(merged.length ? ['<a href="#done">Merged</a>'] : [])].join('\n')}\n</nav>`,
    '',
    typeSummary(statuses),
    cardHtml(input.release),
    ...groups.flatMap((g) => ['', `<h2 id="${escapeHtml(g.id)}">${escapeHtml(g.name)}</h2>`, ...(g.about ? [`<p class="soft">${words(g.about)}</p>`] : []), list(g.items)]),
    '',
    ...proposal,
    ...(merged.length ? ['', '<h2 id="done">Merged, shipping next</h2>', list(merged)] : []),
    '',
    lineOf(template, '<div class="sendbar"'),
  ].join('\n');
  const html = fillTemplate(template, { title: `${input.project} roadmap`, main });
  const left = checkPage(html);
  if (left.length) throw new Error(left.join('\n'));
  return html;
}

/** The `build <items.json> [--out <file>]` command: writes the page and says where, with what it holds. */
function buildCli(argv) {
  const at = (flag) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const file = argv[0];
  const input = readJson(file, 'items file', USAGE);
  const data = at('--data');
  if (!data || data.startsWith('--')) throw new Error(`--data is required. ${USAGE}`);
  const projectDir = at('--cwd') ?? process.cwd();
  const top = topOf(projectDir, run);
  const { repo } = projectSettings(top, run).settings;
  const html = buildRoadmap(input, statusesOf(repo, readWork(data, repo)), { repo });
  const out = outFile(file, at('--out'));
  writeFileSync(out, html);
  const items = input.items?.length ?? 0;
  console.log(`Built ${out}: ${items} items. It keeps the form; publish it with the page's slug.`);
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
  const open = items.filter((i) => !/st-merged/.test(i.text)).length;
  console.log(items.length ? `The page keeps the form: ${items.length} items, ${open} of them open.` : 'The page keeps the form: nothing is open.');
}

if (isMain(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    if (argv[0] === 'check') checkCli(argv[1]);
    else if (argv[0] === 'status') statusCli(argv.slice(1));
    else if (argv[0] === 'build') buildCli(argv.slice(1));
    else addressCli(argv, { folder: FOLDER, what: 'roadmap', usage: USAGE });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
