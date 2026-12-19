// Trống Nhịp – rules, songs and pad hits, no DOM.
// Notes come to four drum pads around the player (top/bottom, left/right as seen on the mirrored screen).
// Strike the pad when its note arrives, in time with the music. All times are song seconds.

export const CFG = {
  // seconds either side of a note: a strike inside `perfect` is "perfect", inside `good` is "good"
  windows: {
    keys: { perfect: 0.07, good: 0.15 },
    camera: { perfect: 0.11, good: 0.22 },
  },
  cameraLatency: 0.12,   // seconds a camera frame is behind reality; camera strikes are moved back by this
  perfectPoints: 300,
  goodPoints: 100,
  comboStep: 10,         // every 10 notes in a row raise the multiplier by one...
  maxMult: 4,            // ... up to ×4
  introBars: 2,          // music only, the second bar counts in 3-2-1
  outroBars: 1,
};

// Pad ids: 0 top-left, 1 bottom-left, 2 top-right, 3 bottom-right.
export const PADS = [
  { id: 0, side: 'left', row: 'top', name: 'Tom', color: '#ffb020' },
  { id: 1, side: 'left', row: 'bottom', name: 'Trống trầm', color: '#ff4d6d' },
  { id: 2, side: 'right', row: 'top', name: 'Chũm chọe', color: '#4dd2ff' },
  { id: 3, side: 'right', row: 'bottom', name: 'Trống lẫy', color: '#9b7bff' },
];
export const padId = (side, row) => (side === 'left' ? 0 : 2) + (row === 'top' ? 0 : 1);

/**
 * chart: how notes are made. sub: grid steps per beat; pBeat / pOff: chance of a note on a beat / between beats;
 * pDouble: chance a beat gets one note on each side; sameSide / samePad: shortest gap in seconds between notes
 * on one side (one hand) / on one pad. approach: seconds a note is shown before it arrives.
 * music: key (semitones above A3), progression of chord roots (semitones, minor or not), bass and lead busyness.
 */
export const SONGS = [
  {
    id: 'easy', level: 'Dễ', name: 'Dạo Phố', bpm: 92, bars: 24, seed: 11,
    chart: { sub: 1, pBeat: 0.8, pOff: 0, pDouble: 0, sameSide: 0.6, samePad: 0.64, approach: 1.7 },
    music: { key: 3, progression: [[0, false], [7, false], [9, true], [5, false]], bassBusy: 0, leadRest: 0.55 },
  },
  {
    id: 'medium', level: 'Vừa', name: 'Nhịp Sân Trường', bpm: 108, bars: 28, seed: 68,
    chart: { sub: 2, pBeat: 0.85, pOff: 0.22, pDouble: 0.1, sameSide: 0.33, samePad: 0.5, approach: 1.35 },
    music: { key: 0, progression: [[9, true], [5, false], [0, false], [7, false]], bassBusy: 0.5, leadRest: 0.4 },
  },
  {
    id: 'hard', level: 'Khó', name: 'Lễ Hội Trống', bpm: 124, bars: 32, seed: 53,
    chart: { sub: 2, pBeat: 0.95, pOff: 0.6, pDouble: 0.22, sameSide: 0.24, samePad: 0.36, approach: 1.1 },
    music: { key: 5, progression: [[0, true], [8, false], [3, false], [10, false]], bassBusy: 1, leadRest: 0.3 },
  },
];
export const songById = (id) => SONGS.find((s) => s.id === id) ?? SONGS[0];

export const beatLength = (song) => 60 / song.bpm;
export const barLength = (song) => 4 * beatLength(song);
export const songLength = (song) => song.bars * barLength(song);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const chartCache = new Map();

/**
 * The notes of a song, [{ t, pad }] sorted by time. Made from the song's seed, so every player and every game
 * gets the same notes. Music is built from 2-bar phrases, each played twice; the notes follow them.
 */
