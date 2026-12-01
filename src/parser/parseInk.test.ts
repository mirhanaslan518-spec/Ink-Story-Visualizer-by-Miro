import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseInk } from './parseInk';
import { Story } from '../model';

const byTitle = (s: Story, title: string) => {
  const n = s.nodes.find((x) => x.title === title);
  assert.ok(n, `node "${title}" not found`);
  return n!;
};
const lines = (s: Story, title: string, kind: string) =>
  byTitle(s, title).sections.find((x) => x.kind === kind)?.lines ?? [];
const hasEdge = (s: Story, from: string, to: string, type?: string) =>
  s.edges.some((e) => e.from === from && e.to === to && (!type || e.type === type));

// ---------- the Bob example from the spec ----------
test('Bob: 1 main node, 2 branches, correct variables and diverts', () => {
  const { story, warnings } = parseInk(readFileSync('samples/bob.ink', 'utf8'));
  assert.deepEqual(warnings, []);

  assert.equal(story.nodes.filter((n) => n.kind === 'knot').length, 1);
  assert.equal(story.nodes.filter((n) => n.kind === 'choice').length, 2);

  assert.deepEqual(story.variables.map((v) => [v.name, v.value]), [['bob_bribed', 'false'], ['isFinished', '0']]);
  assert.deepEqual(lines(story, 'Story start', 'variables'), ['bob_bribed = false', 'isFinished = 0']);

  assert.deepEqual(lines(story, 'Bob_Day1', 'text'), ['Bob: "Good morning. I need to pass."']);
  assert.deepEqual(lines(story, 'Bob_Day1', 'changes'), ['isFinished = 0']);

  const bribe = byTitle(story, 'Take Bribe (20 Marks)');
  assert.deepEqual(lines(story, 'Take Bribe (20 Marks)', 'changes'), ['bob_bribed = true', 'isFinished = 1']);
  assert.deepEqual(lines(story, 'Take Bribe (20 Marks)', 'diverts'), ['-> DONE']);
  assert.deepEqual(lines(story, 'Reject', 'changes'), ['isFinished = 1']);

  assert.ok(hasEdge(story, 'Bob_Day1', bribe.id, 'choice'));
  assert.ok(hasEdge(story, 'Bob_Day1', byTitle(story, 'Reject').id, 'choice'));
  assert.equal(story.nodes.filter((n) => n.kind === 'end').length, 2);
});

// ---------- declarations ----------
test('VAR, CONST and LIST declarations', () => {
  const { story } = parseInk('VAR money = 100\nCONST MAX = 5\nLIST moods = (happy), sad\n=== A ===\nHi\n');
  assert.deepEqual(story.variables.map((v) => v.kind), ['var', 'const', 'list']);
  assert.deepEqual(lines(story, 'Story start', 'variables'), [
    'money = 100', 'const MAX = 5', 'list moods = (happy), sad',
  ]);
});

// ---------- comments ----------
test('comments are ignored', () => {
  const { story } = parseInk('// hello\nVAR x = 1 // trailing\n/* block\nVAR y = 2 */\n=== A ===\nText // not this\n');
  assert.equal(story.variables.length, 1);
  assert.deepEqual(lines(story, 'A', 'text'), ['Text']);
});

// ---------- knots, stitches, diverts ----------
test('knots, stitches and diverts between them', () => {
  const src = `
=== Cafe ===
= morning
Coffee time.
-> evening
= evening
Night.
-> Street.walk

=== Street ===
= walk
Walking.
-> END
`;
  const { story, warnings } = parseInk(src);
  assert.deepEqual(warnings, []);
  assert.ok(hasEdge(story, 'Cafe.morning', 'Cafe.evening', 'divert')); // relative divert
  assert.ok(hasEdge(story, 'Cafe.evening', 'Street.walk', 'divert')); // Knot.stitch divert
  assert.ok(hasEdge(story, 'Cafe', 'Cafe.morning', 'flow')); // knot flows into first stitch
  assert.equal(byTitle(story, 'morning').kind, 'stitch');
});

