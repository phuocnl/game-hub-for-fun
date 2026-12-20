import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CFG, createGame, step, drainEvents, handsNear, multiplier, throwGap, flightTime, versusWinner, toBody, toField, ballProgress,
} from '../../src/games/snow-guard/snow.js';

const DT = 1 / 60;

/** Plays until the game ends or maxT, with hands chosen each step from the balls in the air. */
function play(s, handsFor, maxT = 600) {
  const events = [];
  while (!s.over && s.t < maxT) {
    step(s, DT, handsFor(s));
    events.push(...drainEvents(s));
  }
  return events;
}

/** Balls a player would reach for now: not ice, landing within the next moment. */
const due = (s, within = 0.35) => s.balls.filter((b) => b.kind !== 'ice' && b.hitAt - s.t < within).sort((a, b) => a.hitAt - b.hitAt);
/** A perfect two-handed player: both hands on the next ball, or one hand each on the next two. */
const perfect = (s) => {
  const [a, b] = due(s);
  if (!a) return [];
  if (!b || a.kind === 'big') return [{ u: a.u, v: a.v }, { u: a.u + 0.1, v: a.v }];
  return [{ u: a.u, v: a.v }, { u: b.u, v: b.v }];
};
/** Covers every ball that is about to land and is not ice, two hands each (more than a person has, to test the rules). */
const allHands = (s) => due(s).flatMap((b) => [{ u: b.u, v: b.v }, { u: b.u, v: b.v + 0.05 }]);

test('a game with the same seed throws the same balls', () => {
  const a = createGame({ seed: 7 }), b = createGame({ seed: 7 });
  const ea = play(a, allHands, 90).filter((e) => e.type === 'throw').map((e) => [e.ball.kind, e.ball.u, e.ball.v, e.ball.hitAt]);
  const eb = play(b, allHands, 90).filter((e) => e.type === 'throw').map((e) => [e.ball.kind, e.ball.u, e.ball.v, e.ball.hitAt]);
  assert.ok(ea.length > 30);
  assert.deepEqual(ea, eb);
});

test('versus: both players face identical throws whatever they do', () => {
  const a = createGame({ versus: true, seed: 99 }), b = createGame({ versus: true, seed: 99 });
  const ta = play(a, allHands).filter((e) => e.type === 'throw').map((e) => e.ball.u);
  const tb = play(b, () => []).filter((e) => e.type === 'throw').map((e) => e.ball.u);
  assert.deepEqual(ta, tb);
});

test('doing nothing: snowballs hit you and the game ends after 3 hits', () => {
  const s = createGame({ seed: 1 });
  const ev = play(s, () => []);
  assert.ok(s.over);
  assert.equal(s.lives, 0);
  assert.equal(ev.filter((e) => e.type === 'hit' || e.type === 'hurt').length, CFG.lives);
  assert.equal(s.score, 0);
});

test('blocking every ball keeps all lives, builds the combo and never touches ice', () => {
  const s = createGame({ seed: 3 });
  const ev = play(s, allHands, 120);
  assert.equal(s.lives, CFG.lives);
  assert.equal(s.hits, 0);
  assert.ok(s.blocked > 50, `blocked ${s.blocked}`);
  assert.ok(s.iceDodged > 0, 'some ice was thrown and left alone');
  assert.ok(ev.some((e) => e.type === 'catch'), 'a gift was caught');
  assert.ok(s.bestStreak >= CFG.comboStep * 3);
  assert.ok(ev.some((e) => e.type === 'block' && e.points === CFG.points.snow * CFG.comboMax), 'combo reaches the top multiplier');
});

test('a perfect real player with two hands can survive a long time', () => {
  const s = createGame({ seed: 11 });
  play(s, perfect, 90);
  assert.ok(!s.over || s.t > 60, `lasted ${s.t.toFixed(1)} s`);
  assert.ok(s.blocked > 40);
});

test('touching an ice ball hurts', () => {
  const s = createGame({ seed: 5 });
  // touch everything, ice included
  const ev = play(s, (g) => g.balls.flatMap((b) => [{ u: b.u, v: b.v }, { u: b.u, v: b.v }]), 300);
  const hurt = ev.filter((e) => e.type === 'hurt');
  assert.ok(hurt.length > 0);
  assert.ok(hurt.every((e) => e.ball.kind === 'ice'));
  assert.ok(s.over);
});

