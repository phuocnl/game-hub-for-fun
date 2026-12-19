// Tạo Dáng Qua Tường – rules and pose reading, no DOM.
// A wall with a person-shaped hole comes toward the player; they must strike the hole's pose before it arrives.
// Poses are made of the two arms only, each up, out to the side, or down, so the camera needs the upper body only.
// "Left" and "right" are as the player sees them on the mirrored screen.

export const CFG = {
  lives: 3,
  versusWalls: 15,       // walls in a 2-player match
  firstGap: 1.5,         // seconds before the first wall
  gap: 1.1,              // seconds between a wall's arrival and the next one appearing
  approachStart: 4.6,    // seconds a wall takes to arrive, at first
  approachMin: 2.2,      // ... never faster than this
  approachStep: 0.14,    // ... and this much faster with each wall
  hold: 0.25,            // seconds the pose must be held when the wall arrives
  latency: 0.2,          // camera lag: a pose that ended this recently still counts
  perfect: 1.0,          // held this long: "perfect"
  passPoints: 100,
  streakPoints: 10,      // extra per wall already passed in a row
  perfectPoints: 50,
};

export const ARM = ['up', 'side', 'down'];

export const POSES = [
  { id: 'Y', left: 'up', right: 'up', name: 'Chữ Y', hint: 'Giơ hai tay lên cao' },
  { id: 'T', left: 'side', right: 'side', name: 'Chữ T', hint: 'Dang hai tay sang ngang' },
  { id: 'leftUp', left: 'up', right: 'down', name: 'Giơ tay trái', hint: 'Tay trái lên, tay phải buông' },
  { id: 'rightUp', left: 'down', right: 'up', name: 'Giơ tay phải', hint: 'Tay phải lên, tay trái buông' },
  { id: 'leftSide', left: 'side', right: 'down', name: 'Dang tay trái', hint: 'Tay trái ngang, tay phải buông' },
  { id: 'rightSide', left: 'down', right: 'side', name: 'Dang tay phải', hint: 'Tay phải ngang, tay trái buông' },
  { id: 'leftUpRightSide', left: 'up', right: 'side', name: 'Cờ hiệu trái', hint: 'Tay trái lên, tay phải ngang' },
  { id: 'rightUpLeftSide', left: 'side', right: 'up', name: 'Cờ hiệu phải', hint: 'Tay phải lên, tay trái ngang' },
];

export const matches = (pose, target) => !!pose && pose.left === target.left && pose.right === target.right;

// ---------------- reading a pose from the camera ----------------

const MIN_VIS = 0.5;
const deg = (r) => (r * 180) / Math.PI;

/**
 * One arm's state from screen points (x to the right, y down, same scale on both axes).
 * outward: -1 for the arm on the left of the screen, +1 for the right one. sw: shoulder width.
 * hand is the wrist, or the elbow when the wrist is out of view (then lengths are halved).
 */
export function classifyArm(shoulder, hand, sw, outward, { fromElbow = false } = {}) {
  if (!shoulder || !hand || !(sw > 0)) return null;
  const k = fromElbow ? 0.5 : 1;
  const dx = (hand.x - shoulder.x) * outward; // > 0: away from the body
  const dy = shoulder.y - hand.y;             // > 0: above the shoulder
  const len = Math.hypot(dx, dy);
  const a = deg(Math.atan2(dy, dx));          // 90 up, 0 straight out, -90 down
  if (a >= 45 && a <= 135 && len >= 0.6 * sw * k) return 'up';
  if (a >= -28 && a <= 28 && len >= 0.75 * sw * k) return 'side';
  if (a <= -50 && a >= -130 && len >= 0.45 * sw * k) return 'down';
  return null; // in between, or folded: no clear state
}

/**
 * Screen-space body from raw MediaPipe landmarks: mirrored like the picture, x scaled by the video aspect
 * so both axes share a unit. Sides are decided by where the shoulders appear, not by landmark labels.
 */
export function screenBody(landmarks, aspect = 4 / 3) {
  if (!landmarks) return null;
  const P = (i) => {
    const p = landmarks[i];
    return p && (p.visibility ?? 1) >= MIN_VIS ? { x: (1 - p.x) * aspect, y: p.y } : null;
  };
  const a = P(11), b = P(12);
  if (!a || !b) return null;
  const aLeft = a.x < b.x;
  const [ls, rs] = aLeft ? [a, b] : [b, a];
  const side = (shoulderIdx) => ({ shoulder: P(shoulderIdx), elbow: P(shoulderIdx + 2), wrist: P(shoulderIdx + 4) });
  const L = aLeft ? side(11) : side(12);
  const R = aLeft ? side(12) : side(11);
  return {
    sw: Math.abs(rs.x - ls.x),
    center: { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 },
    left: L, right: R,
    nose: P(0),
  };
}

function armState(arm, sw, outward) {
  if (arm.wrist) return classifyArm(arm.shoulder, arm.wrist, sw, outward);
  if (arm.elbow) return classifyArm(arm.shoulder, arm.elbow, sw, outward, { fromElbow: true });
  return null;
}

/** { left, right } arm states as the player sees them, or null when the shoulders are not in view. */
export function readPose(landmarks, aspect = 4 / 3) {
  const b = screenBody(landmarks, aspect);
  if (!b) return null;
  return { left: armState(b.left, b.sw, -1), right: armState(b.right, b.sw, 1) };
}

// ---------------- the shape of a pose, for the hole and the keyboard avatar ----------------

const ARM_ANGLE = { up: 72, side: 0, down: -78 }; // degrees from horizontal, outward

