import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextMode, resolveTheme } from './theme';

test('theme: auto follows the system, light/dark ignore it', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});

test('theme button cycles auto -> light -> dark -> auto', () => {
  assert.equal(nextMode('system'), 'light');
  assert.equal(nextMode('light'), 'dark');
  assert.equal(nextMode('dark'), 'system');
});
