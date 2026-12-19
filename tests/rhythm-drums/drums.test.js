import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CFG, PADS, SONGS, padId, buildChart, createGame, strike, update, drainEvents, accuracy, rank, multiplier,
  versusWinner, padLayout, PadHitter, beatLength, songLength,
} from '../../src/games/rhythm-drums/drums.js';
import { arrangement, eventsBetween } from '../../src/games/rhythm-drums/music.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('pad ids follow side and row', () => {
  for (const p of PADS) assert.equal(padId(p.side, p.row), p.id);
});

for (const song of SONGS) {
  test(`chart of "${song.name}" fits the song, the beat grid and the hands`, () => {
    const notes = buildChart(song);
    const beat = beatLength(song);
    const firstAllowed = CFG.introBars * 4 * beat;
    const lastAllowed = (song.bars - CFG.outroBars) * 4 * beat;
    assert.ok(notes.length > 20, `only ${notes.length} notes`);
    let prev = -Infinity;
    const lastSide = { left: -Infinity, right: -Infinity };
    const lastPad = [-Infinity, -Infinity, -Infinity, -Infinity];
    for (const n of notes) {
      assert.ok(n.t >= prev, 'sorted');
      prev = n.t;
      assert.ok(n.t >= firstAllowed - 1e-9 && n.t < lastAllowed, `note at ${n.t} outside the playing bars`);
      const steps = n.t / (beat / song.chart.sub);
      assert.ok(near(steps, Math.round(steps), 1e-6), 'on the grid');
      const side = PADS[n.pad].side;
      assert.ok(n.t - lastSide[side] >= song.chart.sameSide - 1e-6, 'one hand has time to move');
      assert.ok(n.t - lastPad[n.pad] >= song.chart.samePad - 1e-6, 'pad gap');
      lastSide[side] = n.t; lastPad[n.pad] = n.t;
    }
    assert.deepEqual(new Set(notes.map((n) => n.pad)), new Set([0, 1, 2, 3]), 'every pad is used');
    assert.ok(notes.at(-1).t < songLength(song));
  });
}

test('charts get denser from easy to hard, and only harder songs have two notes at once', () => {
  const rate = SONGS.map((s) => buildChart(s).length / songLength(s));
  assert.ok(rate[0] < rate[1] && rate[1] < rate[2], `notes per second ${rate}`);
  const doubles = (s) => buildChart(s).filter((n, i, a) => i > 0 && a[i - 1].t === n.t).length;
  assert.equal(doubles(SONGS[0]), 0);
  assert.ok(doubles(SONGS[2]) > 0);
});

test('a chart is the same every time (both players get the same notes)', () => {
  const a = createGame(SONGS[1]).notes.map(({ t, pad }) => [t, pad]);
  const b = createGame(SONGS[1], { input: 'camera' }).notes.map(({ t, pad }) => [t, pad]);
  assert.deepEqual(a, b);
});

test('strikes are judged perfect, good or not at all by timing', () => {
  const g = createGame(SONGS[0]);
  const [n1, n2, n3] = g.notes;
  const w = CFG.windows.keys;
  assert.equal(strike(g, n1.pad, n1.t + w.perfect * 0.5), 'perfect');
  assert.equal(strike(g, n2.pad, n2.t - (w.perfect + w.good) / 2), 'good');
  assert.equal(strike(g, n3.pad, n3.t + w.good * 1.5), null, 'too late');
  assert.equal(g.perfect, 1); assert.equal(g.good, 1); assert.equal(g.ghosts, 1);
  assert.equal(g.score, CFG.perfectPoints + CFG.goodPoints);
});

test('a note can be struck only once, and only on its own pad', () => {
  const g = createGame(SONGS[0]);
  const n = g.notes[0];
  const other = (n.pad + 1) % 4;
  assert.equal(strike(g, other, n.t), null);
  assert.equal(strike(g, n.pad, n.t), 'perfect');
  assert.equal(strike(g, n.pad, n.t), null);
  assert.equal(g.perfect, 1);
});

test('camera play has wider windows', () => {
  const k = createGame(SONGS[0]), c = createGame(SONGS[0], { input: 'camera' });
  const n = k.notes[0];
  const off = (CFG.windows.keys.good + CFG.windows.camera.good) / 2;
  assert.equal(strike(k, n.pad, n.t + off), null);
  assert.equal(strike(c, n.pad, n.t + off), 'good');
});

test('notes left alone are missed once their window passes, and the combo breaks', () => {
  const g = createGame(SONGS[0]);
  const [n1, n2] = g.notes;
  strike(g, n1.pad, n1.t);
  assert.equal(g.combo, 1);
  update(g, n2.t + CFG.windows.keys.good * 0.9);
  assert.equal(g.miss, 0, 'still inside the window');
  update(g, n2.t + CFG.windows.keys.good * 1.1);
  assert.equal(g.miss, 1);
  assert.equal(g.combo, 0);
  const types = drainEvents(g).map((e) => e.type);
  assert.deepEqual(types, ['hit', 'break', 'miss']);
});

test('a strike with no note near breaks the combo', () => {
  const g = createGame(SONGS[0]);
  const n = g.notes[0];
  strike(g, n.pad, n.t);
  strike(g, n.pad, n.t + 0.5);
  assert.equal(g.combo, 0);
  assert.equal(g.ghosts, 1);
});

