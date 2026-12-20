// Bắt Quà Rơi – rules, no DOM.
// Things fall from the sky; the player moves a sack along the bottom to catch them.
// Across, positions are fractions of the player's lane (0 = left edge, 1 = right edge), so a full screen and
// half a screen in versus play the same game. Down, positions are field units: 0 at the top, 1000 at the bottom.
//   gift, big: catch them (+points). Letting one fall costs a life (1 player) or the combo (versus).
//   coal:      do not catch it: a life (1 player) or points and the combo (versus).
//   star:      everything counts double for a while.   heart: one more life (1 player only, when one is missing).
import { rng } from '../../shared/rng.js';

export const CFG = {
  lives: 3,
  versusTime: 60,        // seconds in a 2-player match
  top: -50,              // where things appear
  sackY: 850,            // the sack's opening: things are caught as they cross it
  bottom: 1060,          // things are gone below this
  sackW: 0.18,           // width of the sack's opening, fraction of the lane
  itemHalf: 0.025,       // half the width of a falling thing, fraction of the lane
  firstDrop: 1.0,
  gapStart: 1.0,         // seconds between drops at first
  gapMin: 0.42,
  gapStep: 0.012,
  fallStart: 300,        // field units per second at first
  fallMax: 720,
  fallStep: 4.5,         // ... faster by this with each drop
  bigFaster: 1.3,        // big gifts fall faster
  slowBonus: 0.8,        // stars and hearts fall slower
  maxShift: 1.1,         // a gift lands at most this far (lane widths per second between landings) from the one before
  minLandGap: 0.3,       // seconds between two gifts landing, at least
  margin: 0.07,          // nothing falls this close to the lane's edges
  points: { gift: 10, big: 25, heart: 10 },
  coalPenalty: 30,       // versus: points lost for catching coal
  coalAfter: 5, coalChance: 0.22,
  bigAfter: 10, bigChance: 0.12,
  starAfter: 18, starEvery: 20, starChance: 0.25, starTime: 6, // a star at most every 20 s, then a 1 in 4 chance per drop
  heartEvery: 22, heartChance: 0.3,
  comboStep: 8,          // every 8 catches in a row adds 1 to the multiplier
  comboMax: 4,
};

export const KINDS = ['gift', 'big', 'coal', 'star', 'heart'];

/** versus: a timed match with no lives and no hearts; both players get games made with the same seed. */
export function createGame({ versus = false, seed = Date.now() } = {}) {
  return {
    versus, rand: rng(seed),
    t: 0, score: 0, lives: CFG.lives,
    streak: 0, bestStreak: 0, caught: 0, missed: 0, coal: 0, stars: 0,
    starLeft: 0,             // seconds of double points left
    sack: 0.5,               // centre of the sack, fraction of the lane
    drops: 0, nextAt: CFG.firstDrop, nextId: 1,
    lastGiftU: 0.5, lastGiftAt: 0, lastStar: 0, lastHeart: 0,
    items: [],               // falling: { id, kind, u, y, vy }
    events: [], over: false,
  };
}

export const dropGap = (i) => Math.max(CFG.gapMin, CFG.gapStart - CFG.gapStep * i);
export const fallSpeed = (i) => Math.min(CFG.fallMax, CFG.fallStart + CFG.fallStep * i);
export const multiplier = (streak) => Math.min(CFG.comboMax, 1 + Math.floor(streak / CFG.comboStep));
export const timeLeft = (s) => Math.max(0, CFG.versusTime - s.t);
export function drainEvents(s) { const e = s.events; s.events = []; return e; }

/** Whether a thing at u is inside the sack centred at sack. */
export const inSack = (u, sack) => Math.abs(u - sack) <= CFG.sackW / 2 + CFG.itemHalf;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function pickKind(s) {
  const t = s.t;
  if (t >= CFG.starAfter && t - s.lastStar >= CFG.starEvery && s.rand() < CFG.starChance) { s.lastStar = t; return 'star'; }
  // hearts only for one player, and only when a life is missing (the versus stream never draws here)
  if (!s.versus && s.lives < CFG.lives && t - s.lastHeart >= CFG.heartEvery && s.rand() < CFG.heartChance) { s.lastHeart = t; return 'heart'; }
  const r = s.rand();
  if (t >= CFG.coalAfter && r < CFG.coalChance) return 'coal';
  if (t >= CFG.bigAfter && r < CFG.coalChance + CFG.bigChance) return 'big';
  return 'gift';
}