test('a big ball needs two hands; one is enough in mouse play', () => {
  const big = { kind: 'big', u: 0, v: 0.2 };
  assert.equal(handsNear(big, [{ u: 0, v: 0.2 }]), 1);
  assert.equal(handsNear(big, [{ u: 0.3, v: 0.2 }, { u: -0.3, v: 0.3 }]), 2);
  for (const oneHand of [false, true]) {
    const s = createGame({ seed: 1, oneHand });
    s.nextAt = Infinity;
    s.balls.push({ id: 1, ...big, start: 0, hitAt: 0.5, near: 0, touched: false });
    while (s.balls.length) step(s, DT, [{ u: 0, v: 0.2 }]);
    const e = drainEvents(s).find((x) => x.type === 'block' || x.type === 'hit');
    assert.equal(e.type, oneHand ? 'block' : 'hit', `oneHand=${oneHand}`);
  }
});

test('a hand that left the spot just before impact still blocks (camera lag), an early one does not', () => {
  const run = (leaveBefore) => {
    const s = createGame({ seed: 1 });
    s.nextAt = Infinity;
    s.balls.push({ id: 1, kind: 'snow', u: 1, v: 0, start: 0, hitAt: 1, near: 0, touched: false });
    while (s.balls.length) step(s, DT, s.t < 1 - leaveBefore ? [{ u: 1, v: 0 }] : [{ u: -1, v: 0 }]);
    return drainEvents(s).find((x) => x.type === 'block' || x.type === 'hit').type;
  };
  assert.equal(run(0.1), 'block');
  assert.equal(run(0.5), 'hit');
});

test('a hand only near the ball long before it lands does not count', () => {
  const s = createGame({ seed: 1 });
  s.nextAt = Infinity;
  s.balls.push({ id: 1, kind: 'gift', u: 1.5, v: 0, start: 0, hitAt: 1.5, near: 0, touched: false });
  while (s.balls.length) step(s, DT, s.t < 0.6 ? [{ u: 1.5, v: 0 }] : []);
  assert.equal(drainEvents(s).find((x) => x.type === 'catch' || x.type === 'gone').type, 'gone');
  assert.equal(s.lives, CFG.lives, 'a missed gift costs nothing');
});

test('two balls thrown together are aimed apart', () => {
  let pairs = 0;
  for (let seed = 1; seed < 20; seed++) {
    const s = createGame({ seed });
    const throws = play(s, allHands, 150).filter((e) => e.type === 'throw').map((e) => e.ball);
    for (let i = 1; i < throws.length; i++) {
      const a = throws[i - 1], b = throws[i];
      if (a.hitAt !== b.hitAt) continue;
      pairs++;
      assert.ok(Math.hypot(a.u - b.u, a.v - b.v) >= CFG.minApart, `seed ${seed}`);
    }
  }
  assert.ok(pairs > 10, `pairs ${pairs}`);
});

test('spots are within reach of a hand', () => {
  const s = createGame({ seed: 8 });
  for (const b of play(s, allHands, 200).filter((e) => e.type === 'throw').map((e) => e.ball)) {
    assert.ok(Math.abs(b.u) <= 1.9 && b.v >= -1.45 && b.v <= 0.95, `${b.kind} ${b.u} ${b.v}`);
  }
});

test('versus match lasts its time, has no lives and every ball lands before the end', () => {
  const s = createGame({ versus: true, seed: 2 });
  const ev = play(s, () => []);
  assert.ok(s.over);
  assert.ok(s.t >= CFG.versusTime && s.t < CFG.versusTime + 0.1);
  assert.equal(s.lives, CFG.lives, 'hits do not cost lives in versus');
  assert.ok(ev.filter((e) => e.type === 'hit').length > 20);
});

test('pace speeds up and stops at its limits', () => {
  assert.equal(throwGap(0), CFG.gapStart);
  assert.ok(throwGap(10) < throwGap(0));
  assert.equal(throwGap(1000), CFG.gapMin);
  assert.equal(flightTime(1000), CFG.flightMin);
});

test('multiplier grows every 10 and caps', () => {
  assert.equal(multiplier(0), 1);
  assert.equal(multiplier(9), 1);
  assert.equal(multiplier(10), 2);
  assert.equal(multiplier(500), CFG.comboMax);
});

test('winner, draw', () => {
  assert.equal(versusWinner([{ score: 5 }, { score: 3 }]), 0);
  assert.equal(versusWinner([{ score: 1 }, { score: 3 }]), 1);
  assert.equal(versusWinner([{ score: 3 }, { score: 3 }]), -1);
});

test('field and body units convert both ways', () => {
  const anchor = { x: 800, y: 420, sw: 150 };
  const [b] = toBody([{ x: 950, y: 270 }], anchor);
  assert.deepEqual(b, { u: 1, v: -1 });
  assert.deepEqual(toField(b, anchor), { x: 950, y: 270 });
  assert.equal(ballProgress({ t: 1 }, { start: 0, hitAt: 2 }), 0.5);
});