test('the multiplier rises every 10 in a row, up to ×4', () => {
  assert.equal(multiplier(0), 1);
  assert.equal(multiplier(9), 1);
  assert.equal(multiplier(10), 2);
  assert.equal(multiplier(25), 3);
  assert.equal(multiplier(500), CFG.maxMult);
});

test('a perfect run ends with full accuracy, rank S and every note counted', () => {
  const song = SONGS[2];
  const g = createGame(song);
  for (const n of g.notes) { update(g, n.t); strike(g, n.pad, n.t); }
  update(g, songLength(song));
  assert.ok(g.over);
  assert.equal(g.perfect, g.notes.length);
  assert.equal(g.maxCombo, g.notes.length);
  assert.equal(accuracy(g), 100);
  assert.equal(rank(accuracy(g)), 'S');
  assert.equal(drainEvents(g).at(-1).type, 'over');
});

test('playing nothing misses every note', () => {
  const song = SONGS[0];
  const g = createGame(song);
  update(g, songLength(song) + 1);
  assert.equal(g.miss, g.notes.length);
  assert.equal(accuracy(g), 0);
  assert.equal(rank(0), 'D');
});

test('accuracy counts good as half', () => {
  const g = createGame(SONGS[0]);
  const [a, b] = g.notes;
  strike(g, a.pad, a.t);
  strike(g, b.pad, b.t + CFG.windows.keys.good * 0.9);
  assert.equal(accuracy(g), 75);
  assert.equal(accuracy(g, { all: true }), (100 * 1.5) / g.notes.length);
});

test('versus winner by score', () => {
  assert.equal(versusWinner([{ score: 5 }, { score: 3 }]), 0);
  assert.equal(versusWinner([{ score: 1 }, { score: 3 }]), 1);
  assert.equal(versusWinner([{ score: 3 }, { score: 3 }]), -1);
});

test('pads sit around the shoulders, clear of arms at rest, and stay in the lane', () => {
  const sw = 140, x = 500, y = 420;
  const pads = padLayout({ x, y, sw });
  assert.ok(pads[0].x < x && pads[2].x > x && pads[0].y < y && pads[1].y > y);
  // a hand hanging at rest: just outside the shoulder, about 1.7 shoulder widths down
  for (const hand of [{ x: x - 0.6 * sw, y: y + 1.7 * sw }, { x: x + 0.6 * sw, y: y + 1.7 * sw }]) {
    for (const p of pads) assert.ok(Math.hypot(hand.x - p.x, hand.y - p.y) > p.r * 1.2, 'resting hand is not on a pad');
  }
  // pads do not overlap
  assert.ok(pads[1].y - pads[0].y > 2 * pads[0].r);
  const narrow = padLayout({ x: 300, y, sw }, 0, 600);
  for (const p of narrow) assert.ok(p.x - p.r >= 0 && p.x + p.r <= 600);
});

test('PadHitter strikes when a hand enters a pad, not while it stays', () => {
  const pads = padLayout({ x: 500, y: 420, sw: 140 });
  const h = new PadHitter();
  const p = pads[0];
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: 500, y: 420 }], pads), []);
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: p.x, y: p.y }], pads), [0]);
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: p.x + 5, y: p.y }], pads), [], 'still inside');
  // jitter just past the edge does not count as leaving
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: p.x + p.r * 1.1, y: p.y }], pads), []);
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: p.x, y: p.y }], pads), []);
  // out and back in strikes again
  h.update([{ hand: 'screenLeft', x: 500, y: 420 }], pads);
  assert.deepEqual(h.update([{ hand: 'screenLeft', x: p.x, y: p.y }], pads), [0]);
  assert.deepEqual([...h.occupied()], [0]);
});

test('PadHitter: two hands strike two pads at once; a lost hand can strike again', () => {
  const pads = padLayout({ x: 500, y: 420, sw: 140 });
  const h = new PadHitter();
  const two = [{ hand: 'screenLeft', x: pads[0].x, y: pads[0].y }, { hand: 'screenRight', x: pads[2].x, y: pads[2].y }];
  assert.deepEqual(h.update(two, pads).sort(), [0, 2]);
  assert.deepEqual([...h.occupied()].sort(), [0, 2]);
  h.update([two[1]], pads); // left hand lost
  assert.deepEqual(h.update(two, pads), [0]);
});

test('music: sorted, inside the song, count-in sticks in the second intro bar, chords from the first playing bar', () => {
  for (const song of SONGS) {
    const ev = arrangement(song);
    const bar = 4 * beatLength(song);
    for (let i = 1; i < ev.length; i++) assert.ok(ev[i].t >= ev[i - 1].t);
    assert.ok(ev.at(-1).t < songLength(song));
    const sticks = ev.filter((e) => e.kind === 'stick');
    assert.equal(sticks.length, 4);
    for (const s of sticks) assert.ok(s.t >= bar * (CFG.introBars - 1) - 1e-9 && s.t < bar * CFG.introBars);
    const firstChord = ev.find((e) => e.kind === 'chord');
    assert.ok(near(firstChord.t, CFG.introBars * bar));
    for (const e of ev) if (e.freq) assert.ok(e.freq > 40 && e.freq < 3000, `${e.kind} at ${e.freq} Hz`);
  }
});

test('eventsBetween picks a time window from the sorted list', () => {
  const ev = arrangement(SONGS[0]);
  const a = 3.1, b = 4.2;
  assert.deepEqual(eventsBetween(ev, a, b), ev.filter((e) => e.t >= a && e.t < b));
  assert.deepEqual(eventsBetween(ev, 999, 1000), []);
});
