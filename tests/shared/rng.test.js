import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../src/shared/rng.js';

test('the same seed gives the same numbers, all in [0, 1)', () => {
  const a = rng(42), b = rng(42);
  for (let i = 0; i < 1000; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});

test('different seeds give different numbers', () => {
  const a = rng(1), b = rng(2);
  assert.notEqual(a(), b());
});
