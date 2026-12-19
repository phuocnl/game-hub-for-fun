import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  POSES, CFG, classifyArm, readPose, screenBody, poseSkeleton, createGame, step, drainEvents,
  approachTime, wallProgress, versusWinner, matches,
} from '../../src/games/pose-wall/wall.js';

/**
 * Raw MediaPipe-style landmarks for a stick figure given in screen units (mirrored, x scaled by aspect).
 * leftLabel picks which landmark indices (11 or 12 family) end up on the left of the screen,
 * so tests prove the reading does not depend on MediaPipe's left/right labels.
 */
function toLandmarks(sk, aspect, { leftLabel = 12, hideWrists = false } = {}) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const raw = (p, vis = 0.95) => ({ x: 1 - p.x / aspect, y: p.y, visibility: vis });
  const L = leftLabel, R = leftLabel === 12 ? 11 : 12;
  pts[L] = raw(sk.left.shoulder); pts[L + 2] = raw(sk.left.elbow); pts[L + 4] = raw(sk.left.wrist, hideWrists ? 0.1 : 0.95);
  pts[R] = raw(sk.right.shoulder); pts[R + 2] = raw(sk.right.elbow); pts[R + 4] = raw(sk.right.wrist, hideWrists ? 0.1 : 0.95);
  pts[0] = raw(sk.head);
  return pts;
}

for (const aspect of [4 / 3, 16 / 9]) {
  for (const leftLabel of [11, 12]) {
    test(`every pose drawn on the wall reads back as itself (aspect ${aspect.toFixed(2)}, left = ${leftLabel})`, () => {
      for (const p of POSES) {
        const sk = poseSkeleton(p, aspect / 2, 0.45, 0.16);
        const got = readPose(toLandmarks(sk, aspect, { leftLabel }), aspect);
        assert.deepEqual(got, { left: p.left, right: p.right }, p.name);
      }
    });
  }
}

test('when the wrists are out of the picture the elbows still tell the pose', () => {
  for (const p of POSES) {
    const sk = poseSkeleton(p, 0.66, 0.5, 0.16);
    assert.deepEqual(readPose(toLandmarks(sk, 4 / 3, { hideWrists: true }), 4 / 3), { left: p.left, right: p.right }, p.name);
  }
});

const S = { x: 0, y: 0 }, sw = 1;
const at = (deg, len, outward = 1) => ({ x: Math.cos((deg * Math.PI) / 180) * len * outward, y: -Math.sin((deg * Math.PI) / 180) * len });

test('arm states by angle, both sides', () => {
  for (const o of [-1, 1]) {
    assert.equal(classifyArm(S, at(80, 1.3, o), sw, o), 'up');
    assert.equal(classifyArm(S, at(50, 1.3, o), sw, o), 'up', 'a Y-shaped arm counts as up');
    assert.equal(classifyArm(S, at(5, 1.3, o), sw, o), 'side');
    assert.equal(classifyArm(S, at(-85, 1.2, o), sw, o), 'down');
  }
});

test('in-between angles and folded arms give no state, so a vague pose never passes', () => {
  assert.equal(classifyArm(S, at(37, 1.3), sw, 1), null, 'between side and up');
  assert.equal(classifyArm(S, at(-40, 1.3), sw, 1), null, 'between side and down');
  assert.equal(classifyArm(S, at(0, 0.4), sw, 1), null, 'hand at the shoulder');
  assert.equal(classifyArm(S, at(170, 1.2), sw, 1), null, 'arm across the body');
});

test('no shoulders in view: no pose', () => {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  assert.equal(readPose(pts), null);
  assert.equal(screenBody(null), null);
});

// ---------------- game ----------------

const DT = 1 / 60;
/** Runs until the next judgement, feeding pose(tLeft) where tLeft = seconds until the wall arrives. */
function playWall(s, poseFor) {
  while (!s.over) {
    const target = s.wall?.pose;
    const left = s.wall ? s.wall.hitAt - s.t : Infinity;
    step(s, DT, target ? poseFor(target, left) : null);
    const ev = drainEvents(s).find((e) => e.type === 'pass' || e.type === 'fail');
    if (ev) return ev;
  }
}
const right = (p) => ({ left: p.left, right: p.right });
const wrong = (p) => ({ left: p.left === 'up' ? 'down' : 'up', right: p.right });

test('holding the pose early passes, and a long hold is perfect', () => {
  const s = createGame({ seed: 1 });
  const ev = playWall(s, (p) => right(p));
  assert.equal(ev.type, 'pass');
  assert.equal(ev.perfect, true);
  assert.equal(s.score, CFG.passPoints + CFG.perfectPoints);
});

test('striking the pose at the last instant is not enough', () => {
  const s = createGame({ seed: 1 });
  const ev = playWall(s, (p, left) => left < 0.1 ? right(p) : wrong(p));
  assert.equal(ev.type, 'fail');
  assert.equal(s.lives, CFG.lives - 1);
});

test('a short hold passes without "perfect"', () => {
  const s = createGame({ seed: 1 });
  const ev = playWall(s, (p, left) => left < 0.5 ? right(p) : wrong(p));
  assert.equal(ev.type, 'pass');
  assert.equal(ev.perfect, false);
});

