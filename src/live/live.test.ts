import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchNodes, remapLayout } from './diffStory';
import { watchFile, HandleLike } from './watchFile';
import { collectInk } from './folder';
import { parseInk } from '../parser/parseInk';
import { emptyLayout } from '../layoutStore';

const story = (src: string) => parseInk(src).story;

// ---------- matching ----------
test('same story: every node matches itself', () => {
  const s = story('=== A ===\nHi\n* [One]\n    -> END\n* [Two]\n');
  const m = matchNodes(s, s);
  assert.equal(m.size, s.nodes.length);
  for (const [n, o] of m) assert.equal(n, o);
});

test('inserting a choice renumbers ids but old nodes keep their identity', () => {
  const before = story('=== A ===\n* [One]\n* [Two]\n');
  const after = story('=== A ===\n* [New]\n* [One]\n* [Two]\n');
  const m = matchNodes(before, after);
  const idOf = (s: ReturnType<typeof story>, t: string) => s.nodes.find((n) => n.title === t)!.id;
  assert.equal(m.get(idOf(after, 'One')), idOf(before, 'One')); // c2 -> c1
  assert.equal(m.get(idOf(after, 'Two')), idOf(before, 'Two')); // c3 -> c2
  assert.ok(!m.has(idOf(after, 'New')));
});

test('editing a choice text keeps its slot', () => {
  const before = story('=== A ===\n* [Take the bribe]\n');
  const after = story('=== A ===\n* [Take the bri]\n');
  const m = matchNodes(before, after);
  assert.equal(m.get('A.c1'), 'A.c1');
});

test('end nodes follow their parent; removed knots do not match', () => {
  const before = story('=== A ===\n* [Go]\n    -> DONE\n=== B ===\nx\n');
  const after = story('=== A ===\n* [Intro]\n* [Go]\n    -> DONE\n');
  const m = matchNodes(before, after);
  const go = after.nodes.find((n) => n.title === 'Go')!.id;
  assert.equal(m.get(`${go}>DONE`), 'A.c1>DONE');
  assert.ok(![...m.values()].includes('B'));
});

test('remapLayout moves saved positions, colors and collapse onto the new ids', () => {
  const before = story('=== A ===\n* [One]\n* [Two]\n');
  const after = story('=== A ===\n* [New]\n* [One]\n* [Two]\n');
  const l = emptyLayout();
  l.positions = { 'A.c2': { x: 5, y: 6 }, A: { x: 1, y: 1 } };
  l.nodeColors = { 'A.c1': '#ff0000' };
  l.collapsed = ['A.c2'];
  const r = remapLayout(l, matchNodes(before, after));
  assert.deepEqual(r.positions['A.c3'], { x: 5, y: 6 }); // "Two" is now c3
  assert.deepEqual(r.positions['A'], { x: 1, y: 1 });
  assert.equal(r.nodeColors['A.c2'], '#ff0000'); // "One" is now c2
  assert.deepEqual(r.collapsed, ['A.c3']);
});

// ---------- watching ----------
function fakeFile() {
  let content = 'one', mtime = 1;
  const handle: HandleLike & { fail: boolean } = {
    fail: false,
    async getFile() {
      if (handle.fail) throw new Error('gone');
      const c = content, m = mtime;
      return { lastModified: m, size: c.length, text: async () => c };
    },
  };
  return { handle, write: (t: string) => { content = t; mtime++; } };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('watcher: silent when nothing changes, reports each save once', async () => {
  const f = fakeFile();
  const seen: string[] = [];
  const w = watchFile(f.handle, { since: { lastModified: 1, size: 3 }, onText: (t) => seen.push(t), intervalMs: 10, settleMs: 5 });
  await wait(60);
  assert.deepEqual(seen, []);
  f.write('two');
  await wait(80);
  assert.deepEqual(seen, ['two']);
  f.write('three!');
  await wait(80);
  assert.deepEqual(seen, ['two', 'three!']);
  w.stop();
  f.write('after stop');
  await wait(60);
  assert.equal(seen.length, 2);
});

test('watcher: reports an unreadable file once, then recovery', async () => {
  const f = fakeFile();
  let errors = 0, recovered = 0;
  const w = watchFile(f.handle, {
    since: { lastModified: 1, size: 3 }, onText: () => {}, intervalMs: 10, settleMs: 5,
    onError: () => errors++, onRecover: () => recovered++,
  });
  f.handle.fail = true;
  await wait(80);
  assert.equal(errors, 1);
  f.handle.fail = false;
  await wait(60);
  assert.equal(recovered, 1);
  w.stop();
});

// ---------- half-written Ink ----------
test('an unclosed { does not swallow the knots after it', () => {
  const { story: s, warnings } = parseInk('=== A ===\n{ money > 5:\nText\n=== B ===\nHello\n* [Go]\n');
  assert.ok(s.nodes.some((n) => n.id === 'B'));
  assert.ok(s.nodes.some((n) => n.title === 'Go'));
  assert.ok(warnings.some((w) => /never closed/.test(w)));
});

test('a { left open at the end of the file warns', () => {
  const { warnings } = parseInk('=== A ===\n{ money > 5:\nText\n');
  assert.ok(warnings.some((w) => /never closed/.test(w)));
});

// ---------- folders ----------
test('collectInk walks sub folders and skips hidden folders, node_modules and other files', async () => {
  const file = (name: string) => ({ kind: 'file', name });
  const dir = (children: Record<string, unknown>) => ({
    kind: 'directory',
    async *entries() { for (const [k, v] of Object.entries(children)) yield [k, v] as [string, { kind: string }]; },
  });
  const root = dir({
    'main.ink': file('main.ink'),
    'notes.txt': file('notes.txt'),
    '.git': dir({ 'x.ink': file('x.ink') }),
    node_modules: dir({ 'y.ink': file('y.ink') }),
    chapters: dir({ 'one.ink': file('one.ink'), deeper: dir({ 'two.INK': file('two.INK') }) }),
  });
  const found = await collectInk(root);
  assert.deepEqual(found.map((f) => f.path).sort(), ['chapters/deeper/two.INK', 'chapters/one.ink', 'main.ink']);
});
