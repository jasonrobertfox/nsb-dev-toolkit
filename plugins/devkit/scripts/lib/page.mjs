// What the page builders share (roadmap.mjs build, decisions.mjs build): a
// session's words made safe as text, its drawings checked and wrapped in their
// SVG, and a template's sample <main> swapped for the built one, its styles,
// capabilities and script kept.

import { readFileSync } from 'node:fs';

/** Text as HTML: markup in it shows as written. */
export const escapeHtml = (text) => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A session's words as HTML: escaped, with `code` in backticks set as code. */
export const words = (text) => escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');

/** The elements a drawing is made of: the drawing kit's shapes and words, nothing that runs, links, loads or styles. */
const SHAPES = new Set(['g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'text', 'tspan', 'title']);

/**
 * The attributes a drawing's elements may carry: geometry and presentation,
 * nothing that runs (no `on…`), links (no `href`) or styles (no `style`).
 */
const SHAPE_ATTRIBUTES = new Set(['class', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height',
  'd', 'points', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'fill-opacity', 'stroke-opacity', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'dx', 'dy']);

/** A value an attribute may hold: plain text with no quote, markup, entity, escape or address. */
const plainValue = (value) => !/["'<>&`\\]/.test(value) && !/url\s*\(|javascript:|expression\s*\(/i.test(value);

/** One tag: its name, its attributes each after whitespace with a quoted value, an optional `/` right before `>`. */
const TAG = /^<(\/?)([a-z]+)((?:\s+[a-z][a-z0-9-]*\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/;
const ATTRIBUTE = /\s+([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * Whether `shapes` holds only the kit's elements, properly nested, each with
 * only the allowed attributes and plain values, and text between them. It is
 * parsed, not searched: anything the grammar does not name (a comment, a
 * handler written without a space before it, an attribute with no quotes, a
 * tag left open) refuses the drawing.
 * @param {string} shapes
 * @returns {boolean}
 */
function onlyShapes(shapes) {
  const open = [];
  let rest = shapes;
  while (rest) {
    const at = rest.indexOf('<');
    if (at === -1) break;
    rest = rest.slice(at);
    const tag = TAG.exec(rest);
    if (!tag) return false;
    const [whole, closing, name, attributes, selfClosing] = tag;
    if (!SHAPES.has(name)) return false;
    if (closing) {
      if (attributes || selfClosing || open.pop() !== name) return false;
    } else {
      const seen = new Set();
      for (const [, attribute, double, single] of attributes.matchAll(ATTRIBUTE)) {
        if (!SHAPE_ATTRIBUTES.has(attribute) || seen.has(attribute) || !plainValue(double ?? single)) return false;
        seen.add(attribute);
      }
      if (!selfClosing) open.push(name);
    }
    rest = rest.slice(whole.length);
  }
  return open.length === 0;
}

/**
 * A drawing as its inline SVG, or a fault naming `who`.
 * @param {{ label?: string, shapes?: string } | undefined} drawing the session's: what it shows, and its shapes from the drawing kit
 * @param {string} viewBox
 * @param {string} who how a fault names its owner, e.g. "#12" or "card 1's option A"
 * @returns {{ svg?: string, fault?: string }}
 */
export function svgOf(drawing, viewBox, who) {
  if (!drawing || typeof drawing.shapes !== 'string' || !drawing.shapes.trim()) return { fault: `${who} has no drawing` };
  if (typeof drawing.label !== 'string' || !drawing.label.trim()) return { fault: `${who}'s drawing has no label saying what it shows` };
  if (!onlyShapes(drawing.shapes)) return { fault: `${who}'s drawing holds more than shapes (a script, a handler, a picture, a style, other markup): shapes only, from the drawing kit` };
  return { svg: `<svg viewBox="${viewBox}" role="img" aria-label="${escapeHtml(drawing.label.trim())}">${drawing.shapes.trim()}</svg>` };
}

/**
 * The template with its sample content swapped: `main` for what is between
 * <main> and </main>, `title` for its <title>, the sample mark and the
 * template's notes (its comments) taken out; its styles, capability
 * declaration and script kept as they are.
 * @param {string} template
 * @param {{ title: string, main: string }} page
 * @returns {string}
 */
export function fillTemplate(template, { title, main }) {
  const open = template.indexOf('<main>');
  const close = template.indexOf('</main>');
  if (open < 0 || close < open) throw new Error('the template has no <main> to fill');
  return `${template.slice(0, open)}<main>\n${main}\n${template.slice(close)}`
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/(<html\b[^>]*?)\s+data-template="[^"]*"/, '$1')
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`);
}

/**
 * The template's own line that starts with `start` (its send bar, its lead),
 * so a built page carries the template's words for it, not a copy.
 * @param {string} template
 * @param {string} start
 * @returns {string}
 */
export function lineOf(template, start) {
  const line = template.split(/\r?\n/).find((l) => l.startsWith(start));
  if (!line) throw new Error(`the template has no line starting ${start}`);
  return line;
}

/**
 * A session's JSON file, read and parsed, or an error saying in one line what is wrong.
 * @param {string | undefined} file
 * @param {string} what what the file is, e.g. "items file"
 * @param {string} usage
 */
export function readJson(file, what, usage) {
  if (!file || file.startsWith('--')) throw new Error(`Name the ${what}. ${usage}`);
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new Error(`cannot read the ${what} ${file}: ${err.code ?? err.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`the ${what} ${file} is not JSON: ${err.message}`);
  }
}

/** The page's file: `--out`, else the JSON file's with .html for its ending. */
export const outFile = (file, out) => out ?? file.replace(/\.json$/i, '') + '.html';