test('camera lag: dropping the pose just before the wall still counts, dropping it earlier does not', () => {
  const ok = playWall(createGame({ seed: 1 }), (p, left) => left > 0.12 ? right(p) : wrong(p));
  assert.equal(ok.type, 'pass');
  const late = playWall(createGame({ seed: 1 }), (p, left) => left > 0.4 ? right(p) : wrong(p));
  assert.equal(late.type, 'fail');
});

test('one player: three missed walls end the game', () => {
  const s = createGame({ seed: 2 });
  for (let i = 0; i < 3; i++) assert.equal(playWall(s, () => null).type, 'fail');
  assert.equal(s.over, true);
  assert.equal(s.lives, 0);
});

test('a streak adds points for each wall in a row; a miss resets it', () => {
  const s = createGame({ seed: 3 });
  playWall(s, (p, l) => l < 0.6 ? right(p) : null);
  playWall(s, (p, l) => l < 0.6 ? right(p) : null);
  assert.equal(s.score, 2 * CFG.passPoints + CFG.streakPoints);
  playWall(s, () => null);
  assert.equal(s.streak, 0);
  assert.equal(s.bestStreak, 2);
});

test('walls come faster, but never faster than the minimum', () => {
  assert.equal(approachTime(0), CFG.approachStart);
  assert.ok(approachTime(5) < approachTime(0));
  assert.equal(approachTime(100), CFG.approachMin);
});

test('the same pose never comes twice in a row, and every pose shows up', () => {
  const s = createGame({ seed: 4 });
  const seen = [];
  for (let i = 0; i < 60; i++) { playWall(s, (p) => right(p)); }
  // replay walls from the events of a fresh game with the same seed
  const g = createGame({ seed: 4 });
  while (g.walls < 60) { step(g, DT, g.wall ? right(g.wall.pose) : null); for (const e of drainEvents(g)) if (e.type === 'wall') seen.push(e.wall.pose.id); }
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
  assert.equal(new Set(seen).size, POSES.length);
});

test('versus: both players get the same walls at the same moments, whatever they do', () => {
  const a = createGame({ versus: true, seed: 9 }), b = createGame({ versus: true, seed: 9 });
  const wa = [], wb = [];
  while (!(a.over && b.over)) {
    step(a, DT, a.wall ? right(a.wall.pose) : null); // a always right
    step(b, DT, null);                                 // b never moves
    for (const e of drainEvents(a)) if (e.type === 'wall') wa.push([e.wall.pose.id, e.wall.start.toFixed(3)]);
    for (const e of drainEvents(b)) if (e.type === 'wall') wb.push([e.wall.pose.id, e.wall.start.toFixed(3)]);
  }
  assert.deepEqual(wa, wb);
  assert.equal(wa.length, CFG.versusWalls);
  assert.equal(b.lives, CFG.lives, 'no lives lost in versus');
  assert.equal(versusWinner([a, b]), 0);
  assert.equal(versusWinner([b, b]), -1);
});

test('wall progress goes from 0 to 1 while it approaches', () => {
  const s = createGame({ seed: 5 });
  while (!s.wall) step(s, DT, null);
  assert.ok(wallProgress(s) < 0.05);
  while (s.wall && s.t < s.wall.hitAt - DT) step(s, DT, null);
  assert.ok(wallProgress(s) > 0.95);
});

test('matches needs both arms right', () => {
  assert.equal(matches({ left: 'up', right: 'up' }, POSES[0]), true);
  assert.equal(matches({ left: 'up', right: null }, POSES[0]), false);
  assert.equal(matches(null, POSES[0]), false);
});

import { PoseFilter } from '../../src/games/pose-wall/wall.js';

test('the pose filter ignores a single misread frame but follows a real change quickly', () => {
  const f = new PoseFilter();
  const Y = { left: 'up', right: 'up' };
  let t = 0, out;
  for (let i = 0; i < 10; i++) out = f.update(Y, (t += 1 / 30));
  assert.deepEqual(out, Y);
  out = f.update({ left: null, right: 'up' }, (t += 1 / 30)); // one bad frame
  assert.deepEqual(out, Y);
  out = f.update(Y, (t += 1 / 30));
  assert.deepEqual(out, Y);
  // a real change to T shows within about 0.15 s
  let changedAt = null;
  for (let i = 0; i < 10 && !changedAt; i++) { out = f.update({ left: 'side', right: 'side' }, (t += 1 / 30)); if (out.left === 'side' && out.right === 'side') changedAt = i + 1; }
  assert.ok(changedAt && changedAt <= 5, `changed after ${changedAt} frames`);
});

test('the pose filter drops to null when the player leaves', () => {
  const f = new PoseFilter();
  let t = 0;
  for (let i = 0; i < 5; i++) f.update({ left: 'up', right: 'up' }, (t += 1 / 30));
  let out;
  for (let i = 0; i < 6; i++) out = f.update(null, (t += 1 / 30));
  assert.equal(out, null);
});
