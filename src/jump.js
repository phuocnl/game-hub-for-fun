// Jump detection from MediaPipe pose landmarks (normalized image coords, y grows downward).
// Pure logic: no DOM, so it can be unit-tested with synthetic landmarks.

export const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_HIP: 23, R_HIP: 24,
  L_ANKLE: 27, R_ANKLE: 28,
};

const VIS_MIN = 0.5;

const visible = (p) => p && (p.visibility === undefined || p.visibility >= VIS_MIN);

/** Hip height, torso length and body flags for one frame, or null if the torso is not tracked. */
export function bodyMetrics(lm) {
  if (!lm) return null;
  const ls = lm[LM.L_SHOULDER], rs = lm[LM.R_SHOULDER], lh = lm[LM.L_HIP], rh = lm[LM.R_HIP];
  if (!visible(ls) || !visible(rs) || !visible(lh) || !visible(rh)) return null;
  const shoulderY = (ls.y + rs.y) / 2;
  const hipY = (lh.y + rh.y) / 2;
  const torso = hipY - shoulderY;
  if (torso < 0.04) return null; // too far away or lying down
  const feetVisible = visible(lm[LM.L_ANKLE]) && visible(lm[LM.R_ANKLE])
    && lm[LM.L_ANKLE].y < 0.99 && lm[LM.R_ANKLE].y < 0.99;
  const headVisible = visible(lm[LM.NOSE]) && lm[LM.NOSE].y > 0.01;
  return { hipY, shoulderY, torso, feetVisible, headVisible, cx: (lh.x + rh.x) / 2, shoulderCx: (ls.x + rs.x) / 2 };
}

export const DEFAULTS = {
  calibMs: 2500,       // how long the player must stand still
  stillTol: 0.08,      // allowed hip wobble during calibration, as a fraction of torso length
  riseThreshold: 0.13, // hip must rise this much (fraction of torso) to count as a jump
  strongRise: 0.24,    // a rise this big counts even if velocity was missed (low frame rate)
  velThreshold: 0.8,   // upward hip speed in torso-lengths per second
  landThreshold: 0.06, // back below this rise = landed
  cooldownMs: 300,
  duckThreshold: 0.2,  // hips this far BELOW standing height (fraction of torso) = ducking
  duckRelease: 0.1,    // back above this = standing again (hysteresis, so it doesn't flicker)
  leanThreshold: 0.3,  // shoulders this far sideways from the hips (fraction of torso) = leaning
  leanRelease: 0.15,   // back under this = upright
  lostMs: 700,         // no torso for this long = "lost"
  smoothing: 0.55,     // EMA weight of the newest hip sample
};

export class JumpDetector {
  constructor(opts = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.reset();
  }

  reset() {
    this.calibrated = false;
    this.baseline = 0;
    this.torso = 0;
    this.samples = [];
    this.state = 'ground';
    this.smoothY = null;
    this.prevY = null;
    this.prevT = null;
    this.vel = 0;
    this.rise = 0;
    this.lastJumpT = -Infinity;
    this.lastSeenT = null;
    this.jumps = 0;
    this.ducking = false;
    this.ducks = 0;
    this.lean = 0;      // + = toward the right of the (mirrored) screen
    this.leanBase = 0;  // natural tilt while standing, measured during calibration
    this.side = 0;      // -1 leaning left, 0 upright, 1 leaning right (as seen on screen)
    this.leans = 0;
    this.lastMetrics = null;
  }

  /** Keep calibration but forget motion history (e.g. after a pause). */
  softReset() {
    this.smoothY = null;
    this.prevY = null;
    this.prevT = null;
    this.vel = 0;
    this.state = 'ground';
    this.ducking = false;
    this.side = 0;
  }

  /**
   * Feed one frame. Returns
   * { event: 'jump'|'duck'|'lean'|null, phase: 'lost'|'calibrating'|'ready'|'air'|'duck', ducking,
   *   side, rise, vel, progress, metrics }. `ducking` stays true for as long as the player
   *   crouches; `side` (-1/0/1) for as long as they lean left/right as seen on the screen.
   */
  update(landmarks, tMs) {
    const m = bodyMetrics(landmarks);
    this.lastMetrics = m;
    if (!m) {
      const lost = this.lastSeenT === null || tMs - this.lastSeenT > this.o.lostMs;
      if (!this.calibrated) this.samples = [];
      if (lost) this.softReset();
      return this._out(null, lost ? 'lost' : this._phase(), m);
    }
    this.lastSeenT = tMs;
    if (!this.calibrated) return this._calibrate(m, tMs);
    return this._detect(m, tMs);
  }