export function buildChart(song) {
  if (chartCache.has(song.id)) return chartCache.get(song.id);
  const c = song.chart;
  const rand = rng(song.seed);
  const beat = beatLength(song);
  const steps = 8 * c.sub; // grid steps in a 2-bar phrase
  let lastSide = 'right';

  const makePhrase = () => {
    const out = [];
    for (let s = 0; s < steps; s++) {
      const onBeat = s % c.sub === 0;
      const barStart = s % (4 * c.sub) === 0;
      if (!(barStart || rand() < (onBeat ? c.pBeat : c.pOff))) continue;
      const row = () => (rand() < 0.5 ? 'top' : 'bottom');
      if (onBeat && rand() < c.pDouble) {
        out.push({ s, pad: padId('left', row()) }, { s, pad: padId('right', row()) });
        continue;
      }
      const side = rand() < 0.7 ? (lastSide === 'left' ? 'right' : 'left') : lastSide;
      lastSide = side;
      out.push({ s, pad: padId(side, row()) });
    }
    return out;
  };
  const phrases = [makePhrase(), makePhrase(), makePhrase(), makePhrase()];

  const notes = [];
  const playBars = song.bars - CFG.introBars - CFG.outroBars;
  for (let k = 0; k * 2 < playBars; k++) {
    const phrase = phrases[Math.floor(k / 2) % phrases.length];
    const t0 = (CFG.introBars + 2 * k) * 4 * beat;
    for (const n of phrase) {
      const t = t0 + (n.s / c.sub) * beat;
      if (t < (song.bars - CFG.outroBars) * 4 * beat - 1e-6) notes.push({ t, pad: n.pad });
    }
  }

  // leave each hand time to move: drop notes too close to the last one kept on the same side or pad
  const lastAt = { left: -Infinity, right: -Infinity };
  const lastPad = [-Infinity, -Infinity, -Infinity, -Infinity];
  const kept = [];
  for (const n of notes) {
    const side = PADS[n.pad].side;
    if (n.t - lastAt[side] < c.sameSide - 1e-6 || n.t - lastPad[n.pad] < c.samePad - 1e-6) continue;
    lastAt[side] = n.t; lastPad[n.pad] = n.t;
    kept.push({ ...n, id: kept.length });
  }
  chartCache.set(song.id, kept);
  return kept;
}

// ---------------- the game ----------------

/** input: 'keys' (keyboard, touch, mouse) or 'camera': picks the timing windows. */
export function createGame(song, { input = 'keys' } = {}) {
  return {
    song, input, windows: CFG.windows[input === 'camera' ? 'camera' : 'keys'],
    length: songLength(song),
    notes: buildChart(song).map((n) => ({ ...n, result: null })),
    sweep: 0,           // notes before this index are all judged
    score: 0, combo: 0, maxCombo: 0,
    perfect: 0, good: 0, miss: 0, ghosts: 0,
    events: [], over: false,
  };
}

export const multiplier = (combo) => 1 + Math.min(CFG.maxMult - 1, Math.floor(combo / CFG.comboStep));
export function drainEvents(s) { const e = s.events; s.events = []; return e; }

/**
 * A strike on a pad at song time t. Judges the closest waiting note on that pad inside the "good" window.
 * A strike with no note near breaks the combo, so hitting every pad all the time does not pay.
 */
export function strike(s, pad, t) {
  if (s.over) return null;
  const { good, perfect } = s.windows;
  let best = null;
  for (let i = s.sweep; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (n.t - t > good) break;
    if (n.result || n.pad !== pad || Math.abs(n.t - t) > good) continue;
    if (!best || Math.abs(n.t - t) < Math.abs(best.t - t)) best = n;
  }
  if (!best) {
    s.ghosts++;
    if (s.combo > 0) s.events.push({ type: 'break', pad, combo: s.combo });
    s.combo = 0;
    s.events.push({ type: 'ghost', pad });
    return null;
  }
  const kind = Math.abs(best.t - t) <= perfect ? 'perfect' : 'good';
  const mult = multiplier(s.combo);
  const points = (kind === 'perfect' ? CFG.perfectPoints : CFG.goodPoints) * mult;
  best.result = kind;
  s[kind]++;
  s.score += points;
  s.combo++;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.events.push({ type: 'hit', kind, pad, points, mult, combo: s.combo, offset: t - best.t, note: best });
  return kind;
}

