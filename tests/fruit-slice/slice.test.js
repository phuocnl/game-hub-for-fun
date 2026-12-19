import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, slash, endHand, drainEvents, timeLeft, segDist, CFG, TYPES } from '../../src/games/fruit-slice/slice.js';

const DT = 1 / 60;
const run = (s, seconds, each) => { for (let i = 0; i < seconds / DT && !s.over; i++) { step(s, DT); each?.(s); } };

/** Puts one item at a known place, standing still for the moment. */
function place(s, type, x, y) {
  const it = { id: s.nextId++, type, r: TYPES[type].r, bomb: !!TYPES[type].bomb, x, y, vx: 0, vy: 0, rot: 0, spin: 0, born: s.t, risen: true };
  s.items.push(it);
  return it;
}
// A horizontal cut through y lasting 0.05 s: 300 units in 0.05 s = 6000 units/s.
const fastCut = (s, hand, y, x0 = 100, x1 = 400) => slash(s, hand, x0, y, x1, y, 0.05);

test('a fast stroke through a fruit cuts it and scores', () => {
  const s = createGame({ seed: 1 });
  place(s, 'apple', 250, 500);
  const cut = fastCut(s, 'mouse', 500);
  assert.equal(cut.length, 1);
  assert.equal(s.score, CFG.fruitPoints);
  assert.equal(s.items.length, 0);
  assert.ok(drainEvents(s).some((e) => e.type === 'slice'));
});

test('a slow stroke (a hand resting over a fruit) does not cut', () => {
  const s = createGame({ seed: 1 });
  place(s, 'apple', 250, 500);
  const cut = slash(s, 'mouse', 240, 500, 260, 500, 0.1); // 200 units/s
  assert.equal(cut.length, 0);
  assert.equal(s.items.length, 1);
});

test('a stroke that passes beside a fruit misses it, one that grazes its edge cuts', () => {
  const s = createGame({ seed: 1 });
  const it = place(s, 'kiwi', 250, 500);
  assert.equal(fastCut(s, 'a', 500 + it.r + s.pad + 5).length, 0);
  assert.equal(fastCut(s, 'b', 500 + it.r + s.pad - 5).length, 1);
});

test('three fruits in one stroke pay a combo bonus when the stroke ends', () => {
  const s = createGame({ seed: 1 });
  for (const x of [200, 300, 400]) place(s, 'orange', x, 500);
  slash(s, 'R', 150, 500, 450, 500, 0.05);
  assert.equal(s.score, 3 * CFG.fruitPoints);
  s.nextWave = 99; // keep new fruit out of the way
  run(s, CFG.comboGap + 0.1);
  const combo = drainEvents(s).find((e) => e.type === 'combo');
  assert.ok(combo, 'combo event');
  assert.equal(combo.count, 3);
  assert.equal(s.score, 3 * CFG.fruitPoints + 3 * CFG.comboPoints);
  assert.equal(s.bestCombo, 3);
});

test('two fruits are not a combo', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 99;
  for (const x of [200, 300]) place(s, 'orange', x, 500);
  fastCut(s, 'R', 500);
  run(s, 0.5);
  assert.ok(!drainEvents(s).some((e) => e.type === 'combo'));
});

test('each hand keeps its own stroke: one fruit per hand is no combo', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 99;
  place(s, 'apple', 200, 300); place(s, 'apple', 200, 500); place(s, 'apple', 200, 700);
  slash(s, 'L', 100, 300, 300, 300, 0.05);
  slash(s, 'R', 100, 500, 300, 500, 0.05);
  slash(s, 'mouse', 100, 700, 300, 700, 0.05);
  run(s, 0.5);
  assert.ok(!drainEvents(s).some((e) => e.type === 'combo'));
  assert.equal(s.sliced, 3);
});

test('timed mode: a bomb takes points but never below zero, and missed fruit costs nothing', () => {
  const s = createGame({ mode: 'timed', seed: 1 });
  s.score = 30;
  place(s, 'bomb', 250, 500);
  fastCut(s, 'mouse', 500);
  assert.equal(s.score, 0);
  assert.equal(s.lives, CFG.lives);
  const it = place(s, 'apple', 300, 1200); it.vy = 100; // already falling out
  s.nextWave = 99;
  step(s, DT);
  assert.equal(s.missed, 1);
  assert.equal(s.lives, CFG.lives);
  assert.equal(s.over, false);
});

