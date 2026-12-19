import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapToField, handCenter, mainBody, HandTracker, HAND_POINTS } from '../../src/shared/body.js';
import { createGame, slash, TYPES } from '../../src/games/fruit-slice/slice.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('mapping mirrors the picture: the right edge of the raw frame is the left of the screen', () => {
  const p = mapToField(1, 0.5, 4 / 3, 4000 / 3, 1000);
  close(p.x, 0, 1e-3);
  const q = mapToField(0, 0.5, 4 / 3, 4000 / 3, 1000);
  close(q.x, 4000 / 3, 1e-3);
});

test('4:3 camera on a 16:9 screen is cropped top and bottom, like CSS object-fit: cover', () => {
  const W = 1777.78, H = 1000;
  const mid = mapToField(0.5, 0.5, 4 / 3, W, H);
  close(mid.x, W / 2, 1e-3); close(mid.y, H / 2, 1e-3);
  const top = mapToField(0.5, 0, 4 / 3, W, H);
  assert.ok(top.y < 0, 'the top of the frame is above the screen');
  const left = mapToField(1, 0.5, 4 / 3, W, H);
  close(left.x, 0, 1e-3);
});

test('portrait screen crops the sides instead', () => {
  const W = 560, H = 1000;
  const p = mapToField(0.5, 0, 4 / 3, W, H);
  close(p.y, 0, 1e-6);
  assert.ok(mapToField(1, 0.5, 4 / 3, W, H).x < 0);
});

const lm = (over = {}) => {
  // Hands (15–20) start hidden; each test shows the ones it needs.
  const pts = Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: 0.5, visibility: i >= 15 && i <= 20 ? 0 : 0.9 }));
  pts[11] = { x: 0.6, y: 0.4, visibility: 0.9 }; pts[12] = { x: 0.4, y: 0.4, visibility: 0.9 };
  for (const [i, p] of Object.entries(over)) pts[i] = { visibility: 0.9, ...p };
  return pts;
};

test('hand center needs two visible points of the hand', () => {
  const pts = lm({ 15: { x: 0.7, y: 0.3 }, 17: { x: 0.72, y: 0.28 }, 19: { x: 0.71, y: 0.26, visibility: 0.1 } });
  const c = handCenter(pts, HAND_POINTS.a);
  close(c.x, 0.71); close(c.y, 0.29);
  const hidden = lm({ 15: { visibility: 0.9 }, 17: { visibility: 0.1 }, 19: { visibility: 0.1 } });
  assert.equal(handCenter(hidden, HAND_POINTS.a), null);
});

test('main body is the one with the widest shoulders', () => {
  const near = lm({ 11: { x: 0.8, y: 0.4 }, 12: { x: 0.2, y: 0.4 } });
  const far = lm({ 11: { x: 0.55, y: 0.4 }, 12: { x: 0.45, y: 0.4 } });
  assert.equal(mainBody([far, near]), near);
  assert.equal(mainBody([]), null);
});

/** Body with its left hand (indices 15/17/19) at raw (x, y). */
const withRight = (x, y) => lm({ 15: { x, y }, 17: { x, y }, 19: { x, y } });

test('a resting hand with camera jitter never moves fast enough to cut', () => {
  const tr = new HandTracker();
  const s = createGame({ seed: 1 });
  let cuts = 0, t = 0;
  for (let i = 0; i < 300; i++) {
    t += 1 / 30;
    const j = () => (Math.random() - 0.5) * 0.01; // ±0.5% of the frame per sample
    for (const m of tr.update(withRight(0.5 + j(), 0.5 + j()), t, 4 / 3, 1777, 1000)) {
      s.items = [{ id: i, type: 'apple', r: TYPES.apple.r, x: m.x1, y: m.y1, vx: 0, vy: 0, risen: true }];
      cuts += slash(s, m.hand, m.x0, m.y0, m.x1, m.y1, m.dt).length;
    }
  }
  assert.equal(cuts, 0);
});

