import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, jump, CFG, nextThreat, score, drainEvents, runSpeed, timeLeft } from '../../src/games/santa-dash/game.js';
import { assignPoses } from '../../src/games/santa-dash/jump.js';

const DT = 1 / 60;

function race(games, seconds, onFrame = () => {}) {
  for (let i = 0; i < seconds / DT; i++) {
    games.forEach((g, k) => onFrame(g, k));
    for (const g of games) { step(g, DT); drainEvents(g); }
    if (games.every((g) => g.over)) break;
  }
}

import { play as smart } from './bot.js';

test('a versus race ends on the clock, not on lives', () => {
  const g = createGame({ seed: 7, versus: true });
  race([g], CFG.versusTime + 5); // never jumps
  assert.equal(g.over, true);
  assert.ok(Math.abs(g.t - CFG.versusTime) < 0.05, `ended at ${g.t}`);
  assert.ok(g.hits > CFG.lives, 'hits keep coming but do not end the race');
  assert.equal(timeLeft(g), 0);
});

test('both racers get the same course from the same seed', () => {
  const a = createGame({ seed: 11, versus: true });
  const b = createGame({ seed: 11, versus: true });
  race([a, b], 20, smart);
  assert.deepEqual(a.obstacles.map((o) => [o.type, o.z]), b.obstacles.map((o) => [o.type, o.z]));
  assert.equal(score(a), score(b));
});

test('the player who jumps well beats the one who does not', () => {
  const good = createGame({ seed: 12, versus: true });
  const idle = createGame({ seed: 12, versus: true });
  race([good, idle], CFG.versusTime, (g, k) => { if (k === 0) smart(g); });
  assert.equal(good.hits, 0);
  assert.ok(idle.hits >= 10);
  assert.ok(score(good) > score(idle) + idle.hits * CFG.hitPenalty * 0.8);
  assert.ok(good.dist > idle.dist, 'stumbles cost distance too');
});

test('a hit makes the runner stumble for a moment, then speed recovers', () => {
  const g = createGame({ seed: 13, versus: true });
  let hitAt = -1;
  race([g], 30, (s) => { if (hitAt < 0 && s.hits === 1) hitAt = s.t; });
  assert.ok(hitAt > 0);
  const h = createGame({ seed: 13, versus: true });
  race([h], hitAt + 0.05);
  assert.ok(runSpeed(h) < h.speed, 'slower right after the hit');
  race([h], CFG.stumbleTime + 0.1, smart);
  assert.equal(runSpeed(h), h.speed);
});

test('score never goes below zero', () => {
  const g = createGame({ seed: 14, versus: true });
  g.hits = 50;
  assert.equal(score(g), 0);
});

test('single-player games are unchanged by the versus rules', () => {
  const g = createGame({ seed: 15 });
  assert.equal(timeLeft(g), Infinity);
  race([g], 200);
  assert.equal(g.lives, 0);
  assert.equal(score(g), Math.floor(g.dist) + g.gifts * CFG.giftPoints);
});

// ---- pose assignment ----

/** A standing body centred at raw image x = cx with the given torso length. */
function body(cx, torso = 0.2) {
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 0.9 }));
  lm[11] = { x: cx - 0.05, y: 0.4, visibility: 0.9 };
  lm[12] = { x: cx + 0.05, y: 0.4, visibility: 0.9 };
  lm[23] = { x: cx - 0.04, y: 0.4 + torso, visibility: 0.9 };
  lm[24] = { x: cx + 0.04, y: 0.4 + torso, visibility: 0.9 };
  return lm;
}

test('two players: left of the mirrored screen is player 1', () => {
  const onScreenLeft = body(0.75); // high raw x = left on the mirrored screen
  const onScreenRight = body(0.25);
  const [p1, p2] = assignPoses([onScreenRight, onScreenLeft], 2);
  assert.equal(p1, onScreenLeft);
  assert.equal(p2, onScreenRight);
});

test('two players: a lone person counts for the half they stand in', () => {
  const right = body(0.3);
  assert.deepEqual(assignPoses([right], 2), [null, right]);
  const left = body(0.8);
  assert.deepEqual(assignPoses([left], 2), [left, null]);
  assert.deepEqual(assignPoses([], 2), [null, null]);
});

test('one player: the closest (biggest) body wins over a passer-by', () => {
  const player = body(0.5, 0.25);
  const passerBy = body(0.2, 0.1);
  assert.deepEqual(assignPoses([passerBy, player], 1), [player]);
  assert.deepEqual(assignPoses([], 1), [null]);
});