test('timed mode ends after its time', () => {
  const s = createGame({ mode: 'timed', seed: 2 });
  run(s, CFG.timedLength + 1);
  assert.equal(s.over, true);
  assert.equal(timeLeft(s), 0);
});

test('classic mode: missing a fruit or cutting a bomb costs a life; no lives ends the game', () => {
  const s = createGame({ mode: 'classic', seed: 1 });
  s.nextWave = 999;
  const a = place(s, 'apple', 300, 1200); a.vy = 100;
  step(s, DT);
  assert.equal(s.lives, 2);
  place(s, 'bomb', 250, 500);
  fastCut(s, 'mouse', 500);
  assert.equal(s.lives, 1);
  const b = place(s, 'mango', 300, 1200); b.vy = 100;
  step(s, DT);
  assert.equal(s.lives, 0);
  assert.equal(s.over, true);
  assert.ok(drainEvents(s).some((e) => e.type === 'over'));
});

test('a bomb that falls away uncut costs nothing', () => {
  const s = createGame({ mode: 'classic', seed: 1 });
  s.nextWave = 999;
  const b = place(s, 'bomb', 300, 1200); b.vy = 100;
  step(s, DT);
  assert.equal(s.lives, CFG.lives);
  assert.equal(s.missed, 0);
});

for (const fieldW of [1778, 1333, 560]) {
  test(`every thrown item comes up into view long enough to reach (field ${fieldW} wide)`, () => {
    const s = createGame({ mode: 'classic', seed: 7, fieldW });
    const seen = new Map(); // id -> { visible seconds, top y, min x, max x }
    run(s, 120, (g) => {
      for (const it of g.items) {
        const v = seen.get(it.id) ?? { t: 0, top: Infinity, minX: Infinity, maxX: -Infinity };
        if (it.y < g.fieldH - it.r) {
          v.t += DT;
          v.top = Math.min(v.top, it.y);
          v.minX = Math.min(v.minX, it.x); v.maxX = Math.max(v.maxX, it.x);
        }
        seen.set(it.id, v);
      }
      g.lives = CFG.lives; // keep playing for the whole two minutes
    });
    assert.ok(seen.size > 80, `plenty of throws (${seen.size})`);
    for (const v of seen.values()) {
      if (!Number.isFinite(v.top)) continue; // still on its way up when the run ended
      assert.ok(v.t > 0.9, `on screen ${v.t.toFixed(2)} s`);
      assert.ok(v.top >= CFG.apexMin - 1 && v.top <= CFG.apexMax + 1, `apex ${v.top}`);
      assert.ok(v.minX > 0 && v.maxX < fieldW, `stays inside the sides while above the bottom (${v.minX}..${v.maxX})`);
    }
  });
}

test('no bombs at the start, at most one bomb per wave, and waves get bigger', () => {
  const s = createGame({ mode: 'classic', seed: 3 });
  const launches = [];
  run(s, 120, (g) => { for (const e of drainEvents(g)) if (e.type === 'launch') launches.push({ t: g.t, bomb: e.item.bomb }); g.lives = 3; });
  assert.ok(launches.filter((l) => l.t < CFG.bombFreeTime).every((l) => !l.bomb));
  assert.ok(launches.some((l) => l.bomb), 'bombs show up eventually');
  const early = launches.filter((l) => l.t < 20).length / 20;
  const late = launches.filter((l) => l.t > 100).length / 20;
  assert.ok(late > early * 1.8, `more throws later (${early.toFixed(2)}/s → ${late.toFixed(2)}/s)`);
  // bombs in a row are at least one wave gap apart
  const bombs = launches.filter((l) => l.bomb).map((l) => l.t);
  for (let i = 1; i < bombs.length; i++) assert.ok(bombs[i] - bombs[i - 1] > CFG.waveGapEnd * 0.9);
});

test('same seed, same game', () => {
  const a = createGame({ seed: 42 }), b = createGame({ seed: 42 });
  run(a, 30); run(b, 30);
  assert.deepEqual(a.items.map((i) => [i.type, i.x.toFixed(3)]), b.items.map((i) => [i.type, i.x.toFixed(3)]));
});

