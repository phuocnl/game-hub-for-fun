// Chém Trái Cây – game rules, no DOM. The field is fieldW × 1000 units, y pointing down.
// Fruits are thrown up from below the bottom edge; a fast enough blade stroke through one cuts it.

export const CFG = {
  fieldH: 1000,
  timedLength: 60,       // seconds in the timed mode
  lives: 3,              // classic mode
  gravity: 1500,         // units/s², rises with difficulty
  gravityRamp: 0.25,     // +25% gravity at full difficulty
  launchY: 1080,         // fruits start this far down (below the screen)
  apexMin: 170, apexMax: 460, // highest point of a throw, measured from the top
  waveGapStart: 1.9, waveGapEnd: 0.9, // seconds between waves
  waveStagger: 0.18,     // seconds between fruits of one wave
  rampTime: { timed: 50, classic: 100 }, // seconds to reach full difficulty
  minSliceSpeed: 650,    // units/s a blade must move to cut
  pad: 14,               // extra hit radius (camera play passes a bigger one)
  comboGap: 0.22,        // a stroke ends when the blade is slow for this long,
  strokeTurn: -0.2,      // or turns back (cosine between headings below this, about 100°),
  strokeMax: 1.0,        // or has lasted this many seconds
  comboMin: 3,
  fruitPoints: 10,
  comboPoints: 10,       // per fruit in a combo of comboMin or more
  bombPenalty: 50,       // timed mode
  bombFreeTime: 6,       // no bombs in the first seconds
  fruitScale: 1.5,       // size of every fruit and bomb against the base radii below
};

const BASE_TYPES = {
  watermelon: { r: 64 },
  dragon: { r: 54 },     // thanh long
  mango: { r: 50 },
  orange: { r: 47 },
  apple: { r: 45 },
  kiwi: { r: 40 },
  bomb: { r: 44, bomb: true },
};
export const TYPES = Object.fromEntries(
  Object.entries(BASE_TYPES).map(([k, t]) => [k, { ...t, r: Math.round(t.r * CFG.fruitScale) }]),
);
export const FRUITS = Object.keys(TYPES).filter((k) => !TYPES[k].bomb);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGame({ mode = 'timed', fieldW = 1778, seed = Date.now(), pad = CFG.pad } = {}) {
  return {
    mode, fieldW, fieldH: CFG.fieldH, pad,
    rand: rng(seed),
    t: 0,
    score: 0,
    lives: CFG.lives,
    sliced: 0, missed: 0, bombs: 0, bestCombo: 0, strokes: 0,
    items: [],      // flying fruits and bombs
    queue: [],      // launches waiting their turn: { at, item }
    nextWave: 0.6,
    nextId: 1,
    strokesByHand: new Map(),
    events: [],
    over: false,
  };
}

export const difficulty = (s) => Math.min(1, s.t / CFG.rampTime[s.mode]);
export const gravity = (s) => CFG.gravity * (1 + CFG.gravityRamp * difficulty(s));
export const timeLeft = (s) => Math.max(0, CFG.timedLength - s.t);
export function setField(s, fieldW) { s.fieldW = fieldW; }

/**
 * Versus: each player gets their own game made with the same seed, so both halves throw the same fruit
 * at the same moments (the throws never depend on what the players cut). Index of the winner, or -1 for a draw.
 */
export function versusWinner(games) {
  const [a, b] = games.map((g) => g.score);
  return a === b ? -1 : a > b ? 0 : 1;
}
export function drainEvents(s) { const e = s.events; s.events = []; return e; }

/**
 * Plans one throw: it leaves from x0 below the screen and comes back down at x1, both inside the sides,
 * so the whole flight stays in view horizontally.
 */
function makeItem(s, type) {
  const r = TYPES[type].r;
  const W = s.fieldW, g = gravity(s);
  const lo = Math.min(W / 2, r + 20 + W * 0.08), hi = W - lo;
  const x0 = lo + (hi - lo) * s.rand();
  const drift = W * 0.45 * (s.rand() * 2 - 1);
  const x1 = Math.max(lo, Math.min(hi, x0 + drift));
  const apexY = CFG.apexMin + (CFG.apexMax - CFG.apexMin) * s.rand();
  const vy = -Math.sqrt(2 * g * (CFG.launchY - apexY));
  const flight = (-2 * vy) / g; // back at launch height
  return {
    id: s.nextId++, type, r, bomb: !!TYPES[type].bomb,
    x: x0, y: CFG.launchY, vx: (x1 - x0) / flight, vy, g, // gravity is fixed per throw so it flies as planned
    rot: s.rand() * Math.PI * 2, spin: (s.rand() - 0.5) * 5,
    born: s.t, risen: false,
  };
}

function planWave(s) {
  const d = difficulty(s);
  const n = Math.min(5, 1 + Math.floor(d * 3 + s.rand() * (1 + d)));
  const bombChance = s.t < CFG.bombFreeTime ? 0 : (s.mode === 'classic' ? 0.1 + 0.15 * d : 0.15 + 0.1 * d);
  const bombAt = s.rand() < bombChance ? Math.floor(s.rand() * n) : -1;
  const together = s.rand() < 0.4; // sometimes the whole wave flies at once: a combo chance
  for (let i = 0; i < n; i++) {
    const type = i === bombAt ? 'bomb' : FRUITS[Math.floor(s.rand() * FRUITS.length)];
    s.queue.push({ at: s.t + (together ? 0 : i * CFG.waveStagger), type });
  }
  const gap = CFG.waveGapStart + (CFG.waveGapEnd - CFG.waveGapStart) * d;
  s.nextWave = s.t + gap + (together ? 0.3 : n * CFG.waveStagger);
}

