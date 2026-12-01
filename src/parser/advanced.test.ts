import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseInk } from './parseInk';
import { chooseMain, parseProject, resolveInclude } from './parseProject';
import { Story } from '../model';

const byTitle = (s: Story, t: string) => s.nodes.find((n) => n.title === t)!;
const lines = (s: Story, t: string, kind: string) => byTitle(s, t).sections.find((x) => x.kind === kind)?.lines ?? [];
const hasEdge = (s: Story, from: string, to: string, type: string) =>
  s.edges.some((e) => e.from === from && e.to === to && e.type === type);

// ---------- tunnels ----------
test('tunnel call: edge to the tunnel, flow continues, ->-> marks the return', () => {
  const src = `
=== A ===
Before.
-> Shop ->
After.
-> END
=== Shop ===
Welcome.
->->
`;
  const { story, warnings } = parseInk(src);
  assert.deepEqual(warnings, []);
  assert.ok(hasEdge(story, 'A', 'Shop', 'tunnel'));
  assert.ok(!hasEdge(story, 'A', 'Shop', 'divert'));
  assert.ok(story.nodes.some((n) => n.id === 'A>END')); // the story carries on after the tunnel
  assert.deepEqual(lines(story, 'Shop', 'diverts'), ['->-> return']);
  assert.ok(lines(story, 'A', 'diverts').includes('-> Shop ->'));
});

test('chained tunnels: -> a -> b  calls a, then diverts to b', () => {
  const { story } = parseInk('=== S ===\n-> a -> b\n=== a ===\n->->\n=== b ===\nx\n');
  assert.ok(hasEdge(story, 'S', 'a', 'tunnel'));
  assert.ok(hasEdge(story, 'S', 'b', 'divert'));
});

test('tunnel call inside a choice line', () => {
  const { story } = parseInk('=== A ===\n* [Shop] -> Shop ->\n=== Shop ===\n->->\n');
  const choice = byTitle(story, 'Shop' ); // the choice, not the knot (knot id is "Shop")
  assert.ok(story.nodes.some((n) => n.kind === 'choice' && n.title === 'Shop'));
  assert.ok(story.edges.some((e) => e.type === 'tunnel' && e.to === 'Shop' && e.from.startsWith('A.')));
  assert.ok(choice);
});

// ---------- threads ----------
test('thread: <- knot adds a thread edge and does not end the node', () => {
  const { story, warnings } = parseInk('=== A ===\n<- Chatter\nHello\n* [Go]\n=== Chatter ===\n* [Hey]\n');
  assert.deepEqual(warnings, []);
  assert.ok(hasEdge(story, 'A', 'Chatter', 'thread'));
  assert.deepEqual(lines(story, 'A', 'diverts'), ['<- Chatter']);
});

// ---------- functions ----------
test('functions are their own node kind and callers are linked to them', () => {
  const src = `
VAR money = 0
=== function add_money(x) ===
~ money += x
~ return money
=== function is_rich() ===
~ return money > 100
=== A ===
~ add_money(5)
{ is_rich(): You are rich. }
Text with {add_money(1)} inline.
=== B ===
Nothing here.
`;
  const { story } = parseInk(src);
  const fn = story.nodes.find((n) => n.id === 'add_money')!;
  assert.equal(fn.kind, 'function');
  assert.equal(fn.title, 'add_money(x)');
  assert.deepEqual(lines(story, 'add_money(x)', 'changes'), ['money += x']);
  assert.ok(hasEdge(story, 'A', 'add_money', 'call'));
  assert.ok(hasEdge(story, 'A', 'is_rich', 'call'));
  assert.deepEqual(lines(story, 'A', 'calls'), ['add_money()', 'is_rich()']);
  assert.ok(!story.edges.some((e) => e.from === 'B' && e.type === 'call'));
  // a function is not a place the story flows into
  assert.ok(!story.edges.some((e) => e.type === 'flow' && e.to === 'add_money'));
});

// ---------- tags ----------
test('tags: trailing, standalone and on choices', () => {
  const src = '=== A ===\nHello there # happy # loud\n# standalone\n* [Go] # door\n';
  const { story } = parseInk(src);
  assert.deepEqual(lines(story, 'A', 'text'), ['Hello there']);
  assert.deepEqual(lines(story, 'A', 'tags'), ['happy', 'loud', 'standalone']);
  assert.deepEqual(lines(story, 'Go', 'tags'), ['door']);
});

// ---------- sticky / once / fallback ----------
test('sticky (+), once-only (*) and fallback choices are told apart', () => {
  const { story } = parseInk('=== A ===\n+ [Again]\n* [Once]\n* ->\n+ [Plain] -> B\n=== B ===\nx\n');
  assert.equal(byTitle(story, 'Again').sticky, true);
  assert.equal(byTitle(story, 'Once').sticky, false);
  assert.equal(byTitle(story, 'Fallback choice').fallback, true);
  assert.equal(byTitle(story, 'Plain').fallback, undefined);
});