test('divert to unknown target gives a warning, not a crash', () => {
  const { warnings } = parseInk('=== A ===\n-> Nowhere\n');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Nowhere/);
});

test('knot with parameters and "==" short form', () => {
  const { story } = parseInk('== Greet(name) ==\nHi\n');
  assert.equal(story.nodes.find((n) => n.kind === 'knot')!.title, 'Greet(name)');
});

// ---------- choices ----------
test('choice text: brackets, conditions, labels, tags and inline diverts', () => {
  const src = `
=== A ===
* Hello [there] friend
* {money >= 20} [Buy] -> B
* (opened) [Open door] # tag
=== B ===
Done
`;
  const { story } = parseInk(src);
  assert.ok(story.nodes.find((n) => n.title === 'Hello there'));
  assert.deepEqual(lines(story, 'Hello there', 'text'), ['Hello friend']); // what Ink prints after picking
  const buy = byTitle(story, 'Buy');
  assert.deepEqual(lines(story, 'Buy', 'checks'), ['money >= 20']);
  assert.ok(hasEdge(story, buy.id, 'B', 'divert'));
  assert.ok(story.nodes.find((n) => n.id === 'A.opened')); // label becomes the id
  assert.deepEqual(lines(story, 'Open door', 'tags'), ['tag']); // tag kept as a tag, not as text
  assert.equal(byTitle(story, 'Open door').sections.length, 1);
});

test('text after selection is shown when brackets are used', () => {
  const { story } = parseInk('=== A ===\n* "Hi," [say hi] you say.\n');
  assert.deepEqual(lines(story, '"Hi," say hi', 'text'), ['"Hi," you say.']);
});

test('nested choices attach to the right parent', () => {
  const src = `
=== A ===
* [One]
    * * [One-a]
    * * [One-b]
        * * * [Deep]
* [Two]
`;
  const { story } = parseInk(src);
  const id = (t: string) => byTitle(story, t).id;
  assert.ok(hasEdge(story, 'A', id('One'), 'choice'));
  assert.ok(hasEdge(story, id('One'), id('One-a'), 'choice'));
  assert.ok(hasEdge(story, id('One'), id('One-b'), 'choice'));
  assert.ok(hasEdge(story, id('One-b'), id('Deep'), 'choice'));
  assert.ok(hasEdge(story, 'A', id('Two'), 'choice')); // back to depth 1
  assert.ok(!hasEdge(story, id('One'), id('Two')));
});

test('sticky (+) and once-only (*) choices both parse; fallback choice', () => {
  const { story } = parseInk('=== A ===\n+ [Again]\n* [Once]\n* ->\n');
  assert.equal(story.nodes.filter((n) => n.kind === 'choice').length, 3);
  assert.ok(story.nodes.find((n) => n.title === 'Fallback choice'));
});

// ---------- gathers ----------
test('gather: choices without a divert flow into it', () => {
  const src = `
=== A ===
* [Left]
    You go left.
* [Right]
    -> END
- (meet) They meet.
-> END
`;
  const { story } = parseInk(src);
  const left = byTitle(story, 'Left').id;
  const right = byTitle(story, 'Right').id;
  const meet = 'A.meet';
  assert.ok(hasEdge(story, left, meet, 'flow'));
  assert.ok(!hasEdge(story, right, meet)); // Right already ends
  assert.deepEqual(lines(story, 'meet', 'text'), ['They meet.']);
});

// ---------- multi-line conditionals must not be mistaken for gathers ----------
test('multi-line { } blocks do not create gathers or text junk', () => {
  const src = `
=== Evening ===
{ bob_bribed:
    You count the marks.
- else:
    You sleep well.
}
-> END
`;
  const { story } = parseInk(src);
  assert.equal(story.nodes.filter((n) => n.kind === 'gather').length, 0);
  assert.deepEqual(lines(story, 'Evening', 'text'), ['You count the marks.', 'You sleep well.']);
});

