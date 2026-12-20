// Đỡ Bóng Tuyết – rules, no DOM.
// Balls are thrown at spots around the player's body. Positions are in shoulder widths from the centre of the
// shoulders (u to the right of the screen, v down), so the same game fits a tall or short player, near or far.
// The player's hands are given in the same units each step; a hand close to a ball's spot when it lands touches it.
//   snow: block it with a hand, or it hits you.     big:  needs both hands together.
//   ice:  never touch it; it flies past if you don't. gift: touch it to catch a bonus; missing it costs nothing.
import { rng } from '../../shared/rng.js';

export const CFG = {
  lives: 3,
  versusTime: 60,        // seconds in a 2-player match
  firstThrow: 1.2,       // seconds before the first ball
  gapStart: 1.5,         // seconds between throws at first
  gapMin: 0.6,           // ... never less than this
  gapStep: 0.025,        // ... this much less with each throw
  flightStart: 2.0,      // seconds a ball flies at first
  flightMin: 1.1,
  flightStep: 0.012,
  window: 0.22,          // a hand near the spot this long before impact still counts (camera lag)
  reach: 0.8,            // how close a hand must be to a ball's spot, in shoulder widths
  bigReach: 1.0,         // ... for the big ball, which is wider
  minApart: 1.1,         // balls landing close in time are aimed at least this far apart
  points: { snow: 10, big: 30, gift: 50 },
  giftAfter: 6, giftChance: 0.08,
  iceAfter: 12, iceChance: 0.2,
  bigAfter: 20, bigChance: 0.14,
  doubleAfter: 30, doubleChance: 0.25, // two balls at once
  comboStep: 10,         // every 10 good touches in a row adds 1 to the multiplier
  comboMax: 4,
};

export const KINDS = ['snow', 'big', 'ice', 'gift'];

// ---------------- the game ----------------

/**
 * versus: a timed match with no lives, both players get games made with the same seed.
 * oneHand: mouse / touch play has a single mitten, which is then enough for a big ball.
 */
export function createGame({ versus = false, seed = Date.now(), oneHand = false } = {}) {
  return {
    versus, oneHand, rand: rng(seed),
    t: 0, score: 0, lives: CFG.lives,
    streak: 0, bestStreak: 0, blocked: 0, hits: 0, gifts: 0, iceDodged: 0,
    throws: 0, nextAt: CFG.firstThrow, nextId: 1,
    balls: [],          // in the air: { id, kind, u, v, start, hitAt, near, touched }
    events: [], over: false,
  };
}

export const throwGap = (i) => Math.max(CFG.gapMin, CFG.gapStart - CFG.gapStep * i);
export const flightTime = (i) => Math.max(CFG.flightMin, CFG.flightStart - CFG.flightStep * i);
export const multiplier = (streak) => Math.min(CFG.comboMax, 1 + Math.floor(streak / CFG.comboStep));
export function drainEvents(s) { const e = s.events; s.events = []; return e; }

/** 0 when the ball leaves the thrower, 1 when it reaches its spot. */
export const ballProgress = (s, b) => Math.min(1, Math.max(0, (s.t - b.start) / (b.hitAt - b.start)));

/** Seconds left in a versus match. */
export const timeLeft = (s) => Math.max(0, CFG.versusTime - s.t);

const between = (r, a, b) => a + r() * (b - a);

/** A spot for a ball of this kind, in reach of a hand. */
function spotFor(kind, r) {
  if (kind === 'big') return { u: between(r, -0.35, 0.35), v: between(r, -0.1, 0.5) }; // in front of the chest
  const side = r() < 0.5 ? -1 : 1;
  if (kind === 'gift') return { u: side * between(r, 1.3, 1.9), v: between(r, -1.4, 0.4) }; // a stretch away
  return { u: side * between(r, 0.6, 1.75), v: between(r, -1.45, 0.95) };
}

function pickKind(s) {
  const r = s.rand(), t = s.t;
  let acc = 0;
  for (const [kind, after, chance] of [['gift', CFG.giftAfter, CFG.giftChance], ['ice', CFG.iceAfter, CFG.iceChance], ['big', CFG.bigAfter, CFG.bigChance]]) {
    if (t < after) continue;
    acc += chance;
    if (r < acc) return kind;
  }
  return 'snow';
}

const dist = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);

