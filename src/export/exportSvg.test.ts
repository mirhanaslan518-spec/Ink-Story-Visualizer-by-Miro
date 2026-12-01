import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSvg, esc, wrap } from './exportSvg';
import { parseInk } from '../parser/parseInk';
import { layoutStory } from '../layout/layoutStory';
import { DEFAULT_COLORS } from '../model';

function exportOf(file: string, extra: Partial<Parameters<typeof buildSvg>[0]> = {}) {
  const story = parseInk(readFileSync(file, 'utf8')).story;
  const { positions, backEdges } = layoutStory(story);
  const loops = new Set(story.edges.filter((e) => backEdges.has(`${e.from}\u0001${e.to}`)).map((e) => e.id));
  return { story, ...buildSvg({
    story, positions, colorFor: (n) => DEFAULT_COLORS[n.kind], collapsed: new Set(), visible: null, loops, dark: false, ...extra,
  }) };
}

/** Very small well-formedness check: every opened tag is closed, in order. */
function assertBalanced(svg: string) {
  // every tag must be written strictly: name, then only attr="value" pairs with no stray quotes
  for (const m of svg.matchAll(/<([a-zA-Z][^<>]*)>/g)) {
    const rest = m[1].replace(/^[\w:-]+/, '').replace(/\s+[\w:-]+="[^"<>]*"/g, '').replace(/\s*\/$/, '');
    assert.equal(rest.trim(), '', `malformed tag: <${m[1].slice(0, 80)}>`);
  }
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClose] = m;
    if (selfClose) continue;
    if (closing) assert.equal(stack.pop(), name, `unbalanced </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, []);
}

test('wrap: words, long words and the row limit', () => {
  assert.deepEqual(wrap('one two three', 8), ['one two', 'three']);
  assert.deepEqual(wrap('abcdefghij', 4, 5), ['abcd', 'efgh', 'ij']);
  const cut = wrap('aaa bbb ccc ddd eee fff', 3, 2);
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith('…'));
  assert.deepEqual(wrap('', 10), ['']);
});

test('esc handles XML special characters', () => {
  assert.equal(esc(`<a href="x">&</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
});

test('svg export: valid, every node and edge present, sensible size', () => {
  const { svg, width, height, story } = exportOf('samples/smuggler.ink');
  assert.ok(svg.startsWith('<svg') && svg.trimEnd().endsWith('</svg>'));
  assertBalanced(svg);
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
  assert.ok(width > 400 && height > 400 && Number.isFinite(width) && Number.isFinite(height));
  assert.equal((svg.match(/class="node"/g) ?? []).length, story.nodes.length);
  assert.equal((svg.match(/marker-end/g) ?? []).length, story.edges.length);
  assert.ok(svg.includes('Pay for a faster lane'));
  assert.ok(svg.includes('money &gt;= 30')); // an edge label, escaped
});

test('svg export: text from the story is escaped (no markup injection)', () => {
  const story = parseInk('=== A ===\n<script>alert(1)</script> & "quotes"\n').story;
  const { positions } = layoutStory(story);
  const { svg } = buildSvg({ story, positions, colorFor: () => '#000000', collapsed: new Set(), visible: null, loops: new Set(), dark: false });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assertBalanced(svg);
});

test('svg export: respects the focused view, collapse and dark mode', () => {
  const all = exportOf('samples/smuggler.ink');
  const some = exportOf('samples/smuggler.ink', { visible: new Set(['Gate', 'Window']) });
  assert.equal((some.svg.match(/class="node"/g) ?? []).length, 2);
  assert.ok(some.width < all.width);
  assertBalanced(some.svg);

  const collapsed = exportOf('samples/smuggler.ink', { collapsed: new Set(['Inspection']) });
  assert.ok(collapsed.svg.includes('lines')); // the one-line summary appears
  const dark = exportOf('samples/smuggler.ink', { dark: true });
  assert.ok(dark.svg.includes('#17171a') && !all.svg.includes('#17171a'));
});

test('svg export: empty story still gives a valid image', () => {
  const { svg } = exportOf('samples/bob.ink', { visible: new Set() });
  assertBalanced(svg);
});
