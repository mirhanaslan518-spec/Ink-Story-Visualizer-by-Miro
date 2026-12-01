import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { edgeKey, layoutGraph, LayoutEdge, LayoutNode } from './layoutGraph';
import { estimateSize } from './metrics';
import { parseInk } from '../parser/parseInk';

const box = (id: string, w = 260, h = 120): LayoutNode => ({ id, width: w, height: h });

function assertNoOverlap(nodes: LayoutNode[], pos: Map<string, { x: number; y: number }>) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = pos.get(nodes[i].id)!, b = pos.get(nodes[j].id)!;
      const overlap =
        a.x < b.x + nodes[j].width && b.x < a.x + nodes[i].width &&
        a.y < b.y + nodes[j].height && b.y < a.y + nodes[i].height;
      assert.ok(!overlap, `${nodes[i].id} overlaps ${nodes[j].id}`);
    }
  }
}

test('empty graph', () => {
  assert.equal(layoutGraph([], []).positions.size, 0);
});

test('parents sit above children, siblings side by side', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id) => box(id));
  const edges: LayoutEdge[] = [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'b', to: 'd' }, { from: 'c', to: 'd' }];
  const { positions: p } = layoutGraph(nodes, edges);
  assert.ok(p.get('a')!.y < p.get('b')!.y);
  assert.equal(p.get('b')!.y, p.get('c')!.y);
  assert.ok(p.get('b')!.y < p.get('d')!.y);
  assert.notEqual(p.get('b')!.x, p.get('c')!.x);
  assertNoOverlap(nodes, p);
});

test('loops are detected and do not break layout', () => {
  const nodes = ['a', 'b', 'c'].map((id) => box(id));
  const edges: LayoutEdge[] = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }];
  const r = layoutGraph(nodes, edges);
  assert.ok(r.backEdges.has(edgeKey('c', 'a')));
  assert.equal(r.backEdges.size, 1);
  assert.ok(r.positions.get('a')!.y < r.positions.get('b')!.y);
  assert.ok(r.positions.get('b')!.y < r.positions.get('c')!.y);
});

test('long edges do not push nodes on top of each other', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e'].map((id) => box(id));
  const edges: LayoutEdge[] = [
    { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }, { from: 'd', to: 'e' },
    { from: 'a', to: 'e' }, // skips three rows
  ];
  assertNoOverlap(nodes, layoutGraph(nodes, edges).positions);
});

test('unconnected nodes and unknown edge ends are tolerated', () => {
  const nodes = ['a', 'b'].map((id) => box(id));
  const r = layoutGraph(nodes, [{ from: 'a', to: 'ghost' }]);
  assert.equal(r.positions.size, 2);
});

test('is deterministic', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id) => box(id));
  const edges: LayoutEdge[] = [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'c', to: 'd' }, { from: 'b', to: 'd' }];
  const one = [...layoutGraph(nodes, edges).positions];
  const two = [...layoutGraph(nodes, edges).positions];
  assert.deepEqual(one, two);
});

test('large graph (600 nodes, branching + cross links) is fast and overlap free', () => {
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  for (let i = 0; i < 600; i++) {
    nodes.push(box(`n${i}`, 260, 100 + (i % 7) * 20));
    if (i > 0) edges.push({ from: `n${Math.floor((i - 1) / 2)}`, to: `n${i}` });
    if (i > 10 && i % 9 === 0) edges.push({ from: `n${i - 7}`, to: `n${i}` });
    if (i > 30 && i % 25 === 0) edges.push({ from: `n${i}`, to: `n${i - 20}` }); // loops
  }
  const t = performance.now();
  const r = layoutGraph(nodes, edges);
  const ms = performance.now() - t;
  assert.ok(ms < 2000, `layout took ${ms}ms`);
  assertNoOverlap(nodes, r.positions);
});

test('real parsed story: no overlaps, flow goes downward', () => {
  for (const file of ['samples/bob.ink', 'samples/border_checkpoint.ink']) {
    const { story } = parseInk(readFileSync(file, 'utf8'));
    const nodes = story.nodes.map((n) => ({ id: n.id, ...estimateSize(n) }));
    const r = layoutGraph(nodes, story.edges.map((e) => ({ from: e.from, to: e.to })));
    assertNoOverlap(nodes, r.positions);
    for (const e of story.edges) {
      if (r.backEdges.has(edgeKey(e.from, e.to))) continue;
      assert.ok(r.positions.get(e.from)!.y < r.positions.get(e.to)!.y, `${e.from} -> ${e.to}`);
    }
  }
});

test('card height grows with content', () => {
  const small = estimateSize({ id: 'a', kind: 'knot', title: 'A', sections: [] });
  const big = estimateSize({
    id: 'b', kind: 'knot', title: 'B',
    sections: [{ kind: 'text', lines: ['one', 'two', 'three'] }, { kind: 'changes', lines: ['x = 1'] }],
  });
  assert.ok(big.height > small.height + 80);
});
