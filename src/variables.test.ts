import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseInk } from './parser/parseInk';
import { assignedName, computeVariableUsage, mentions } from './variables';

test('mentions: whole words only, not strings or dotted names', () => {
  assert.ok(mentions('money >= 20', 'money'));
  assert.ok(!mentions('money_total >= 20', 'money'));
  assert.ok(!mentions('x == "money"', 'money'));
  assert.ok(!mentions('Shop.money > 1', 'money'));
  assert.ok(mentions('not(has_pass)', 'has_pass'));
});

test('assignedName', () => {
  assert.equal(assignedName('money -= 20'), 'money');
  assert.equal(assignedName('heat++'), 'heat');
  assert.equal(assignedName('x = 5'), 'x');
  assert.equal(assignedName('temp x = 5'), null);
});

test('usage on the smuggler sample', () => {
  const { story } = parseInk(readFileSync('samples/smuggler.ink', 'utf8'));
  const u = new Map(computeVariableUsage(story).map((v) => [v.name, v]));
  const titleOf = (id: string) => story.nodes.find((n) => n.id === id)!.title;

  assert.deepEqual(u.get('money')!.sets.map(titleOf), ['Pay for a faster lane', 'Buy a pass', 'Pay him', 'Offer a bribe']);
  assert.deepEqual(u.get('money')!.checks.map(titleOf), ['Pay for a faster lane', 'Buy a pass', 'Pay him']);
  assert.deepEqual(u.get('has_pass')!.sets.map(titleOf), ['Buy a pass']);
  assert.deepEqual(u.get('has_pass')!.checks.map(titleOf), ['Show pass']);
  assert.deepEqual(u.get('MAX_HEAT')!.checks.map(titleOf), ['Inspection']);
  assert.deepEqual(u.get('guard_bribed')!.checks, []); // set but never checked
});

test('no variables, no usage', () => {
  assert.deepEqual(computeVariableUsage(parseInk('=== A ===\nHi\n').story), []);
});
