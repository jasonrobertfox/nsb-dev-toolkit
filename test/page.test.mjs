import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svgOf } from '../plugins/devkit/scripts/lib/page.mjs';

const drawn = (shapes) => svgOf({ label: 'x', shapes }, '0 0 120 80', '#1');
const refused = (shapes) => /#1's drawing holds more than shapes/.test(drawn(shapes).fault ?? '');

test('a drawing made of the kit\'s shapes and their geometry is kept as it is', () => {
  const kit = '<g transform="translate(4 2)"><rect class="f" x="10" y="10" width="40" height="30" rx="4"/>'
    + '<circle class="h" cx="60" cy="40" r="8"/><ellipse cx="1" cy="2" rx="3" ry="4"/>'
    + '<line class="a" x1="0" y1="0" x2="10" y2="10"/><path class="a" d="M0 0 L10 10 Z"/>'
    + '<polygon points="0,0 10,0 5,8"/><polyline class="d" points="0,0 10,10"/>'
    + '<text class="x" x="4" y="70" text-anchor="middle">A &amp; B &gt; C<tspan class="xs" dy="4">b</tspan></text>'
    + "<title>What it shows</title></g><rect class='e' x='1' y='1' width='2' height='2'></rect>";
  assert.deepEqual(drawn(kit), { svg: `<svg viewBox="0 0 120 80" role="img" aria-label="x">${kit}</svg>` });
});

test('a drawing with anything that runs, links, loads or styles is refused, however it is written', () => {
  for (const shapes of [
    '<rect/onmouseover="go()"/>', '<rect x="0"onclick="go()"/>', '<rect onclick="go()"/>', '<rect ONCLICK="go()"/>',
    '<rect\nonfocus="go()"/>', '<rect x="0" onbegin=go()/>', '<rect x=0 y="0"/>',
    '<script>go()</script>', '<foreignObject><div>x</div></foreignObject>', '<image href="a.png"/>',
    '<a href="javascript:go()"><rect/></a>', '<rect href="#x"/>', '<use href="#x"/>', '<animate attributeName="x"/>',
    '<rect style="fill:url(https://x/a)"/>', '<rect style="fill:red"/>', '<rect fill="url(#g)"/>',
    '<rect fill="u&#114;l(x)"/>', '<rect class="a\\"/>', '<style>body{display:none}</style>',
    '<rect/></svg><form>', '<rect>', '</g>', '<g><rect/></text>', '<!-- x --><rect/>', '<![CDATA[x]]>', '<?x?>',
    '<rect x="1" x="2"/>', '<rect x="1"/ >', '<rect <rect/>', '<svg:script>go()</svg:script>', '<rect xlink:href="#x"/>',
  ]) assert.ok(refused(shapes), shapes);
});