  _calibrate(m, t) {
    const s = this.samples;
    if (s.length) {
      const mean = s.reduce((a, b) => a + b.hipY, 0) / s.length;
      const torso = s.reduce((a, b) => a + b.torso, 0) / s.length;
      if (Math.abs(m.hipY - mean) > this.o.stillTol * torso) s.length = 0; // moved: start over
    }
    s.push({ t, hipY: m.hipY, torso: m.torso, tilt: m.shoulderCx - m.cx });
    const progress = Math.min(1, (t - s[0].t) / this.o.calibMs);
    if (progress >= 1 && s.length >= 5) {
      this.baseline = s.reduce((a, b) => a + b.hipY, 0) / s.length;
      this.torso = s.reduce((a, b) => a + b.torso, 0) / s.length;
      this.leanBase = s.reduce((a, b) => a + b.tilt, 0) / s.length;
      this.calibrated = true;
      this.samples = [];
      this.smoothY = m.hipY;
      this.prevY = m.hipY;
      this.prevT = t;
      return this._out(null, 'ready', m, 1);
    }
    return this._out(null, 'calibrating', m, progress);
  }

  _detect(m, t) {
    const o = this.o;
    this.smoothY = this.smoothY === null ? m.hipY : this.smoothY + (m.hipY - this.smoothY) * o.smoothing;
    if (this.prevY !== null && t > this.prevT) {
      const dt = (t - this.prevT) / 1000;
      const v = (this.prevY - m.hipY) / dt / this.torso; // + = moving up
      this.vel = this.vel * 0.4 + v * 0.6;
    }
    this.prevY = m.hipY;
    this.prevT = t;
    this.rise = (this.baseline - this.smoothY) / this.torso;

    let event = null;
    // Lean: shoulders shifted sideways over the hips. The view is mirrored, so a shoulder
    // with a higher raw x appears further LEFT on screen.
    this.lean = -((m.shoulderCx - m.cx) - this.leanBase) / this.torso;
    const want = Math.abs(this.lean) > o.leanThreshold ? Math.sign(this.lean)
      : Math.abs(this.lean) < o.leanRelease ? 0 : this.side;
    if (want !== this.side) {
      this.side = want;
      if (want !== 0) { this.leans++; event = 'lean'; }
    }
    // Crouch: hips well below standing height. Held for as long as the player stays down.
    if (this.state === 'ground') {
      if (!this.ducking && this.rise < -o.duckThreshold) {
        this.ducking = true;
        this.ducks++;
        event = event || 'duck';
      } else if (this.ducking && this.rise > -o.duckRelease) {
        this.ducking = false;
      }
    }
    if (this.ducking) {
      // no jump or drift while crouched
    } else if (this.state === 'ground') {
      const ready = t - this.lastJumpT > o.cooldownMs;
      const fast = this.rise > o.riseThreshold && this.vel > o.velThreshold;
      const big = this.rise > o.strongRise;
      if (ready && (fast || big)) {
        event = 'jump';
        this.state = 'air';
        this.lastJumpT = t;
        this.jumps++;
      } else if (Math.abs(this.rise) < 0.05 && Math.abs(this.vel) < 0.3) {
        // Slow drift (player shuffles closer/further): follow it gently.
        this.baseline += (m.hipY - this.baseline) * 0.02;
        this.torso += (m.torso - this.torso) * 0.02;
      }
    } else if (this.rise < o.landThreshold) {
      this.state = 'ground';
    }
    return this._out(event, this._phase(), m);
  }

  _phase() {
    if (!this.calibrated) return 'calibrating';
    if (this.ducking) return 'duck';
    return this.state === 'air' ? 'air' : 'ready';
  }

  _out(event, phase, metrics, progress = this.calibrated ? 1 : 0) {
    return { event, phase, ducking: this.ducking, side: this.side, rise: this.rise, vel: this.vel, progress, metrics };
  }
}

/**
 * Match detected poses to players. The webcam view is shown mirrored, so a person on the
 * left of the screen has a high raw x. One player: the biggest (closest) body wins, so a
 * passer-by behind the player is ignored. Two players: P1 is whoever stands on the left
 * half of the mirrored view, P2 on the right; a lone person counts for the half they are in.
 * Returns an array of `players` entries, each landmarks or null.
 */
export function assignPoses(poses, players = 1) {
  const bodies = (poses || [])
    .map((lm) => ({ lm, m: bodyMetrics(lm) }))
    .filter((b) => b.m);
  if (players === 1) {
    bodies.sort((a, b) => b.m.torso - a.m.torso);
    return [bodies[0]?.lm ?? null];
  }
  const screenX = (b) => 1 - b.m.cx;
  bodies.sort((a, b) => b.m.torso - a.m.torso);
  const two = bodies.slice(0, 2).sort((a, b) => screenX(a) - screenX(b));
  if (two.length === 2) return [two[0].lm, two[1].lm];
  if (two.length === 1) return screenX(two[0]) < 0.5 ? [two[0].lm, null] : [null, two[0].lm];
  return [null, null];
}