function drop(s) {
  const i = s.drops++;
  let kind = pickKind(s);
  const arriveAt = (k) => s.t + (CFG.sackY - CFG.top) / (fallSpeed(i) * (k === 'big' ? CFG.bigFaster : 1));
  // a fast big gift must not land before (or with) the gift dropped just before it: make it a normal one
  if (kind === 'big' && arriveAt('big') < s.lastGiftAt + CFG.minLandGap) kind = 'gift';
  const lo = CFG.margin, hi = 1 - CFG.margin;
  let u = lo + s.rand() * (hi - lo);
  if (kind === 'gift' || kind === 'big') {
    // keep each gift within reach of the last one, so the player can always get there in time
    const at = arriveAt(kind);
    const reach = CFG.maxShift * Math.max(0, at - s.lastGiftAt);
    u = clamp(u, s.lastGiftU - reach, s.lastGiftU + reach);
    s.lastGiftU = u; s.lastGiftAt = at;
  }
  const speed = fallSpeed(i) * (kind === 'big' ? CFG.bigFaster : kind === 'star' || kind === 'heart' ? CFG.slowBonus : 1);
  const item = { id: s.nextId++, kind, u, y: CFG.top, vy: speed };
  s.items.push(item);
  s.events.push({ type: 'drop', item });
  s.nextAt = s.t + dropGap(i);
}

/** Seconds a drop made now would take to reach the sack. */
const fallTime = (s) => (CFG.sackY - CFG.top) / (fallSpeed(s.drops) * CFG.slowBonus);

/** Advance time by dt with the sack's centre at sack (fraction of the lane; it is kept inside the lane). */
export function step(s, dt, sack = s.sack) {
  if (s.over) return;
  s.t += dt;
  s.sack = clamp(sack, CFG.sackW / 2, 1 - CFG.sackW / 2);
  s.starLeft = Math.max(0, s.starLeft - dt);

  const stopDropping = s.versus && s.t + fallTime(s) > CFG.versusTime;
  if (!stopDropping && s.t >= s.nextAt) drop(s);

  const keep = [];
  for (const it of s.items) {
    const y0 = it.y;
    it.y += it.vy * dt;
    if (y0 < CFG.sackY && it.y >= CFG.sackY && inSack(it.u, s.sack)) { caught(s, it); continue; }
    if (it.y > CFG.bottom) { fell(s, it); continue; }
    keep.push(it);
  }
  s.items = keep;

  const done = s.versus ? s.t >= CFG.versusTime && s.items.length === 0 : s.lives <= 0;
  if (done) { s.over = true; s.events.push({ type: 'over' }); }
}

function addPoints(s, item, base) {
  const points = base * multiplier(s.streak) * (s.starLeft > 0 ? 2 : 1);
  s.score += points;
  s.streak++;
  s.caught++;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  s.events.push({ type: 'catch', item, points, streak: s.streak });
}

function caught(s, it) {
  switch (it.kind) {
    case 'gift': case 'big':
      addPoints(s, it, CFG.points[it.kind]);
      break;
    case 'coal': {
      s.coal++;
      s.streak = 0;
      let lost = 0;
      if (s.versus) { lost = Math.min(s.score, CFG.coalPenalty); s.score -= lost; } else s.lives = Math.max(0, s.lives - 1);
      s.events.push({ type: 'coal', item: it, lives: s.lives, lost });
      break;
    }
    case 'star':
      s.stars++;
      s.starLeft = CFG.starTime;
      s.events.push({ type: 'star', item: it });
      break;
    case 'heart':
      if (s.lives < CFG.lives) { s.lives++; s.events.push({ type: 'heart', item: it, lives: s.lives }); } else addPoints(s, it, CFG.points.heart);
      break;
  }
}

function fell(s, it) {
  if (it.kind !== 'gift' && it.kind !== 'big') return; // coal, stars and hearts may fall
  s.missed++;
  s.streak = 0;
  if (!s.versus) s.lives = Math.max(0, s.lives - 1);
  s.events.push({ type: 'miss', item: it, lives: s.lives });
}

/** Index of the winner of a 2-player match, or -1 for a draw. */
export function versusWinner(games) {
  const [a, b] = games.map((g) => g.score);
  return a === b ? -1 : a > b ? 0 : 1;
}

/**
 * Where the sack should be for a player standing at bodyX (field units) in a lane [x0, x1]:
 * the body's offset from the lane centre, amplified by gain so a step or two covers the whole lane.
 */
export function sackFromBody(bodyX, x0, x1, gain) {
  const w = x1 - x0;
  return clamp(0.5 + ((bodyX - (x0 + w / 2)) / w) * gain, 0, 1);
}

/** Moves the sack toward target at no more than speed (lanes per second). */
export const approach = (from, target, speed, dt) => from + clamp(target - from, -speed * dt, speed * dt);
