#!/usr/bin/env node
// A page of decisions, built from templates/decisions.html: the session
// writes each decision's question, context, options (name, gain, cost,
// drawing), its pick and why; this lays out the rest: the numbered cards, the
// lettered options with their drawings, the "my pick" tag, and the template's
// own lead, bar, capability declaration and script, which add the Pick
// buttons and notes and send the answer to Claude. It refuses a file that
// leaves the form, naming each fault.
// Usage: node decisions.mjs build <decisions.json> [--out <file>]

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMain } from './lib/main.mjs';
import { escapeHtml, fillTemplate, lineOf, outFile, readJson, svgOf, words } from './lib/page.mjs';

const USAGE = 'Usage: decisions.mjs build <decisions.json> [--out <file>]';
const TEMPLATE_FILE = fileURLToPath(new URL('../templates/decisions.html', import.meta.url));
const LETTERS = 'ABCD';

/** Every way a decisions file leaves the form, one line each. */
function faultsOf(input) {
  const list = Array.isArray(input?.decisions) ? input.decisions : [];
  if (!list.length) return ['the file has no decisions: give at least one under "decisions"'];
  const faults = [];
  if (typeof input.title !== 'string' || !input.title.trim()) faults.push('the page has no title');
  list.forEach((d, i) => {
    const card = `card ${i + 1}`;
    if (typeof d !== 'object' || d === null) {
      faults.push(`${card} is not a decision: give it a question, options, a pick and why`);
      return;
    }
    if (typeof d.question !== 'string' || !/\?\s*$/.test(d.question)) faults.push(`${card}'s question does not end with "?": one decision, asked as a question`);
    const options = Array.isArray(d.options) ? d.options : [];
    if (options.length < 2 || options.length > 4) faults.push(`${card} has ${options.length} option${options.length === 1 ? '' : 's'}: two to four`);
    const letters = LETTERS.slice(0, Math.min(options.length, 4)).split('');
    if (!letters.includes(d.pick)) faults.push(`${card}'s pick "${d.pick ?? ''}" is not one of ${letters.join(', ') || 'its options'}`);
    if (typeof d.why !== 'string' || !d.why.trim()) faults.push(`${card} says no reason for its pick ("why")`);
    options.slice(0, 4).forEach((o, j) => {
      const who = `${card}'s option ${LETTERS[j]}`;
      if (typeof o?.name !== 'string' || !o.name.trim()) faults.push(`${who} has no name`);
      const { fault } = svgOf(o?.drawing, '0 0 220 70', who);
      if (fault) faults.push(fault);
    });
  });
  return faults;
}

/** One decision's card. */
function cardHtml(d, i) {
  const options = d.options.map((o, j) => {
    const letter = LETTERS[j];
    const rec = letter === d.pick;
    return `<div class="opt${rec ? ' rec' : ''}"><b>${letter} · ${words(o.name)}${rec ? ' <span class="tag">my pick</span>' : ''}</b>
${svgOf(o.drawing, '0 0 220 70', '').svg}
${o.gain ? `<p class="gain">${words(o.gain)}</p>\n` : ''}${o.cost ? `<p class="cost">${words(o.cost)}</p>` : ''}</div>`;
  });
  return `<div class="card">
<p><span class="num">${i + 1}</span><span class="q">${words(d.question)}</span></p>
${d.context ? `<p class="soft">${words(d.context)}</p>\n` : ''}<div class="opts">
${options.join('\n')}
</div>
<p class="why">Why ${d.pick}: ${words(d.why)}</p>
</div>`;
}

/**
 * A page of decisions in the form of templates/decisions.html, from a session's decisions file.
 * Throws every way the file leaves the form, one per line.
 * @param {{ title: string, decisions: { question: string, context?: string, pick: string, why: string,
 *   options: { name: string, gain?: string, cost?: string, drawing: { label: string, shapes: string } }[] }[] }} input
 * @param {{ template?: string }} [opts]
 * @returns {string}
 */
export function buildDecisions(input, { template = readFileSync(TEMPLATE_FILE, 'utf8') } = {}) {
  const faults = faultsOf(input);
  if (faults.length) throw new Error(faults.join('\n'));
  const main = [
    `<h1>${escapeHtml(input.title)}</h1>`,
    lineOf(template, '<p class="soft">Each card'),
    '',
    input.decisions.map(cardHtml).join('\n\n'),
    '',
    lineOf(template, '<div class="bar"'),
  ].join('\n');
  return fillTemplate(template, { title: input.title, main });
}

function buildCli(argv) {
  const file = argv[0];
  const input = readJson(file, 'decisions file', USAGE);
  const i = argv.indexOf('--out');
  const out = outFile(file, i === -1 ? undefined : argv[i + 1]);
  writeFileSync(out, buildDecisions(input));
  console.log(`Built ${out}: ${input.decisions.length} decisions. Publish it, then declare the capabilities its JSON names.`);
}

if (isMain(import.meta.url)) {
  try {
    const argv = process.argv.slice(2);
    if (argv[0] === 'build') buildCli(argv.slice(1));
    else throw new Error(USAGE);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