test('a real swing across a third of the frame in 0.3 s cuts a fruit on its path', () => {
  const tr = new HandTracker();
  const s = createGame({ seed: 1 });
  s.items = [{ id: 1, type: 'apple', r: TYPES.apple.r, ...mapToField(0.5, 0.5, 4 / 3, 1777, 1000), vx: 0, vy: 0, risen: true }];
  let t = 0, cut = 0;
  for (let i = 0; i <= 9; i++) {
    t += 1 / 30;
    const x = 0.33 + (0.34 * i) / 9;
    for (const m of tr.update(withRight(x, 0.5), t, 4 / 3, 1777, 1000)) cut += slash(s, m.hand, m.x0, m.y0, m.x1, m.y1, m.dt).length;
  }
  assert.equal(cut, 1);
});

test('a hand that disappears and comes back far away does not slash across the screen', () => {
  const tr = new HandTracker();
  assert.equal(tr.update(withRight(0.2, 0.5), 0, 4 / 3, 1777, 1000).length, 0);
  assert.equal(tr.update(lm({ 15: { visibility: 0 }, 17: { visibility: 0 }, 19: { visibility: 0 } }), 0.03, 4 / 3, 1777, 1000).length, 0);
  assert.equal(tr.update(withRight(0.8, 0.5), 0.06, 4 / 3, 1777, 1000).length, 0, 'fresh trail after losing the hand');
  assert.equal(tr.update(withRight(0.8, 0.5), 0.5, 4 / 3, 1777, 1000).length, 0, 'fresh trail after a long gap');
});

// ---- jointToField ----
import { jointToField, PresenceWatch, screenHands } from '../../src/shared/body.js';

test('a joint maps like any other point, and a hidden joint gives null', () => {
  const pts = lm({ 0: { x: 0.25, y: 0.5 } });
  const p = jointToField(pts, 0, 4 / 3, 4000 / 3, 1000);
  close(p.x, 1000, 1e-6); close(p.y, 500, 1e-6);
  assert.equal(jointToField(pts, 15, 4 / 3, 1333, 1000), null, 'hands start hidden in lm()');
  assert.equal(jointToField(null, 0, 4 / 3, 1333, 1000), null);
});

// ---- PresenceWatch ----
test('a player out of view for more than a second is missing; a short blink is not', () => {
  const w = new PresenceWatch(1);
  w.reset(10);
  w.update([{}], 10);
  w.update([null], 10.5);
  assert.equal(w.missing(10.5), -1);
  w.update([null], 11.2);
  assert.equal(w.missing(11.2), 0);
});

test('play resumes only after every player has been back for a moment', () => {
  const w = new PresenceWatch(2);
  w.reset(0);
  w.update([{}, null], 3);
  assert.equal(w.missing(3), 1, 'player 2 never showed up');
  w.update([{}, {}], 3.1);
  assert.equal(w.allBack(3.3), false, 'not yet: back for only 0.2 s');
  w.update([{}, {}], 3.8);
  assert.equal(w.allBack(3.8), true);
  w.update([{}, null], 3.9);
  assert.equal(w.allBack(3.9), false, 'leaving again resets the wait');
});

test('reset starts the clock fresh, so menu time does not count as gone', () => {
  const w = new PresenceWatch(1);
  w.reset(100);
  assert.equal(w.missing(100.5), -1);
});

test('hand sides follow where the shoulders appear on the mirrored screen, not landmark labels', () => {
  // shoulder 11 at raw x 0.6 shows at screen x 0.4: its hand family (15, 17, 19) is on the left
  assert.deepEqual(screenHands(lm({ 11: { x: 0.6, y: 0.4 }, 12: { x: 0.4, y: 0.4 } })).screenLeft, HAND_POINTS.a);
  // the same person with labels swapped
  assert.deepEqual(screenHands(lm({ 11: { x: 0.4, y: 0.4 }, 12: { x: 0.6, y: 0.4 } })).screenLeft, HAND_POINTS.b);
});

test('the tracker names a hand by its screen side', () => {
  const tr = new HandTracker();
  const pts = lm({ 11: { x: 0.6, y: 0.4 }, 12: { x: 0.4, y: 0.4 }, 15: { x: 0.8, y: 0.5 }, 17: { x: 0.8, y: 0.5 }, 19: { x: 0.8, y: 0.5 } });
  tr.update(pts, 0, 4 / 3, 1333, 1000);
  const [p] = tr.points();
  assert.equal(p.hand, 'screenLeft');
  assert.ok(p.x < 1333 / 2, 'and it is drawn on the left');
});
