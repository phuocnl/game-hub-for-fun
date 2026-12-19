import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, jump, setLane, moveLane, drainEvents, nextObstacle, OBSTACLES, CFG, LANES, laneX } from '../../src/games/santa-dash/game.js';
import { JumpDetector } from '../../src/games/santa-dash/jump.js';
import { play } from './bot.js';

const DT = 1 / 60;
function withObstacle(type, lanes, z = -10) {
  const g = createGame({ seed: 1, spawn: false });
  g.obstacles.push({ id: 99, type, z, lanes, ...OBSTACLES[type], cleared: false, hit: false });
  return g;
}
function run(g, seconds, onFrame = () => {}) {
  const ev = [];
  for (let i = 0; i < seconds / DT; i++) { onFrame(g); step(g, DT); ev.push(...drainEvents(g).map((e) => e.type)); }
  return ev;
}

test('a gift tower cannot be jumped: staying or jumping in its lane is a hit', () => {
  const g = withObstacle('tower', [0]);
  run(g, 2);
  assert.equal(g.lives, CFG.lives - 1);
  const h = withObstacle('tower', [0]);
  run(h, 2, (s) => { if (nextObstacle(s).t < 0.25 && s.player.onGround) jump(s); if (s.pendingHit) jump(s); });
  assert.equal(h.lives, CFG.lives - 1);
});

test('changing lane passes a gift tower', () => {
  const g = withObstacle('tower', [-1, 0]);
  run(g, 2, (s) => { if (nextObstacle(s).t < 0.5) setLane(s, 1); });
  assert.equal(g.lives, CFG.lives);
  assert.equal(g.player.x, laneX(1));
});

test('a lane change just after touching the tower is forgiven (camera latency)', () => {
  const g = withObstacle('tower', [0]);
  const ev = run(g, 2, (s) => { if (s.pendingHit && s.pendingHit.timer < CFG.hitGrace - 0.05) setLane(s, -1); });
  assert.equal(g.lives, CFG.lives);
  assert.equal(g.saves, 1);
  assert.ok(ev.includes('save'));
});

test('low obstacles only hit in the lanes they block', () => {
  const g = withObstacle('snowman', [-1, 0]);
  setLane(g, 1);
  run(g, 2);
  assert.equal(g.lives, CFG.lives);
  const h = withObstacle('snowman', [-1, 0]);
  setLane(h, -1);
  run(h, 2);
  assert.equal(h.lives, CFG.lives - 1);
});

test('lanes clamp at the road edges and the slide takes a moment', () => {
  const g = createGame({ seed: 1, spawn: false });
  assert.equal(moveLane(g, -1), true);
  assert.equal(moveLane(g, -1), false, 'already in the left lane');
  assert.equal(g.player.lane, -1);
  step(g, DT);
  assert.ok(g.player.x < 0 && g.player.x > laneX(-1), 'still sliding after one frame');
  run(g, 0.2);
  assert.equal(g.player.x, laneX(-1));
  setLane(g, 5);
  assert.equal(g.player.lane, 1);
});

test('gifts are collected only in their own lane', () => {
  const g = createGame({ seed: 1, spawn: false });
  g.pickups.push({ id: 1, z: -5, y: 0.7, lane: 1 }, { id: 2, z: -5, y: 0.7, lane: 0 });
  run(g, 1);
  assert.equal(g.gifts, 1);
});

test('nextObstacle looks only at your lane and points to the nearest free lane', () => {
  const g = withObstacle('tower', [0, 1]);
  const n = nextObstacle(g);
  assert.equal(n.tall, true);
  assert.equal(n.free, -1);
  setLane(g, -1);
  assert.equal(nextObstacle(g).t, Infinity);
});

test('spawned towers always leave a free lane; low obstacles block at least 2 lanes', () => {
  const g = createGame({ seed: 31 });
  const seen = new Map();
  run(g, 120, (s) => { play(s); for (const o of s.obstacles) seen.set(o.id, o); });
  const all = [...seen.values()];
  const towers = all.filter((o) => o.tall);
  assert.ok(towers.length >= 5, `towers: ${towers.length}`);
  for (const o of towers) assert.ok(o.lanes.length < 3);
  for (const o of all.filter((o) => !o.tall && !o.high)) assert.ok(o.lanes.length >= 2);
  assert.equal(g.lives, CFG.lives, 'a player who jumps, ducks and changes lane survives');
  assert.ok(g.laneChanges > 0);
});

test('a player who never changes lane gets caught by towers', () => {
  const g = createGame({ seed: 32 });
  run(g, 120, (s) => { const n = nextObstacle(s); if (!n.tall) play(s); });
  assert.ok(g.lives < CFG.lives);
});

// ---- camera lean detection ----

/** Standing pose; `tilt` shifts the shoulders sideways in raw image x (torso 0.2). */
function pose({ hipY = 0.55, tilt = 0, base = 0.01 } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const sh = hipY - 0.2;
  const set = (i, x, y) => { lm[i] = { x, y, visibility: 0.99 }; };
  set(0, 0.5 + base + tilt, sh - 0.12);
  set(11, 0.44 + base + tilt, sh); set(12, 0.56 + base + tilt, sh);
  set(23, 0.46, hipY); set(24, 0.54, hipY); set(27, 0.47, 0.95); set(28, 0.53, 0.95);
  return lm;
}
function calibrated() {
  const d = new JumpDetector();
  let t = 0;
  for (; t <= 3000; t += 33) d.update(pose(), t);
  assert.equal(d.calibrated, true);
  return { d, t };
}
function hold(d, t, opts, ms) {
  const ev = [];
  let r;
  for (const end = t + ms; t <= end; t += 33) { r = d.update(pose(opts), t); if (r.event) ev.push(r.event); }
  return { ev, t, r };
}

test('leaning sideways moves the side; upright returns to the middle', () => {
  let { d, t } = calibrated();
  // Raw x grows to the LEFT of the mirrored screen: +tilt = leaning screen-left
  let h = hold(d, t, { tilt: 0.08 }, 300); // 40% of the torso
  assert.equal(h.r.side, -1);
  assert.deepEqual(h.ev, ['lean']);
  h = hold(d, h.t, { tilt: 0 }, 300);
  assert.equal(h.r.side, 0);
  h = hold(d, h.t, { tilt: -0.08 }, 300);
  assert.equal(h.r.side, 1);
  assert.equal(d.leans, 2);
});

test('a small sway or a natural standing tilt is not a lean', () => {
  let { d, t } = calibrated(); // calibrated with a constant offset (base) in the shoulders
  const h = hold(d, t, { tilt: 0.03 }, 500); // 15% of the torso
  assert.equal(h.r.side, 0);
  assert.deepEqual(h.ev, []);
});

test('leaning does not fire jumps or ducks, and a jump while leaning still counts', () => {
  let { d, t } = calibrated();
  let h = hold(d, t, { tilt: 0.08 }, 400);
  assert.deepEqual(h.ev, ['lean']);
  const ev = [];
  t = h.t;
  for (const y of [0.53, 0.5, 0.47, 0.45, 0.47, 0.5, 0.53, 0.55, 0.55]) {
    const r = d.update(pose({ hipY: y, tilt: 0.08 }), t); t += 33;
    if (r.event) ev.push(r.event);
  }
  assert.deepEqual(ev, ['jump']);
  assert.equal(d.side, -1);
});