test('a careful player who cuts every fruit and never a bomb loses nothing', () => {
  const s = createGame({ mode: 'classic', seed: 11 });
  run(s, 120, (g) => {
    for (const it of [...g.items]) {
      if (it.bomb || it.y > g.fieldH - it.r || it.vy < 0 || !g.items.includes(it)) continue; // cut on the way down, once visible
      // a short stroke across the fruit, in the first direction that keeps clear of every bomb
      const len = it.r + 10;
      for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
        const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
        const hitsBomb = g.items.some((b) => b.bomb && segDist(it.x - dx, it.y - dy, it.x + dx, it.y + dy, b.x, b.y) <= b.r + g.pad);
        if (hitsBomb) continue;
        slash(g, 'bot', it.x - dx, it.y - dy, it.x + dx, it.y + dy, 0.04);
        break;
      }
    }
  });
  assert.equal(s.bombs, 0);
  assert.equal(s.missed, 0);
  assert.equal(s.over, false);
  assert.ok(s.sliced > 100);
});

// ---- what counts as one swipe ----
const row = (s, xs, y = 500) => xs.forEach((x) => place(s, 'orange', x, y));
const comboEvents = (s) => drainEvents(s).filter((e) => e.type === 'combo');

test('waving back and forth without stopping is several swipes, not one endless combo', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 999;
  row(s, [200, 330]); slash(s, 'R', 120, 500, 420, 500, 0.05);           // →  2 fruit
  step(s, 0.05);
  row(s, [330, 200]); slash(s, 'R', 420, 500, 120, 500, 0.05);           // ←  2 fruit, no pause
  step(s, 0.05);
  row(s, [200, 330]); slash(s, 'R', 120, 500, 420, 500, 0.05);           // →  2 fruit
  for (let i = 0; i < 30; i++) step(s, DT);
  assert.equal(s.sliced, 6);
  assert.equal(comboEvents(s).length, 0, 'three swipes of two fruit each: no combo');
});

test('lifting the mouse or finger ends the swipe: two quick separate swipes do not merge', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 999;
  row(s, [200, 330]); slash(s, 'm', 120, 500, 420, 500, 0.05);
  endHand(s, 'm');
  row(s, [200, 330], 300); slash(s, 'm', 120, 300, 420, 300, 0.05);
  endHand(s, 'm');
  assert.equal(comboEvents(s).length, 0);
});

test('lifting the blade pays a combo right away', () => {
  const s = createGame({ seed: 1 });
  row(s, [200, 330, 460]); slash(s, 'm', 120, 500, 560, 500, 0.05);
  endHand(s, 'm');
  const c = comboEvents(s);
  assert.equal(c.length, 1);
  assert.equal(c[0].count, 3);
});

test('a curving swipe (a turn of 90°) is still one swipe', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 999;
  place(s, 'orange', 200, 300); place(s, 'orange', 400, 300); place(s, 'orange', 500, 500);
  slash(s, 'R', 100, 300, 300, 300, 0.03);
  slash(s, 'R', 300, 300, 500, 300, 0.03);
  slash(s, 'R', 500, 300, 500, 600, 0.04); // turns down
  for (let i = 0; i < 30; i++) step(s, DT);
  const c = comboEvents(s);
  assert.equal(c.length, 1);
  assert.equal(c[0].count, 3);
});

test('a swipe that goes on for more than a second is split', () => {
  const s = createGame({ seed: 1 });
  s.nextWave = 999;
  // circle around without stopping for 2 s, cutting a fruit every 0.25 s
  for (let k = 0; k < 8; k++) {
    const a = k * 0.8;
    const x = 400 + Math.cos(a) * 200, y = 500 + Math.sin(a) * 200;
    place(s, 'kiwi', x, y);
    slash(s, 'R', x - Math.sin(a) * 60, y + Math.cos(a) * 60, x + Math.sin(a) * 60, y - Math.cos(a) * 60, 0.02);
    for (let i = 0; i < 15; i++) step(s, DT); // 0.25 s, still "fast" by keeping lastFast fresh
    slash(s, 'R', x, y, x + Math.sin(a) * 40, y - Math.cos(a) * 40, 0.01);
  }
  for (let i = 0; i < 30; i++) step(s, DT);
  const counts = comboEvents(s).map((c) => c.count);
  assert.ok(counts.every((n) => n <= 5), `no combo longer than a second of cutting (${counts})`);
});
