import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, setLane, drainEvents, score, multiplier, CFG } from '../../src/games/santa-dash/game.js';
import { play } from './bot.js';

const DT = 1 / 60;
function withPickup(kind, { lane = 0, z = -5, y = 0.9 } = {}) {
  const g = createGame({ seed: 1, spawn: false });
  g.pickups.push({ id: 7, kind, lane, z, y });
  return g;
}
function run(g, seconds, onFrame = () => {}) {
  const ev = [];
  for (let i = 0; i < seconds / DT; i++) { onFrame(g); step(g, DT); ev.push(...drainEvents(g)); }
  return ev;
}

test('a star doubles distance and gift points while it lasts, then runs out', () => {
  const g = withPickup('star');
  const ev = run(g, 1);
  assert.ok(ev.some((e) => e.type === 'star'));
  assert.equal(g.stars, 1);
  assert.equal(g.gifts, 0, 'a star is not a gift');
  assert.equal(multiplier(g), 2);

  // Same run without the star: the starred one is ahead by the distance covered under the star.
  const plain = createGame({ seed: 1, spawn: false });
  run(plain, 1);
  const before = score(g) - score(plain);
  run(g, 2); run(plain, 2);
  const gained = score(g) - score(plain) - before;
  assert.ok(gained >= Math.floor(g.speed * 2) - 2, `bonus over 2 s: ${gained}`);

  // A gift under the star is worth double
  g.pickups.push({ id: 8, kind: 'gift', lane: 0, z: -3, y: 0.9 });
  const b0 = g.bonus;
  run(g, 0.5);
  assert.equal(g.gifts, 1);
  assert.ok(g.bonus - b0 >= CFG.giftPoints, 'gift bonus under the star');

  const end = run(g, CFG.starTime);
  assert.ok(end.some((e) => e.type === 'starEnd'));
  assert.equal(multiplier(g), 1);
  const b1 = g.bonus;
  run(g, 1);
  assert.equal(g.bonus, b1, 'no bonus after the star runs out');
});

test('a heart gives a life back, never above the maximum', () => {
  const g = withPickup('heart');
  g.lives = 1;
  const ev = run(g, 1);
  assert.equal(g.lives, 2);
  assert.ok(ev.some((e) => e.type === 'heart' && e.gained));

  const full = withPickup('heart');
  const ev2 = run(full, 1);
  assert.equal(full.lives, CFG.maxLives);
  assert.ok(ev2.some((e) => e.type === 'heart' && !e.gained));
  assert.equal(full.bonus, CFG.giftPoints, 'a heart at full lives counts as a gift');
});

test('power-ups are only collected in their own lane', () => {
  const g = withPickup('heart', { lane: 1 });
  g.lives = 2;
  run(g, 1);
  assert.equal(g.lives, 2);
  const h = withPickup('heart', { lane: 1, z: -12 });
  h.lives = 2;
  run(h, 1.5, (s) => setLane(s, 1));
  assert.equal(h.lives, 3);
});

test('single player spawns spaced stars and hearts; hearts only while a life is missing', () => {
  const g = createGame({ seed: 41 });
  const seen = new Map();
  const livesAt = new Map();
  run(g, 150, (s) => {
    play(s);
    // Lose a life now and then so hearts can appear
    if (Math.floor(s.t) % 30 === 0 && s.lives > 1 && !livesAt.has(Math.floor(s.t))) { livesAt.set(Math.floor(s.t), 1); s.lives--; }
    for (const k of s.pickups) if (k.kind !== 'gift' && !seen.has(k.id)) seen.set(k.id, { ...k, lives: s.lives, at: s.dist - k.z });
  });
  const powers = [...seen.values()].sort((a, b) => a.at - b.at);
  assert.ok(powers.some((k) => k.kind === 'star'), 'stars spawn');
  assert.ok(powers.some((k) => k.kind === 'heart'), 'hearts spawn');
  for (const k of powers) assert.ok(k.at >= CFG.powerFrom - 1);
  for (let i = 1; i < powers.length; i++) assert.ok(powers[i].at - powers[i - 1].at >= CFG.powerGap - 1);
  for (const k of powers.filter((p) => p.kind === 'heart')) assert.ok(k.lives < CFG.maxLives);
  assert.ok(g.stars + g.hearts > 0, 'the bot picks some up');
  assert.ok(g.lives <= CFG.maxLives);
});

test('versus races have no power-ups', () => {
  const g = createGame({ seed: 41, versus: true });
  const kinds = new Set();
  run(g, 90, (s) => { play(s); for (const k of s.pickups) kinds.add(k.kind); });
  assert.deepEqual([...kinds], ['gift']);
});
