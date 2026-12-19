import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, jump, CFG, nextThreat, score, gapSeconds, drainEvents } from '../../src/games/santa-dash/game.js';
import { play } from './bot.js';

const DT = 1 / 60;

function run(g, seconds, onFrame = () => {}) {
  const events = [];
  for (let i = 0; i < seconds / DT; i++) {
    onFrame(g);
    step(g, DT);
    events.push(...drainEvents(g).map((e) => e.type));
    if (g.over) break;
  }
  return events;
}

test('doing nothing loses all lives, then the game ends', () => {
  const g = createGame({ seed: 1 });
  const events = run(g, 60);
  assert.equal(g.over, true);
  assert.equal(g.lives, 0);
  assert.equal(events.filter((e) => e === 'hit').length, CFG.lives);
});

test('jumping when an obstacle is near clears it', () => {
  const g = createGame({ seed: 2 });
  run(g, 120, play);
  assert.equal(g.over, false, 'a well-timed jumper survives two minutes');
  assert.equal(g.lives, CFG.lives);
  assert.ok(g.dist > 1500);
});

test('a slightly late jump is forgiven within the hit grace window', () => {
  const g = createGame({ seed: 3 });
  let saved = false;
  run(g, 20, (s) => {
    if (s.pendingHit && s.pendingHit.timer < CFG.hitGrace - 0.05 && !saved) {
      saved = jump(s);
    } else if (saved || s.dist > 100) {
      play(s);
    }
  });
  assert.ok(g.saves >= 1);
  assert.equal(g.lives, CFG.lives);
});

test('always jumping early (spamming) is not a free win', () => {
  const g = createGame({ seed: 4 });
  // Jump the instant you land, regardless of obstacles.
  run(g, 90, (s) => { if (s.player.onGround) jump(s); });
  // Constant hopping clears many obstacles by luck but not reliably.
  assert.ok(g.lives < CFG.lives || g.over, 'blind spamming should cost lives');
});

test('speed ramps up and gaps tighten, but always leave time to land', () => {
  const g = createGame({ seed: 5 });
  run(g, 200, play);
  assert.equal(g.speed, CFG.maxSpeed);
  const air = (2 * CFG.jumpVelocity) / CFG.gravity;
  assert.ok(gapSeconds(CFG.maxSpeed) > air + 0.2);
});

test('gifts add points', () => {
  const g = createGame({ seed: 6 });
  run(g, 60, play);
  assert.ok(g.gifts > 0);
  assert.equal(score(g), Math.floor(g.dist) + g.gifts * CFG.giftPoints + Math.floor(g.bonus));
  const v = createGame({ seed: 6, versus: true });
  run(v, 60, play);
  assert.equal(v.bonus, 0, 'no star bonus in versus');
});

test('demo mode spawns nothing', () => {
  const g = createGame({ seed: 7, spawn: false });
  run(g, 10);
  assert.equal(g.obstacles.length, 0);
  assert.equal(g.lives, CFG.lives);
});