// ---------- implicit start flow ----------
test('story start flows into first knot unless opening lines divert', () => {
  const a = parseInk('VAR x = 1\n=== A ===\nHi\n=== B ===\nYo\n').story;
  assert.ok(hasEdge(a, 'start', 'A', 'flow'));

  const b = parseInk('VAR x = 1\n-> B\n=== A ===\nHi\n=== B ===\nYo\n').story;
  assert.ok(hasEdge(b, 'start', 'B', 'divert'));
  assert.ok(!hasEdge(b, 'start', 'A'));
});

// ---------- bigger realistic sample ----------
test('border_checkpoint sample parses with no warnings', () => {
  const { story, warnings } = parseInk(readFileSync('samples/border_checkpoint.ink', 'utf8'));
  assert.deepEqual(warnings, []);
  assert.equal(story.variables.length, 4);
  assert.ok(hasEdge(story, 'Intro', 'Bob_Day1', 'divert'));
  assert.ok(hasEdge(story, 'start', 'Intro', 'divert'));
  assert.deepEqual(lines(story, 'Take Bribe (20 Marks)', 'checks'), ['money >= 20']);
  assert.deepEqual(lines(story, 'Take Bribe (20 Marks)', 'changes'), ['money -= 20', 'bob_bribed = true']);
});

test('empty input does not crash', () => {
  const { story } = parseInk('');
  assert.equal(story.nodes.length, 0);
});

// ---------- Sprint 3: variable checks ----------
test('checks: multi-line if/else block', () => {
  const { story } = parseInk('VAR heat = 0\n=== A ===\n{ heat >= 5:\n  Out.\n- else:\n  Fine.\n}\n');
  assert.deepEqual(lines(story, 'A', 'checks'), ['heat >= 5']); // "else" is not a check
});

test('checks: single-line block and inline conditions', () => {
  const { story } = parseInk('=== A ===\n{ money > 100: You feel rich. }\nSweat. {heat: Drip.}\n');
  assert.deepEqual(lines(story, 'A', 'checks'), ['money > 100', 'heat']);
});

test('checks: switch-style block compares the value', () => {
  const { story } = parseInk('=== A ===\n{ heat:\n  - 0: Calm.\n  - 3: Nervous.\n  - else: Panic.\n}\n');
  assert.deepEqual(lines(story, 'A', 'checks'), ['heat == 0', 'heat == 3']);
  assert.deepEqual(lines(story, 'A', 'text'), ['Calm.', 'Nervous.', 'Panic.']);
});

test('checks: multi-condition block without an opening expression', () => {
  const { story } = parseInk('=== A ===\n{\n  - money < 5: Broke.\n  - heat > 2: Hot.\n  - else: Fine.\n}\n');
  assert.deepEqual(lines(story, 'A', 'checks'), ['money < 5', 'heat > 2']);
});

test('checks: sequences and plain interpolation are NOT checks', () => {
  const src = '=== A ===\nYou have {money} marks. {&a|b|c} {~x|y}\n{ stopping:\n  - First: hello\n  - Again\n}\n{ shuffle once:\n  - one\n  - two\n}\n';
  const { story } = parseInk(src);
  assert.deepEqual(lines(story, 'A', 'checks'), []);
  assert.ok(lines(story, 'A', 'text').includes('First: hello')); // colon in a sequence is just dialogue
});

test('checks: conditions inside choice text are found too', () => {
  const { story } = parseInk('=== A ===\n* {heat < 3} [Chat {heat > 1: nervously}]\n');
  const chat = story.nodes.find((n) => n.kind === 'choice')!;
  assert.deepEqual(chat.sections.find((s) => s.kind === 'checks')!.lines, ['heat < 3', 'heat > 1']);
});

test('checks: nested blocks and duplicates', () => {
  const src = '=== A ===\n{ a:\n  { b:\n    deep\n  }\n}\n{ a: again }\n';
  const { story } = parseInk(src);
  assert.deepEqual(lines(story, 'A', 'checks'), ['a', 'b']);
});

test('smuggler sample: no warnings, Inspection checks heat', () => {
  const { story, warnings } = parseInk(readFileSync('samples/smuggler.ink', 'utf8'));
  assert.deepEqual(warnings, []);
  assert.deepEqual(lines(story, 'Inspection', 'checks'), ['heat >= MAX_HEAT']);
});