function throwBall(s, kind, hitAt, pair = null) {
  let spot = spotFor(kind, s.rand);
  // the second ball of a pair goes to the other side of the body: one for each hand
  if (pair) spot = { u: -Math.sign(pair.u) * Math.max(0.6, Math.abs(spot.u)), v: spot.v };
  // keep balls that land around the same time apart, so one hand cannot cover two at once by luck
  const soon = s.balls.filter((b) => Math.abs(b.hitAt - hitAt) < 0.7);
  for (let tries = 0; tries < 12 && !pair && soon.some((b) => dist(b, spot) < CFG.minApart); tries++) spot = spotFor(kind, s.rand);
  const ball = { id: s.nextId++, kind, ...spot, start: s.t, hitAt, near: 0, touched: false };
  s.balls.push(ball);
  s.events.push({ type: 'throw', ball });
  return ball;
}

/** How many hands are close enough to the ball's spot. */
export function handsNear(ball, hands) {
  const reach = ball.kind === 'big' ? CFG.bigReach : CFG.reach;
  let n = 0;
  for (const h of hands ?? []) if (h && dist(h, ball) <= reach) n++;
  return n;
}

/** Advance time by dt. hands: [{ u, v }] in shoulder widths from the shoulder centre (any number, none is fine). */
export function step(s, dt, hands = []) {
  if (s.over) return;
  s.t += dt;

  // throw
  const stopThrowing = s.versus && s.t + flightTime(s.throws) > CFG.versusTime;
  if (!stopThrowing && s.t >= s.nextAt) {
    const i = s.throws++;
    const hitAt = s.t + flightTime(i);
    const kind = pickKind(s);
    const first = throwBall(s, kind, hitAt);
    if (kind === 'snow' && s.t >= CFG.doubleAfter && s.rand() < CFG.doubleChance) throwBall(s, 'snow', hitAt, first);
    s.nextAt = s.t + throwGap(i);
  }

  // touches in the last moments of each ball's flight
  for (const b of s.balls) {
    if (s.t < b.hitAt - CFG.window) continue;
    const n = handsNear(b, hands);
    b.near = Math.max(b.near, n);
    if (n > 0) b.touched = true;
  }

  // judge balls that arrived
  const landed = s.balls.filter((b) => s.t >= b.hitAt);
  if (landed.length) {
    s.balls = s.balls.filter((b) => s.t < b.hitAt);
    for (const b of landed) judge(s, b);
  }

  const done = s.versus ? s.t >= CFG.versusTime && s.balls.length === 0 : s.lives <= 0;
  if (done && !s.over) { s.over = true; s.events.push({ type: 'over' }); }
}

function good(s, ball, base, type) {
  const points = base * multiplier(s.streak);
  s.score += points;
  s.streak++;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  s.events.push({ type, ball, points, streak: s.streak });
}

function bad(s, ball, type) {
  s.streak = 0;
  if (!s.versus) s.lives = Math.max(0, s.lives - 1);
  s.events.push({ type, ball, lives: s.lives });
}

function judge(s, b) {
  const need = b.kind === 'big' && !s.oneHand ? 2 : 1;
  switch (b.kind) {
    case 'snow':
    case 'big':
      if (b.near >= need) { s.blocked++; good(s, b, CFG.points[b.kind], 'block'); } else { s.hits++; bad(s, b, 'hit'); }
      break;
    case 'ice':
      if (b.touched) { s.hits++; bad(s, b, 'hurt'); } else { s.iceDodged++; s.events.push({ type: 'dodge', ball: b }); }
      break;
    case 'gift':
      if (b.touched) { s.gifts++; good(s, b, CFG.points.gift, 'catch'); } else s.events.push({ type: 'gone', ball: b });
      break;
  }
}

/** Index of the winner of a 2-player match, or -1 for a draw. */
export function versusWinner(games) {
  const [a, b] = games.map((g) => g.score);
  return a === b ? -1 : a > b ? 0 : 1;
}

/** Hand points in field units to game units around an anchor { x, y, sw } (shoulder centre and width). */
export const toBody = (pts, anchor) => pts.map((p) => ({ u: (p.x - anchor.x) / anchor.sw, v: (p.y - anchor.y) / anchor.sw }));
/** A spot in game units back to field units. */
export const toField = (spot, anchor) => ({ x: anchor.x + spot.u * anchor.sw, y: anchor.y + spot.v * anchor.sw });
