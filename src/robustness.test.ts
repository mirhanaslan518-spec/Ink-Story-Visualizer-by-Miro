import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseInk } from './parser/parseInk';
import { layoutStory } from './layout/layoutStory';
import { computeVariableUsage } from './variables';
import { changedNodes, matchNodes } from './live/diffStory';

function bigStory(knots: number, choices = 5, vars = 40) {
  let s = '';
  for (let v = 0; v < vars; v++) s += `VAR var_${v} = ${v}\n`;
  s += '-> K0\n';
  for (let k = 0; k < knots; k++) {
    s += `=== K${k} ===\nKnot ${k}. { var_${k % vars} > 3: Something. } # tag${k % 7}\n~ var_${(k + 1) % vars} += 1\n`;
    for (let c = 0; c < choices; c++) {
      s += `* {var_${(k + c) % vars} >= ${c}} [Choice ${c} of ${k}]\n    ~ var_${c % vars} -= 1\n    -> K${(k * 3 + c + 1) % knots}\n`;
    }
  }
  return s;
}

test('performance: 600+ nodes is quick, 3000+ nodes does not crash', () => {
  const small = parseInk(bigStory(100)).story;
  let t = performance.now();
  layoutStory(small);
  computeVariableUsage(small);
  assert.ok(performance.now() - t < 1500, 'a 600-node story should lay out in well under 1.5s');

  const huge = parseInk(bigStory(500)).story;
  assert.ok(huge.nodes.length > 3000);
  t = performance.now();
  const { positions } = layoutStory(huge); // used to overflow the stack
  assert.equal(positions.size, huge.nodes.length);
  assert.ok(performance.now() - t < 8000);
});

// A tiny seeded random generator so failures can be reproduced.
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

test('half-written Ink: every truncation of every sample parses and lays out', () => {
  for (const f of readdirSync('samples').filter((x) => x.endsWith('.ink'))) {
    const text = readFileSync(`samples/${f}`, 'utf8');
    for (let cut = 0; cut <= text.length; cut += 3) {
      const { story } = parseInk(text.slice(0, cut));
      const ids = new Set(story.nodes.map((n) => n.id));
      assert.equal(ids.size, story.nodes.length, `${f}@${cut}: duplicate node ids`);
      for (const e of story.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `${f}@${cut}: edge to a missing node`);
      layoutStory(story);
    }
  }
});

test('random garbage never throws and never produces broken graphs', () => {
  const tokens = ['===', '=', '*', '+', '-', '->', '->->', '<-', '{', '}', '[', ']', '~', 'VAR', 'x', 'y', ':',
    '#', '"', '\n', '\n', '\n', '  ', 'INCLUDE', '(', ')', '|', '&', 'function', 'else', 'DONE', 'temp', '=', '+='];
  const rand = rng(12345);
  for (let i = 0; i < 400; i++) {
    let s = '';
    for (let j = 0; j < 150; j++) s += tokens[Math.floor(rand() * tokens.length)] + (rand() < 0.5 ? ' ' : '');
    const { story } = parseInk(s);
    const ids = new Set(story.nodes.map((n) => n.id));
    assert.equal(ids.size, story.nodes.length);
    for (const e of story.edges) assert.ok(ids.has(e.from) && ids.has(e.to));
    layoutStory(story);
    computeVariableUsage(story);
  }
});

test('Windows line endings and a BOM read the same as plain text', () => {
  const text = readFileSync('samples/smuggler.ink', 'utf8');
  const plain = parseInk(text).story;
  const crlf = parseInk('\uFEFF' + text.replace(/\n/g, '\r\n')).story;
  assert.deepEqual(crlf.nodes.map((n) => [n.id, n.title, n.sections]), plain.nodes.map((n) => [n.id, n.title, n.sections]));
  assert.equal(crlf.edges.length, plain.edges.length);
  assert.equal(crlf.variables.length, plain.variables.length);
});

test('duplicate VAR declarations produce a warning', () => {
  const { warnings } = parseInk('VAR x = 1\nVAR x = 2\n=== A ===\nHi\n');
  assert.ok(warnings.some((w) => /"x" is declared more than once/.test(w)));
});

// ---------- live update: renames and flashing ----------
const story = (src: string) => parseInk(src).story;

test('renaming a knot keeps it (and the choices inside it) matched', () => {
  const before = story('=== Bob_Day1 ===\nHello.\n* [Take bribe]\n    -> DONE\n* [Reject]\n');
  const after = story('=== Bob_Day_1 ===\nHello.\n* [Take bribe]\n    -> DONE\n* [Reject]\n');
  const m = matchNodes(before, after);
  assert.equal(m.get('Bob_Day_1'), 'Bob_Day1');
  assert.equal(m.get('Bob_Day_1.c1'), 'Bob_Day1.c1');
  assert.equal(m.get('Bob_Day_1.c2'), 'Bob_Day1.c2');
  assert.equal(m.get('Bob_Day_1.c1>DONE'), 'Bob_Day1.c1>DONE');
});

test('an ambiguous rename (two identical knots) is not guessed', () => {
  const before = story('=== A ===\nSame.\n=== B ===\nSame.\n');
  const after = story('=== C ===\nSame.\n=== D ===\nSame.\n');
  assert.equal(matchNodes(before, after).size, 0);
});

test('changedNodes: only new or edited nodes are reported', () => {
  const before = story('=== A ===\nHello.\n* [One]\n* [Two]\n');
  const after = story('=== A ===\nHello there.\n* [One]\n* [Two]\n* [Three]\n');
  const changed = changedNodes(before, after, matchNodes(before, after));
  const titleOf = (id: string) => after.nodes.find((n) => n.id === id)!.title;
  assert.deepEqual([...changed].map(titleOf).sort(), ['A', 'Three']);
});
