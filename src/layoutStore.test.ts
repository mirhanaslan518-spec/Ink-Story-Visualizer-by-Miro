import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLayout, parseLayoutFile, pruneLayout, serializeLayout } from './layoutStore';
import { estimateSize } from './layout/metrics';

test('layout file round trip', () => {
  const l = emptyLayout();
  l.positions['Bob_Day1'] = { x: 10, y: 20 };
  l.typeColors.knot = '#112233';
  l.nodeColors['Bob_Day1'] = '#aabbcc';
  l.collapsed = ['Bob_Day1'];
  assert.deepEqual(parseLayoutFile(serializeLayout(l)), l);
});

test('bad or hostile layout files are rejected or cleaned', () => {
  assert.equal(parseLayoutFile('not json'), null);
  assert.equal(parseLayoutFile('{"version":2}'), null);
  assert.equal(parseLayoutFile('null'), null);
  const cleaned = parseLayoutFile(JSON.stringify({
    version: 1,
    positions: { a: { x: 1, y: 2 }, b: { x: 'no', y: 1 }, c: null },
    typeColors: { knot: 'red', choice: '#ff9f0a', bogus: '#000000' },
    nodeColors: { a: 'javascript:alert(1)', b: '#00ff00' },
    collapsed: ['a', 5, null],
  }))!;
  assert.deepEqual(Object.keys(cleaned.positions), ['a']);
  assert.deepEqual(cleaned.typeColors, { choice: '#ff9f0a' });
  assert.deepEqual(cleaned.nodeColors, { b: '#00ff00' });
  assert.deepEqual(cleaned.collapsed, ['a']);
});

test('prune forgets nodes that no longer exist', () => {
  const l = emptyLayout();
  l.positions = { a: { x: 0, y: 0 }, gone: { x: 1, y: 1 } };
  l.nodeColors = { gone: '#000000', a: '#ffffff' };
  l.collapsed = ['gone', 'a'];
  const p = pruneLayout(l, new Set(['a']));
  assert.deepEqual(Object.keys(p.positions), ['a']);
  assert.deepEqual(p.nodeColors, { a: '#ffffff' });
  assert.deepEqual(p.collapsed, ['a']);
});

test('collapsed cards are shorter, empty cards are unaffected', () => {
  const full = { id: 'a', kind: 'knot' as const, title: 'A', sections: [{ kind: 'text' as const, lines: ['x', 'y', 'z'] }] };
  assert.ok(estimateSize(full, true).height < estimateSize(full, false).height);
  const empty = { id: 'b', kind: 'end' as const, title: 'DONE', sections: [] };
  assert.equal(estimateSize(empty, true).height, estimateSize(empty, false).height);
});