export function step(s, dt) {
  if (s.over) return;
  s.t += dt;

  if (s.t >= s.nextWave) planWave(s);
  for (let i = s.queue.length - 1; i >= 0; i--) {
    if (s.queue[i].at <= s.t) {
      const item = makeItem(s, s.queue[i].type);
      s.items.push(item);
      s.events.push({ type: 'launch', item });
      s.queue.splice(i, 1);
    }
  }

  for (const it of s.items) {
    const g = it.g ?? gravity(s);
    it.x += it.vx * dt;
    it.y += it.vy * dt + 0.5 * g * dt * dt; // exact for constant gravity, whatever the frame rate
    it.vy += g * dt;
    it.rot += it.spin * dt;
    if (it.y < s.fieldH) it.risen = true;
  }
  // Fell back out of the field uncut
  s.items = s.items.filter((it) => {
    if (!(it.risen && it.vy > 0 && it.y > s.fieldH + it.r + 10)) return true;
    if (!it.bomb) {
      s.missed++;
      s.events.push({ type: 'miss', item: it });
      if (s.mode === 'classic') loseLife(s);
    }
    return false;
  });

  // End strokes that went slow, paying out combos
  for (const [hand, st] of s.strokesByHand) {
    if (s.t - st.lastFast > CFG.comboGap) { endStroke(s, st); s.strokesByHand.delete(hand); }
  }

  if (s.mode === 'timed' && s.t >= CFG.timedLength) finish(s);
}

function loseLife(s) {
  s.lives = Math.max(0, s.lives - 1);
  s.events.push({ type: 'life', lives: s.lives });
  if (s.lives === 0) finish(s);
}

function finish(s) {
  if (s.over) return;
  for (const st of s.strokesByHand.values()) endStroke(s, st);
  s.strokesByHand.clear();
  s.over = true;
  s.events.push({ type: 'over' });
}

function endStroke(s, st) {
  if (st.count >= CFG.comboMin) {
    const bonus = st.count * CFG.comboPoints;
    s.score += bonus;
    s.bestCombo = Math.max(s.bestCombo, st.count);
    s.events.push({ type: 'combo', count: st.count, bonus, x: st.x, y: st.y });
  }
}

/** The blade was lifted (mouse button or finger up): its stroke ends now and pays any combo. */
export function endHand(s, hand) {
  const st = s.strokesByHand.get(hand);
  if (!st) return;
  endStroke(s, st);
  s.strokesByHand.delete(hand);
}

/** Distance from point (px,py) to segment a→b. */
export function segDist(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

/**
 * One blade movement from (x0,y0) to (x1,y1) over dt seconds, by a hand (mouse, finger, left/right hand).
 * Cuts every item the segment passes through when it moves fast enough. Returns the items cut.
 */
export function slash(s, hand, x0, y0, x1, y1, dt) {
  if (s.over || !(dt > 0)) return [];
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len / dt < CFG.minSliceSpeed) return [];

  // One stroke is one swipe: a blade that turns back or keeps going too long starts a new one,
  // so waving back and forth without stopping cannot chain one endless combo.
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  let st = s.strokesByHand.get(hand);
  if (st && (ux * st.ux + uy * st.uy < CFG.strokeTurn || s.t - st.start > CFG.strokeMax)) {
    endStroke(s, st);
    st = null;
  }
  if (!st) { st = { count: 0, start: s.t, lastFast: s.t, x: x1, y: y1, ux, uy }; s.strokesByHand.set(hand, st); s.strokes++; }
  st.lastFast = s.t; st.x = x1; st.y = y1;
  // follow gentle curves: compare each segment with a smoothed heading, not only the last one
  const hx = st.ux * 0.5 + ux * 0.5, hy = st.uy * 0.5 + uy * 0.5, hl = Math.hypot(hx, hy) || 1;
  st.ux = hx / hl; st.uy = hy / hl;

  const angle = Math.atan2(y1 - y0, x1 - x0);
  const cut = [];
  s.items = s.items.filter((it) => {
    if (segDist(x0, y0, x1, y1, it.x, it.y) > it.r + s.pad) return true;
    cut.push(it);
    return false;
  });
  for (const it of cut) {
    if (it.bomb) {
      s.bombs++;
      s.events.push({ type: 'bomb', item: it });
      if (s.mode === 'classic') loseLife(s);
      else {
        const lost = Math.min(s.score, CFG.bombPenalty);
        s.score -= lost;
        s.events.push({ type: 'penalty', points: lost, x: it.x, y: it.y });
      }
    } else {
      s.sliced++;
      st.count++;
      s.score += CFG.fruitPoints;
      s.events.push({ type: 'slice', item: it, angle, points: CFG.fruitPoints });
    }
  }
  return cut;
}
