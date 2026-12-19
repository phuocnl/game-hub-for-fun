import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, jump, setDuck, duckTap, drainEvents, nextObstacle, OBSTACLES, CFG } from '../../src/games/santa-dash/game.js';
import { JumpDetector } from '../../src/games/santa-dash/jump.js';
import { play } from './bot.js';

const DT = 1 / 60;

/** A game with no random spawns and one garland `z` metres ahead. */
function withArch(z = -10) {
  const g = createGame({ seed: 1, spawn: false });
  g.obstacles.push({ id: 99, type: 'arch', z, lanes: [-1, 0, 1], ...OBSTACLES.arch, cleared: false, hit: false });
  return g;
}
function run(g, seconds, onFrame = () => {}) {
  const ev = [];
  for (let i = 0; i < seconds / DT; i++) { onFrame(g); step(g, DT); ev.push(...drainEvents(g).map((e) => e.type)); }
  return ev;
}

test('running into a garland standing up is a hit', () => {
  const g = withArch();
  run(g, 2);
  assert.equal(g.lives, CFG.lives - 1);
});

test('ducking under a garland passes it', () => {
  const g = withArch();
  setDuck(g, true);
  const ev = run(g, 2);
  assert.equal(g.lives, CFG.lives);
  assert.ok(ev.includes('duck'));
});

test('jumping into a garland is a hit, and a late jump does not save you', () => {
  const g = withArch();
  run(g, 2, (s) => { if (nextObstacle(s).t < 0.2 && s.player.onGround) jump(s); });
  assert.equal(g.lives, CFG.lives - 1);
  const h = withArch();
  run(h, 2, (s) => { if (s.pendingHit) jump(s); });
  assert.equal(h.lives, CFG.lives - 1);
});

test('a duck that starts just after touching the garland is forgiven (camera latency)', () => {
  const g = withArch();
  const ev = run(g, 2, (s) => { if (s.pendingHit && s.pendingHit.timer < CFG.hitGrace - 0.05) setDuck(s, true); });
  assert.equal(g.lives, CFG.lives);
  assert.equal(g.saves, 1);
  assert.ok(ev.includes('save'));
});

test('ducking does not help against low obstacles', () => {
  const g = createGame({ seed: 1, spawn: false });
  g.obstacles.push({ id: 98, type: 'snowman', z: -10, lanes: [-1, 0, 1], ...OBSTACLES.snowman, cleared: false, hit: false });
  setDuck(g, true);
  run(g, 2);
  assert.equal(g.lives, CFG.lives - 1);
});

test('a swipe duck lasts a moment, then Santa stands up', () => {
  const g = createGame({ seed: 1, spawn: false });
  duckTap(g);
  assert.equal(g.player.ducking, true);
  run(g, CFG.duckTap - 0.1);
  assert.equal(g.player.ducking, true);
  run(g, 0.2);
  assert.equal(g.player.ducking, false);
});

test('ducking in the air brings Santa down faster', () => {
  const air = (duck) => {
    const g = createGame({ seed: 1, spawn: false });
    jump(g);
    let t = 0;
    run(g, 0.15);
    setDuck(g, duck);
    while (!g.player.onGround) { step(g, DT); t += DT; }
    return t;
  };
  assert.ok(air(true) < air(false) * 0.7);
});

test('garlands appear after a calm start, and only when enabled', () => {
  const g = createGame({ seed: 21 });
  let firstArch = Infinity;
  run(g, 90, (s) => { play(s); for (const o of s.obstacles) if (o.high) firstArch = Math.min(firstArch, s.dist - o.z); });
  assert.ok(firstArch >= CFG.archFrom && firstArch < 400, `first at ${firstArch}`);
  assert.equal(g.lives, CFG.lives, 'a player who jumps and ducks right survives');
  assert.ok(g.ducks > 0);
  const off = createGame({ seed: 21, arches: false });
  run(off, 60, (s) => assert.ok(!s.obstacles.some((o) => o.high)));
});

test('a player who only ever jumps gets caught by garlands', () => {
  const g = createGame({ seed: 22 });
  run(g, 90, (s) => { const n = nextObstacle(s); if (n.t < 0.25 && s.player.onGround) jump(s); });
  assert.ok(g.lives < CFG.lives);
});

// ---- camera crouch detection ----

function pose(hipY, torso = 0.2) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const sh = hipY - torso;
  const set = (i, x, y) => { lm[i] = { x, y, visibility: 0.99 }; };
  set(0, 0.5, sh - 0.12); set(11, 0.44, sh); set(12, 0.56, sh);
  set(23, 0.46, hipY); set(24, 0.54, hipY); set(27, 0.47, 0.95); set(28, 0.53, 0.95);
  return lm;
}
function calibrated() {
  const d = new JumpDetector();
  let t = 0;
  for (; t <= 3000; t += 33) d.update(pose(0.55), t);
  assert.equal(d.calibrated, true);
  return { d, t };
}
/** Move the hips to `to` over `ms`, then hold for `hold` ms. Returns the events seen. */
function move(d, t0, from, to, ms, hold = 0) {
  const ev = [];
  let t = t0;
  for (; t <= t0 + ms; t += 33) {
    const r = d.update(pose(from + (to - from) * ((t - t0) / ms)), t);
    if (r.event) ev.push(r.event);
  }
  for (const end = t + hold; t <= end; t += 33) {
    const r = d.update(pose(to), t);
    if (r.event) ev.push(r.event);
  }
  return { ev, t };
}

test('a squat is detected as a duck and held while crouched', () => {
  let { d, t } = calibrated();
  // Squat: hips drop by 60% of the torso length
  const down = move(d, t, 0.55, 0.55 + 0.12, 300, 800);
  assert.deepEqual(down.ev, ['duck']);
  assert.equal(d.ducking, true);
  // Stand back up: no jump fires on the way up
  const up = move(d, down.t, 0.67, 0.55, 300, 300);
  assert.deepEqual(up.ev, []);
  assert.equal(d.ducking, false);
  assert.equal(d.ducks, 1);
});

test('a small knee bend (e.g. landing) is not a duck', () => {
  let { d, t } = calibrated();
  const r = move(d, t, 0.55, 0.55 + 0.025, 150, 100); // 12% of torso
  assert.deepEqual(r.ev, []);
  assert.equal(d.ducking, false);
});

test('no jump fires while crouched', () => {
  let { d, t } = calibrated();
  const r = move(d, t, 0.55, 0.69, 200, 300);
  assert.deepEqual(r.ev, ['duck']);
  const bob = move(d, r.t, 0.69, 0.62, 120, 0); // fast partial rise, still crouched
  assert.deepEqual(bob.ev, []);
});
