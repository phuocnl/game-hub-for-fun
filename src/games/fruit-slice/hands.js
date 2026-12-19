// Turns MediaPipe pose landmarks into blade points in field units.
// The webcam is drawn mirrored and scaled to cover the screen; hands are mapped through the same transform
// so a blade appears exactly over the player's hand in the picture.

// Pose landmark indices: wrist, pinky knuckle, index knuckle, per side of the body.
export const HAND_POINTS = {
  // Body's left hand shows on the right of the mirrored picture and the other way round;
  // labels here follow the screen so players see "left" where they expect it.
  screenRight: [15, 17, 19],
  screenLeft: [16, 18, 20],
};
const MIN_VIS = 0.5;

/** Where a raw normalized video point (nx, ny) lands in a field of fieldW × fieldH after mirror + cover fit. */
export function mapToField(nx, ny, videoAspect, fieldW, fieldH) {
  const screenAspect = fieldW / fieldH;
  let w, h; // drawn video size in field units
  if (videoAspect > screenAspect) { h = fieldH; w = fieldH * videoAspect; } else { w = fieldW; h = fieldW / videoAspect; }
  const ox = (fieldW - w) / 2, oy = (fieldH - h) / 2;
  return { x: ox + (1 - nx) * w, y: oy + ny * h };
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
    for (const side of Object.keys(HAND_POINTS)) {
      const c = landmarks ? handCenter(landmarks, HAND_POINTS[side]) : null;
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