// ---------- INCLUDE ----------
const files = [
  { path: 'main.ink', text: 'INCLUDE chapters/one.ink\nINCLUDE two.ink\nVAR money = 5\n-> One\n' },
  { path: 'chapters/one.ink', text: '=== One ===\nFirst.\n-> Two\n' },
  { path: 'two.ink', text: 'VAR heat = 1\n=== Two ===\nSecond.\n{ heat > 0: Hot. }\n-> END\n' },
];

test('INCLUDE: files are stitched together, links work across files', () => {
  const r = parseProject(files);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.main, 'main.ink');
  assert.deepEqual(r.story.variables.map((v) => v.name).sort(), ['heat', 'money']);
  assert.ok(hasEdge(r.story, 'One', 'Two', 'divert')); // One (file 1) -> Two (file 2)
  assert.ok(hasEdge(r.story, 'start', 'One', 'divert')); // main's own "-> One" is still the opening
});

test('INCLUDE: nodes and variables remember their file and line', () => {
  const r = parseProject(files);
  const one = r.story.nodes.find((n) => n.id === 'One')!;
  assert.equal(one.file, 'chapters/one.ink');
  assert.equal(one.line, 1);
  const two = r.story.nodes.find((n) => n.id === 'Two')!;
  assert.equal(two.file, 'two.ink');
  assert.equal(two.line, 2);
  const heat = r.story.variables.find((v) => v.name === 'heat')!;
  assert.equal(heat.file, 'two.ink');
  assert.equal(heat.line, 1);
});

test('INCLUDE: the including file carries on at top level afterwards', () => {
  // main's "-> One" comes AFTER the includes; it must not be swallowed by the last included knot
  const r = parseProject(files);
  assert.ok(!lines(r.story, 'Two', 'diverts').includes('-> One'));
});

test('INCLUDE: missing file, loop and repeats produce warnings, not crashes', () => {
  const missing = parseProject([{ path: 'a.ink', text: 'INCLUDE nope.ink\n=== A ===\nHi\n' }]);
  assert.ok(missing.warnings.some((w) => /nope\.ink.*not found/.test(w)));
  assert.ok(missing.story.nodes.some((n) => n.id === 'A'));

  const loop = parseProject([
    { path: 'a.ink', text: 'INCLUDE b.ink\n=== A ===\nHi\n' },
    { path: 'b.ink', text: 'INCLUDE a.ink\n=== B ===\nYo\n' },
  ], 'a.ink');
  assert.ok(loop.warnings.some((w) => /loop/.test(w)));
  assert.ok(loop.story.nodes.some((n) => n.id === 'B'));
});

test('INCLUDE inside a comment is ignored', () => {
  const r = parseProject([{ path: 'a.ink', text: '// INCLUDE b.ink\n=== A ===\nHi\n' }, { path: 'b.ink', text: '=== B ===\nYo\n' }], 'a.ink');
  assert.deepEqual(r.warnings, []);
  assert.ok(!r.story.nodes.some((n) => n.id === 'B'));
});

test('warnings name the file and line in multi-file stories', () => {
  const r = parseProject([
    { path: 'main.ink', text: 'INCLUDE ch.ink\n' },
    { path: 'ch.ink', text: '=== A ===\n-> Nowhere\n' },
  ]);
  assert.ok(r.warnings.some((w) => /ch\.ink line 2.*Nowhere/.test(w)));
});

test('chooseMain: the file nobody includes; sensible tie-breaks', () => {
  assert.equal(chooseMain(files).main, 'main.ink');
  assert.deepEqual(chooseMain(files).candidates, ['main.ink']);
  const loose = [{ path: 'b.ink', text: '=== B ===\n' }, { path: 'story.ink', text: '=== S ===\n' }, { path: 'c.ink', text: '=== C ===\n' }];
  assert.equal(chooseMain(loose).main, 'story.ink');
  assert.equal(chooseMain(loose).candidates.length, 3);
});

test('resolveInclude: relative, case-insensitive and by file name', () => {
  const paths = ['main.ink', 'chapters/one.ink', 'Other/Two.ink'];
  assert.equal(resolveInclude('main.ink', 'chapters/one.ink', paths), 'chapters/one.ink');
  assert.equal(resolveInclude('chapters/one.ink', '../main.ink', paths), 'main.ink');
  assert.equal(resolveInclude('main.ink', 'two.ink', paths), 'Other/Two.ink');
  assert.equal(resolveInclude('main.ink', 'nope.ink', paths), null);
});

test('a single file through parseProject matches parseInk', () => {
  const text = readFileSync('samples/smuggler.ink', 'utf8');
  const a = parseInk(text).story;
  const b = parseProject([{ path: 'smuggler.ink', text }]).story;
  assert.deepEqual(a.nodes.map((n) => [n.id, n.title]), b.nodes.map((n) => [n.id, n.title]));
  assert.equal(a.edges.length, b.edges.length);
});
