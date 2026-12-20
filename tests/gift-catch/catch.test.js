import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CFG, createGame, step, drainEvents, inSack, multiplier, dropGap, fallSpeed, versusWinner, sackFromBody, approach,
} from '../../src/games/gift-catch/catch.js';

const DT = 1 / 60;
const KEY_SPEED = 1.5; // lanes per second, the keyboard's sack speed

/** Plays with a sack chosen each step by sackFor(s), until over or maxT. */
function play(s, sackFor, maxT = 600) {
  const events = [];
  while (!s.over && s.t < maxT) {
    step(s, DT, sackFor(s));
    events.push(...drainEvents(s));
  }
  return events;
}

const arrival = (s, it) => (CFG.sackY - it.y) / it.vy;
// gifts first: a bonus (star, heart) is caught only when it happens to land in the sack
const wanted = (it) => it.kind === 'gift' || it.kind === 'big';

/** A bot moving at the keyboard's speed toward the next thing worth catching. */
const bot = (speed = KEY_SPEED, avoidCoal = true) => (s) => {
  const next = s.items.filter((it) => wanted(it) && it.y < CFG.sackY).sort((a, b) => arrival(s, a) - arrival(s, b))[0];
  let target = next ? next.u : s.sack;
  if (avoidCoal) {
    // coal about to land in the sack: step aside, toward the next gift's side
    const coal = s.items.find((it) => it.kind === 'coal' && it.y < CFG.sackY && arrival(s, it) < 0.25 && inSack(it.u, target));
    if (coal && !(next && arrival(s, next) < 0.25)) target = coal.u + (target >= coal.u ? 1 : -1) * (CFG.sackW / 2 + CFG.itemHalf + 0.02);
  }
  return approach(s.sack, target, speed, DT);
};

test('the same seed drops the same things', () => {
  const a = createGame({ seed: 5 }), b = createGame({ seed: 5 });
  const da = play(a, bot(), 60).filter((e) => e.type === 'drop').map((e) => [e.item.kind, e.item.u]);
  const db = play(b, bot(), 60).filter((e) => e.type === 'drop').map((e) => [e.item.kind, e.item.u]);
  assert.ok(da.length > 50);
  assert.deepEqual(da, db);
});

test('versus: both players get identical drops whatever they do', () => {
  const a = createGame({ versus: true, seed: 12 }), b = createGame({ versus: true, seed: 12 });
  const da = play(a, bot()).filter((e) => e.type === 'drop').map((e) => [e.item.kind, e.item.u]);
  const db = play(b, () => 0).filter((e) => e.type === 'drop').map((e) => [e.item.kind, e.item.u]);
  assert.deepEqual(da, db);
  assert.ok(!da.some(([k]) => k === 'heart'), 'no hearts in versus');
});

test('every gift can be reached at keyboard speed', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const s = createGame({ seed });
    const ev = play(s, bot(KEY_SPEED, false), 120);
    assert.equal(ev.filter((e) => e.type === 'miss').length, 0, `seed ${seed} missed a gift at ${s.t.toFixed(1)} s`);
  }
});

test('a good player avoiding coal lasts long and scores well', () => {
  const s = createGame({ seed: 3 });
  play(s, bot(), 120);
  assert.ok(s.t >= 90, `lasted ${s.t.toFixed(1)} s`);
  assert.ok(s.caught > 100, `caught ${s.caught}`);
  assert.ok(s.bestStreak >= CFG.comboStep * 3);
});

test('standing still: gifts fall past and three of them end the game', () => {
  const s = createGame({ seed: 1 });
  const ev = play(s, () => 0);
  assert.ok(s.over);
  assert.equal(s.lives, 0);
  assert.ok(ev.filter((e) => e.type === 'miss').length >= 1);
});

test('catching coal costs a life (1 player) or points and the combo (versus)', () => {
  for (const versus of [false, true]) {
    const s = createGame({ versus, seed: 1 });
    s.nextAt = Infinity;
    s.score = 100; s.streak = 5;
    s.items.push({ id: 1, kind: 'coal', u: 0.5, y: CFG.sackY - 5, vy: 400 });
    step(s, DT, 0.5);
    const e = drainEvents(s).find((x) => x.type === 'coal');
    assert.ok(e, `versus=${versus}`);
    assert.equal(s.streak, 0);
    if (versus) { assert.equal(s.score, 100 - CFG.coalPenalty); assert.equal(s.lives, CFG.lives); } else { assert.equal(s.lives, CFG.lives - 1); assert.equal(s.score, 100); }
  }
});

test('coal points never go below zero', () => {
  const s = createGame({ versus: true, seed: 1 });
  s.nextAt = Infinity; s.score = 10;
  s.items.push({ id: 1, kind: 'coal', u: 0.5, y: CFG.sackY - 5, vy: 400 });
  step(s, DT, 0.5);
  assert.equal(s.score, 0);
});