/** Advance to song time t: notes whose window has passed are missed; the game ends with the song. */
export function update(s, t) {
  if (s.over) return;
  const { good } = s.windows;
  while (s.sweep < s.notes.length) {
    const n = s.notes[s.sweep];
    if (n.result) { s.sweep++; continue; }
    if (t - n.t <= good) break;
    n.result = 'miss';
    s.miss++;
    if (s.combo > 0) s.events.push({ type: 'break', pad: n.pad, combo: s.combo });
    s.combo = 0;
    s.events.push({ type: 'miss', pad: n.pad, note: n });
    s.sweep++;
  }
  if (t >= s.length) {
    s.over = true;
    s.events.push({ type: 'over' });
  }
}

/** Percent of the best possible: perfect counts in full, good counts half. Over the notes judged so far. */
export function accuracy(s, { all = false } = {}) {
  const judged = all ? s.notes.length : s.perfect + s.good + s.miss;
  return judged ? (100 * (s.perfect + 0.5 * s.good)) / judged : 100;
}

export function rank(acc) {
  return acc >= 95 ? 'S' : acc >= 85 ? 'A' : acc >= 70 ? 'B' : acc >= 50 ? 'C' : 'D';
}

/** Index of the winner of a 2-player match, or -1 for a draw. */
export function versusWinner(games) {
  const [a, b] = games.map((g) => g.score);
  return a === b ? -1 : a > b ? 0 : 1;
}

// ---------------- pads around the player ----------------

/**
 * Where the four pads sit, in field units, for a player whose shoulders are centred at (x, y) and sw wide:
 * in easy reach of the hands up-and-out and down-and-out, but clear of arms hanging at rest.
 * Kept inside the lane x0..x1.
 */
export function padLayout({ x, y, sw }, x0 = -Infinity, x1 = Infinity) {
  const r = 0.62 * sw;
  const dx = Math.min(1.9 * sw, (x1 - x0) / 2 - r - 8);
  return PADS.map((p) => ({
    id: p.id, r,
    x: x + (p.side === 'left' ? -dx : dx),
    y: y + (p.row === 'top' ? -1.0 * sw : 1.15 * sw),
  }));
}

/**
 * Turns hand positions into pad strikes: a strike when a hand moves into a pad. A hand must leave the pad
 * (by a margin, so a hand resting on the edge does not drum by itself) before it can strike it again.
 */
export class PadHitter {
  constructor({ exitScale = 1.2 } = {}) {
    this.exitScale = exitScale;
    this.inside = {}; // hand -> pad id it is in, or -1
  }

  reset() { this.inside = {}; }

  /** hands: [{ hand, x, y }] currently visible. Returns the pad ids struck this frame. */
  update(hands, pads) {
    const struck = [];
    const seen = new Set();
    for (const h of hands) {
      seen.add(h.hand);
      const cur = this.inside[h.hand] ?? -1;
      if (cur >= 0) {
        const p = pads[cur];
        if (Math.hypot(h.x - p.x, h.y - p.y) <= p.r * this.exitScale) continue; // still in it
        this.inside[h.hand] = -1;
      }
      const hit = pads.find((p) => Math.hypot(h.x - p.x, h.y - p.y) <= p.r);
      if (hit) { this.inside[h.hand] = hit.id; struck.push(hit.id); }
    }
    for (const hand of Object.keys(this.inside)) if (!seen.has(hand)) this.inside[hand] = -1; // hand lost
    return struck;
  }

  /** Pad ids a hand is in right now. */
  occupied() { return new Set(Object.values(this.inside).filter((p) => p >= 0)); }
}