/**
 * Stick figure of a pose around shoulder centre (cx, cy) for shoulder width sw, in screen units.
 * Returns joints; arms are straight. The same numbers draw the wall's hole and the keyboard avatar.
 */
export function poseSkeleton(pose, cx, cy, sw) {
  const arm = (state, outward) => {
    const a = (ARM_ANGLE[state ?? 'down'] * Math.PI) / 180;
    const sx = cx + outward * sw / 2, sy = cy;
    const L = 1.35 * sw;
    const ux = Math.cos(a) * outward, uy = -Math.sin(a);
    return {
      shoulder: { x: sx, y: sy },
      elbow: { x: sx + ux * L * 0.5, y: sy + uy * L * 0.5 },
      wrist: { x: sx + ux * L, y: sy + uy * L },
    };
  };
  return {
    head: { x: cx, y: cy - 0.72 * sw, r: 0.36 * sw },
    left: arm(pose.left, -1),
    right: arm(pose.right, 1),
    hips: { l: { x: cx - 0.32 * sw, y: cy + 1.55 * sw }, r: { x: cx + 0.32 * sw, y: cy + 1.55 * sw } },
    feet: { l: { x: cx - 0.42 * sw, y: cy + 3.3 * sw }, r: { x: cx + 0.42 * sw, y: cy + 3.3 * sw } },
  };
}

// ---------------- the game ----------------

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

/** versus: a fixed number of walls and no lives; both players get games made with the same seed. */
export function createGame({ versus = false, seed = Date.now() } = {}) {
  const s = {
    versus, rand: rng(seed),
    t: 0, score: 0, lives: CFG.lives,
    passed: 0, perfects: 0, streak: 0, bestStreak: 0, walls: 0,
    wall: null,         // { pose, index, start, hitAt }
    nextAt: CFG.firstGap,
    lastPoseId: null,
    hold: { since: 0, last: -1, held: 0 }, // current matching stretch, for the wall on screen
    events: [], over: false,
  };
  return s;
}

export const approachTime = (index) => Math.max(CFG.approachMin, CFG.approachStart - CFG.approachStep * index);
export function drainEvents(s) { const e = s.events; s.events = []; return e; }

/** 0 when the wall appears far away, 1 when it reaches the player. */
export const wallProgress = (s) => s.wall ? Math.min(1, (s.t - s.wall.start) / (s.wall.hitAt - s.wall.start)) : 0;

function nextPose(s) {
  const choices = POSES.filter((p) => p.id !== s.lastPoseId);
  const p = choices[Math.floor(s.rand() * choices.length)];
  s.lastPoseId = p.id;
  return p;
}

/** Advance time by dt with the player's current pose ({ left, right } or null). */
export function step(s, dt, pose) {
  if (s.over) return;
  s.t += dt;

  if (!s.wall && s.t >= s.nextAt) {
    const index = s.walls++;
    s.wall = { pose: nextPose(s), index, start: s.t, hitAt: s.t + approachTime(index) };
    s.hold = { since: 0, last: -1, held: 0 };
    s.events.push({ type: 'wall', wall: s.wall });
  }
  if (!s.wall) return;

  // follow the current stretch of holding the right pose
  const h = s.hold;
  if (matches(pose, s.wall.pose)) {
    if (!h.since) h.since = s.t;
    h.last = s.t;
    h.held = s.t - h.since;
  } else h.since = 0;

  if (s.t >= s.wall.hitAt) judge(s);
}

function judge(s) {
  const { hold: h, wall } = s;
  const recent = h.last >= 0 && s.t - h.last <= CFG.latency + 1e-9;
  const pass = recent && h.held >= CFG.hold - 1e-9;
  if (pass) {
    const perfect = h.held >= CFG.perfect;
    const points = CFG.passPoints + s.streak * CFG.streakPoints + (perfect ? CFG.perfectPoints : 0);
    s.score += points;
    s.passed++;
    if (perfect) s.perfects++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.events.push({ type: 'pass', wall, perfect, points, streak: s.streak });
  } else {
    s.streak = 0;
    if (!s.versus) s.lives--;
    s.events.push({ type: 'fail', wall, lives: s.lives });
  }
  s.wall = null;
  s.nextAt = s.t + CFG.gap;
  if ((!s.versus && s.lives <= 0) || (s.versus && s.walls >= CFG.versusWalls)) {
    s.over = true;
    s.events.push({ type: 'over' });
  }
}

/** Index of the winner of a 2-player match, or -1 for a draw. */
export function versusWinner(games) {
  const [a, b] = games.map((g) => g.score);
  return a === b ? -1 : a > b ? 0 : 1;
}

/**
 * Steadies the pose read from the camera: an arm changes state only after the new state (or "unclear")
 * has been seen for `settle` seconds, so a single misread frame does not break a hold.
 */
export class PoseFilter {
  constructor({ settle = 0.12 } = {}) {
    this.settle = settle;
    this.reset();
  }

  reset() {
    // cand: the state waiting to be adopted; undefined when none (null means "arm unclear", a real candidate)
    this.arms = { left: { state: null, cand: undefined, since: 0 }, right: { state: null, cand: undefined, since: 0 } };
  }

  /** raw: { left, right } or null (no body). Returns the steady pose, or null while neither arm is known. */
  update(raw, t) {
    for (const side of ['left', 'right']) {
      const a = this.arms[side];
      const v = raw ? raw[side] : null;
      if (v === a.state) { a.cand = undefined; continue; }
      if (v !== a.cand) { a.cand = v; a.since = t; }
      if (t - a.since >= this.settle - 1e-9) { a.state = v; a.cand = undefined; }
    }
    const { left, right } = this.arms;
    return left.state || right.state ? { left: left.state, right: right.state } : null;
  }
}
