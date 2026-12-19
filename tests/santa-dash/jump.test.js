import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JumpDetector, bodyMetrics } from '../../src/games/santa-dash/jump.js';

// Build a 33-point pose with shoulders/hips/ankles at the given heights (normalized, y down).
function pose({ hipY = 0.55, torso = 0.2, scale = 1, visibility = 0.99, ankles = true } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  const shoulderY = hipY - torso * scale;
  const set = (i, x, y, v = visibility) => { lm[i] = { x, y, z: 0, visibility: v }; };
  set(0, 0.5, shoulderY - 0.12 * scale);
  set(11, 0.44, shoulderY); set(12, 0.56, shoulderY);
  set(23, 0.46, hipY); set(24, 0.54, hipY);
  set(27, 0.47, hipY + 0.4 * scale, ankles ? visibility : 0.1);
  set(28, 0.53, hipY + 0.4 * scale, ankles ? visibility : 0.1);
  return lm;
}

function calibrate(d, opts = {}, fps = 30) {
  let t = 0;
  let out;
  for (let i = 0; i < fps * 3; i++) {
    t = i * (1000 / fps);
    out = d.update(pose(opts), t);
  }
  return { t, out };
}

test('bodyMetrics needs shoulders and hips', () => {
  assert.equal(bodyMetrics(null), null);
  assert.equal(bodyMetrics(pose({ visibility: 0.2 })), null);
  const m = bodyMetrics(pose());
  assert.ok(Math.abs(m.torso - 0.2) < 1e-9);
  assert.equal(m.feetVisible, true);
  assert.equal(bodyMetrics(pose({ ankles: false })).feetVisible, false);
});

test('calibration completes after standing still', () => {
  const d = new JumpDetector();
  const { out } = calibrate(d);
  assert.equal(d.calibrated, true);
  assert.equal(out.phase, 'ready');
  assert.ok(Math.abs(d.baseline - 0.55) < 1e-6);
});

test('moving during calibration restarts it', () => {
  const d = new JumpDetector();
  for (let i = 0; i < 60; i++) {
    const hipY = i % 10 < 5 ? 0.55 : 0.62; // bobbing well beyond tolerance
    d.update(pose({ hipY }), i * 33);
  }
  assert.equal(d.calibrated, false);
});

function jumpTrace(d, t0, { height = 0.35, torso = 0.2, scale = 1, fps = 30, airMs = 450 } = {}) {
  // Parabolic hip motion: rise by `height` torso lengths, then fall back.
  const events = [];
  const frames = Math.round((airMs / 1000) * fps);
  let t = t0;
  for (let i = 0; i <= frames + 6; i++) {
    t = t0 + i * (1000 / fps);
    const k = Math.min(1, i / frames);
    const rise = i <= frames ? 4 * k * (1 - k) * height : 0;
    const hipY = 0.55 - rise * torso * scale;
    const r = d.update(pose({ hipY, torso, scale }), t);
    if (r.event) events.push(r.event);
  }
  return { events, t };
}

test('a real jump fires exactly once', () => {
  const d = new JumpDetector();
  const { t } = calibrate(d);
  const { events } = jumpTrace(d, t + 33);
  assert.deepEqual(events, ['jump']);
});

test('jump detection is independent of distance to the camera', () => {
  for (const scale of [0.5, 1.6]) {
    const d = new JumpDetector();
    const { t } = calibrate(d, { torso: 0.2 * scale, hipY: 0.55 });
    const { events } = jumpTrace(d, t + 33, { torso: 0.2 * scale });
    assert.deepEqual(events, ['jump'], `scale ${scale}`);
  }
});

test('tiptoe or small bob does not count as a jump', () => {
  const d = new JumpDetector();
  const { t } = calibrate(d);
  const { events } = jumpTrace(d, t + 33, { height: 0.06 });
  assert.deepEqual(events, []);
});

test('two jumps in a row both register', () => {
  const d = new JumpDetector();
  const { t } = calibrate(d);
  const a = jumpTrace(d, t + 33);
  const b = jumpTrace(d, a.t + 200);
  assert.deepEqual([...a.events, ...b.events], ['jump', 'jump']);
});

test('works at a low 15 fps camera rate', () => {
  const d = new JumpDetector();
  const { t } = calibrate(d, {}, 15);
  const { events } = jumpTrace(d, t + 66, { fps: 15 });
  assert.deepEqual(events, ['jump']);
});

test('losing the player reports lost but keeps calibration', () => {
  const d = new JumpDetector();
  const { t } = calibrate(d);
  let r;
  for (let i = 1; i <= 30; i++) r = d.update(null, t + i * 33);
  assert.equal(r.phase, 'lost');
  assert.equal(d.calibrated, true);
});
