import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, slash, drainEvents, versusWinner, CFG } from '../../src/games/fruit-slice/slice.js';
import { assignPlayers } from '../../src/games/fruit-slice/hands.js';

const DT = 1 / 60;

test('both halves throw the same fruit at the same moments, whatever each player cuts', () => {
  const seed = 1234, fieldW = 889;
  const a = createGame({ mode: 'timed', seed, fieldW });
  const b = createGame({ mode: 'timed', seed, fieldW });
  const la = [], lb = [];
  for (let i = 0; i < 45 / DT; i++) {
    step(a, DT); step(b, DT);
    // player A cuts everything it can, player B does nothing
    for (const it of [...a.items]) if (!it.bomb && it.vy > 0) slash(a, 'A', it.x - 100, it.y, it.x + 100, it.y, 0.03);
    for (const e of drainEvents(a)) if (e.type === 'launch') la.push([a.t.toFixed(4), e.item.type, e.item.x.toFixed(3), e.item.vy.toFixed(3)]);
    for (const e of drainEvents(b)) if (e.type === 'launch') lb.push([b.t.toFixed(4), e.item.type, e.item.x.toFixed(3), e.item.vy.toFixed(3)]);
  }
  assert.ok(la.length > 30);
  assert.deepEqual(la, lb);
  assert.ok(a.score > b.score);
});

test('the higher score wins; equal scores are a draw', () => {
  const g = (score) => ({ score });
  assert.equal(versusWinner([g(120), g(80)]), 0);
  assert.equal(versusWinner([g(80), g(120)]), 1);
  assert.equal(versusWinner([g(50), g(50)]), -1);
});

test('both games of a match end together after the timed length', () => {
  const a = createGame({ mode: 'timed', seed: 5, fieldW: 889 });
  const b = createGame({ mode: 'timed', seed: 5, fieldW: 889 });
  let n = 0;
  while (!(a.over && b.over) && n++ < 10000) { step(a, DT); step(b, DT); }
  assert.equal(a.over, true); assert.equal(b.over, true);
  assert.ok(Math.abs(a.t - CFG.timedLength) < 0.05);
});

// raw (unmirrored) shoulder x positions; the picture is mirrored, so raw x 0.75 shows on the left of the screen
const body = (shoulderX, width = 0.15, vis = 0.9) => {
  const pts = Array.from({ length: 33 }, () => ({ x: shoulderX, y: 0.5, visibility: vis }));
  pts[11] = { x: shoulderX + width / 2, y: 0.4, visibility: vis };
  pts[12] = { x: shoulderX - width / 2, y: 0.4, visibility: vis };
  return pts;
};

test('the person on the left of the screen is player 1, on the right player 2', () => {
  const left = body(0.75), right = body(0.25);
  assert.deepEqual(assignPlayers([right, left]), [left, right]);
});

test('one person: only their half is filled', () => {
  const right = body(0.3);
  assert.deepEqual(assignPlayers([right]), [null, right]);
  assert.deepEqual(assignPlayers([]), [null, null]);
});

test('in each half the person closest to the camera counts, not a passer-by behind', () => {
  const near = body(0.7, 0.25), far = body(0.8, 0.08), p2 = body(0.2);
  assert.deepEqual(assignPlayers([far, p2, near]), [near, p2]);
});

test('a body whose shoulders the camera cannot see is ignored', () => {
  assert.deepEqual(assignPlayers([body(0.75, 0.15, 0.2)]), [null, null]);
});