test('a star doubles points for its time, then wears off', () => {
  const s = createGame({ seed: 1 });
  s.nextAt = Infinity;
  s.items.push({ id: 1, kind: 'star', u: 0.5, y: CFG.sackY - 1, vy: 300 });
  step(s, DT, 0.5);
  assert.ok(drainEvents(s).some((e) => e.type === 'star'));
  s.items.push({ id: 2, kind: 'gift', u: 0.5, y: CFG.sackY - 1, vy: 300 });
  step(s, DT, 0.5);
  assert.equal(drainEvents(s).find((e) => e.type === 'catch').points, CFG.points.gift * 2);
  while (s.starLeft > 0) step(s, DT, 0.5);
  s.items.push({ id: 3, kind: 'gift', u: 0.5, y: CFG.sackY - 1, vy: 300 });
  step(s, DT, 0.5);
  assert.equal(drainEvents(s).find((e) => e.type === 'catch').points, CFG.points.gift);
});

test('a heart gives a life back, never more than the start', () => {
  const s = createGame({ seed: 1 });
  s.nextAt = Infinity; s.lives = 2;
  s.items.push({ id: 1, kind: 'heart', u: 0.5, y: CFG.sackY - 1, vy: 300 });
  step(s, DT, 0.5);
  assert.equal(s.lives, 3);
  s.items.push({ id: 2, kind: 'heart', u: 0.5, y: CFG.sackY - 1, vy: 300 });
  step(s, DT, 0.5);
  assert.equal(s.lives, 3);
  assert.equal(drainEvents(s).filter((e) => e.type === 'catch').length, 1, 'a heart with full lives counts as a gift');
});

test('hearts only fall when a life is missing', () => {
  const s = createGame({ seed: 9 });
  const ev = play(s, (g) => { g.lives = CFG.lives; return bot()(g); }, 200);
  assert.ok(!ev.some((e) => e.type === 'drop' && e.item.kind === 'heart'));
});

test('things that miss the sack fall past; letting coal or stars fall costs nothing', () => {
  const s = createGame({ seed: 1 });
  s.nextAt = Infinity;
  s.items.push({ id: 1, kind: 'coal', u: 0.9, y: CFG.sackY - 1, vy: 600 }, { id: 2, kind: 'star', u: 0.9, y: CFG.sackY - 1, vy: 600 });
  while (s.items.length) step(s, DT, 0.2);
  assert.equal(s.lives, CFG.lives);
  assert.equal(s.streak, 0);
});

test('the sack stays inside the lane', () => {
  const s = createGame({ seed: 1 });
  step(s, DT, -3);
  assert.equal(s.sack, CFG.sackW / 2);
  step(s, DT, 9);
  assert.equal(s.sack, 1 - CFG.sackW / 2);
});

test('versus lasts its time, ends with an empty sky, never loses lives', () => {
  const s = createGame({ versus: true, seed: 4 });
  const ev = play(s, () => 0.5);
  assert.ok(s.over);
  assert.ok(s.t >= CFG.versusTime && s.t < CFG.versusTime + 0.2, `${s.t}`);
  assert.equal(s.lives, CFG.lives);
  assert.ok(ev.filter((e) => e.type === 'miss').length > 10);
});

test('things fall inside the margins', () => {
  const s = createGame({ seed: 2 });
  for (const e of play(s, bot(), 200).filter((x) => x.type === 'drop')) {
    assert.ok(e.item.u >= CFG.margin - 1e-9 && e.item.u <= 1 - CFG.margin + 1e-9);
  }
});

test('pace, multiplier and winner', () => {
  assert.equal(dropGap(0), CFG.gapStart);
  assert.equal(dropGap(10000), CFG.gapMin);
  assert.equal(fallSpeed(10000), CFG.fallMax);
  assert.equal(multiplier(0), 1);
  assert.equal(multiplier(CFG.comboStep), 2);
  assert.equal(multiplier(999), CFG.comboMax);
  assert.equal(versusWinner([{ score: 2 }, { score: 2 }]), -1);
  assert.equal(versusWinner([{ score: 3 }, { score: 2 }]), 0);
});

test('body position maps to the sack, amplified around the lane centre', () => {
  assert.equal(sackFromBody(500, 0, 1000, 2), 0.5);
  assert.equal(sackFromBody(750, 0, 1000, 2), 1);
  assert.equal(sackFromBody(375, 0, 1000, 2), 0.25);
  assert.equal(sackFromBody(1500, 1000, 2000, 1.5), 0.5, 'second lane');
  assert.equal(sackFromBody(-200, 0, 1000, 2), 0);
  assert.equal(approach(0.5, 1, 1, 0.1), 0.6);
  assert.equal(approach(0.5, 0.52, 1, 0.1), 0.52);
});
