// Bodies seen by the webcam, in game terms: where hands and joints are on screen, who is which player,
// and whether players are still in view. Shared by the motion games; no DOM, so it is unit-tested.
// The webcam is drawn mirrored and scaled to cover the screen; points are mapped through the same transform
// so whatever a game draws at a hand appears exactly over that hand in the picture.

// Pose landmark indices used by the games
export const JOINT = {
  nose: 0,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
};

// Pose landmark indices: wrist, pinky knuckle, index knuckle, per side of the body.
// The two hands' landmarks (wrist, pinky knuckle, index knuckle) for each family of indices.
export const HAND_POINTS = {
  a: [15, 17, 19], // shoulder 11's side
  b: [16, 18, 20], // shoulder 12's side
};
const MIN_VIS = 0.5;

/**
 * Which hand shows on which side of the mirrored screen, decided by where the shoulders appear rather than
 * by MediaPipe's left/right labels: { screenLeft: ids, screenRight: ids }.
 */
export function screenHands(landmarks) {
  const a = landmarks?.[11], b = landmarks?.[12];
  const aOnLeft = !a || !b || (1 - a.x) <= (1 - b.x);
  return aOnLeft ? { screenLeft: HAND_POINTS.a, screenRight: HAND_POINTS.b } : { screenLeft: HAND_POINTS.b, screenRight: HAND_POINTS.a };
}

/** Where a raw normalized video point (nx, ny) lands in a field of fieldW × fieldH after mirror + cover fit. */
export function mapToField(nx, ny, videoAspect, fieldW, fieldH) {
  const screenAspect = fieldW / fieldH;
  let w, h; // drawn video size in field units
  if (videoAspect > screenAspect) { h = fieldH; w = fieldH * videoAspect; } else { w = fieldW; h = fieldW / videoAspect; }
  const ox = (fieldW - w) / 2, oy = (fieldH - h) / 2;
  return { x: ox + (1 - nx) * w, y: oy + ny * h };
}

/** One landmark in field units, or null when the camera can't see it well. */
export function jointToField(landmarks, i, videoAspect, fieldW, fieldH) {
  const p = landmarks?.[i];
  if (!p || (p.visibility ?? 1) < MIN_VIS) return null;
  return mapToField(p.x, p.y, videoAspect, fieldW, fieldH);
}

/** Center of a hand from its landmarks, or null when the camera can't see it well. */
export function handCenter(landmarks, ids) {
  let x = 0, y = 0, n = 0;
  for (const i of ids) {
    const p = landmarks[i];
    if (!p || (p.visibility ?? 1) < MIN_VIS) continue;
    x += p.x; y += p.y; n++;
  }
  // The wrist alone is too far from the fingers; need at least two of the three points.
  return n >= 2 ? { x: x / n, y: y / n } : null;
}

/** Picks the person closest to the camera (widest shoulders) when several are in view. */
export function mainBody(poses) {
  let best = null, bestW = 0;
  for (const lm of poses) {
    const w = Math.abs(lm[11].x - lm[12].x);
    if (w > bestW) { bestW = w; best = lm; }
  }
  return best;
}

/**
 * Two players side by side: whoever stands in the left half of the (mirrored) picture is player 1,
 * the right half is player 2. In each half the person closest to the camera wins over passers-by.
 * Returns [bodyOfPlayer1 | null, bodyOfPlayer2 | null].
 */
export function assignPlayers(poses) {
  const out = [null, null], widths = [0, 0];
  for (const lm of poses ?? []) {
    const ls = lm[11], rs = lm[12];
    if (!ls || !rs || (ls.visibility ?? 1) < MIN_VIS || (rs.visibility ?? 1) < MIN_VIS) continue;
    const screenX = 1 - (ls.x + rs.x) / 2; // mirrored, as the players see themselves
    const i = screenX < 0.5 ? 0 : 1;
    const w = Math.abs(ls.x - rs.x);
    if (w > widths[i]) { widths[i] = w; out[i] = lm; }
  }
  return out;
}

/**
 * Tracks both hands over time. update() returns, per visible hand, the segment it moved since the last
 * frame, ready to pass to slash(). A light smoothing keeps resting hands from jittering into cuts.
 */
export class HandTracker {
  constructor({ smoothing = 0.65, maxGap = 0.2 } = {}) {
    this.smoothing = smoothing; // weight of the new sample
    this.maxGap = maxGap;       // seconds: longer gaps start a fresh trail instead of a giant slash
    this.hands = { screenLeft: null, screenRight: null };
  }

  reset() { this.hands = { screenLeft: null, screenRight: null }; }

  /** landmarks: one body or null. t in seconds. Returns [{ hand, x0, y0, x1, y1, dt }] and current points. */
  update(landmarks, t, videoAspect, fieldW, fieldH) {
    const moves = [];
    const sides = screenHands(landmarks);
    for (const side of ['screenLeft', 'screenRight']) {
      const c = landmarks ? handCenter(landmarks, sides[side]) : null;
      const prev = this.hands[side];
      if (!c) { this.hands[side] = null; continue; }
      const raw = mapToField(c.x, c.y, videoAspect, fieldW, fieldH);
      if (!prev || t - prev.t > this.maxGap) { this.hands[side] = { ...raw, t }; continue; }
      const a = this.smoothing;
      const cur = { x: prev.x + (raw.x - prev.x) * a, y: prev.y + (raw.y - prev.y) * a, t };
      moves.push({ hand: side, x0: prev.x, y0: prev.y, x1: cur.x, y1: cur.y, dt: t - prev.t });
      this.hands[side] = cur;
    }
    return moves;
  }

  /** Hands currently visible, for drawing cursors. */
  points() {
    return Object.entries(this.hands).filter(([, p]) => p).map(([hand, p]) => ({ hand, x: p.x, y: p.y }));
  }
}

/**
 * Notices when a player leaves the camera's view, so a game can pause, and when everyone is back.
 * Feed it the players' bodies every camera frame (null for a player not seen).
 */
export class PresenceWatch {
  constructor(players = 1, { lostAfter = 1, backAfter = 0.6 } = {}) {
    this.lostAfter = lostAfter;   // seconds unseen before a player counts as gone
    this.backAfter = backAfter;   // seconds seen again before play resumes
    this.setPlayers(players);
  }

  setPlayers(n, t = 0) {
    this.players = n;
    this.lastSeen = Array(n).fill(t);
    this.since = Array(n).fill(0);
  }

  /** Start counting from now, e.g. when a match starts, so time spent in menus does not count as gone. */
  reset(t) { this.setPlayers(this.players, t); }

  update(bodies, t) {
    for (let i = 0; i < this.players; i++) {
      if (bodies[i]) { this.lastSeen[i] = t; if (!this.since[i]) this.since[i] = t; } else this.since[i] = 0;
    }
  }

  /** Index of a player who has been out of view too long, or -1. */
  missing(t) {
    for (let i = 0; i < this.players; i++) if (t - this.lastSeen[i] > this.lostAfter) return i;
    return -1;
  }

  /** True once every player has been back in view long enough. */
  allBack(t) {
    for (let i = 0; i < this.players; i++) if (!this.since[i] || t - this.since[i] < this.backAfter) return false;
    return true;
  }
}
