// Canvas drawing for Tạo Dáng Qua Tường, in field units (height 1000) like the other games.
// Each player has a lane (the whole screen, or one half in versus) with an anchor: their shoulder centre and
// shoulder width on screen. The wall's hole is drawn around that anchor so it fits the player's own body.
import { mapToField } from '../../shared/body.js';
import { poseSkeleton } from './wall.js';

const TAU = Math.PI * 2;
const WALL = { brick: '#e8694a', mortar: '#b8442c', edge: '#7a2a1a' };
const OK = '#5cf08a', NEUTRAL = '#ffffff', HOLE = '#3dd6c6';

const ease = (p) => p * p; // walls speed up as they come close
const wallScale = (p) => 0.16 + 0.84 * ease(p);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.off = document.createElement('canvas'); // the wall is drawn here, then the hole is cut out
    this.og = this.off.getContext('2d');
    this.fieldW = 1778;
    this.fx = [];      // wall effects after judgement: { lane, kind, t0, sk, anchor }
    this.pops = [];
    this.debris = [];
    this.shake = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
      this.off.width = w; this.off.height = h;
    }
    this.scale = h / 1000;
    this.fieldW = (w / h) * 1000;
    return this.fieldW;
  }

  clearEffects() { this.fx = []; this.pops = []; this.debris = []; this.shake = 0; }

  pop(x, y, text, { color = '#fff', size = 64 } = {}) { this.pops.push({ x, y, text, color, size, age: 0 }); }

  /** A wall was judged: keep it on screen a moment longer, flying past or crashing. */
  wallFx(lane, kind, pose, anchor) {
    this.fx.push({ lane, kind, pose, anchor: { ...anchor }, age: 0 });
    if (kind === 'fail') {
      this.shake = 0.4;
      for (let i = 0; i < 26; i++) {
        this.debris.push({
          x: anchor.x + (Math.random() - 0.5) * anchor.sw * 4, y: anchor.y + (Math.random() - 0.3) * anchor.sw * 3,
          vx: (Math.random() - 0.5) * 600, vy: -200 - Math.random() * 500, s: 14 + Math.random() * 22,
          rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 8, age: 0,
        });
      }
    }
  }

  update(dt) {
    for (const f of this.fx) f.age += dt;
    this.fx = this.fx.filter((f) => f.age < 0.6);
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < 1.1);
    for (const d of this.debris) { d.age += dt; d.vy += 1600 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.spin * dt; }
    this.debris = this.debris.filter((d) => d.y < 1100);
    this.shake = Math.max(0, this.shake - dt);
  }

  /** Field-unit body points from raw landmarks (mirrored, cover-fit), for drawing the player. */
  bodyPoints(landmarks, aspect) {
    const P = (i) => {
      const p = landmarks?.[i];
      return p && (p.visibility ?? 1) >= 0.5 ? mapToField(p.x, p.y, aspect, this.fieldW, 1000) : null;
    };
    const a = P(11), b = P(12);
    if (!a || !b) return null;
    const aLeft = a.x < b.x;
    const side = (s) => ({ shoulder: P(s), elbow: P(s + 2), wrist: P(s + 4) });
    return {
      left: aLeft ? side(11) : side(12), right: aLeft ? side(12) : side(11),
      head: P(0), hipL: P(aLeft ? 23 : 24), hipR: P(aLeft ? 24 : 23),
      sw: Math.abs(a.x - b.x), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  /**
   * lanes: [{ x0, x1, anchor: {x, y, sw}, wall: { pose, progress } | null, body, armOk: {left, right},
   *           target: pose | null, ready: 0..1 | undefined }]
   * body: { kind: 'camera', pts } | { kind: 'avatar', pose }
   */
  draw({ video, lanes, divider, dim = 0.35 }) {
    const { g } = this;
    const k = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const sh = this.shake * 28;
    g.setTransform(k, 0, 0, k, (Math.random() - 0.5) * sh * k, (Math.random() - 0.5) * sh * k);

    this.drawBackground(video, dim);

    for (const lane of lanes) {
      g.save();
      g.beginPath(); g.rect(lane.x0, -100, lane.x1 - lane.x0, 1200); g.clip();
      // the wall comes from behind the player, so the player is drawn over it until it is judged;
      // a wall that flew past or crashed is in front of them
      if (lane.wall) this.drawWall(lane, lane.wall.pose, lane.wall.progress, 1);
      if (lane.body?.kind === 'avatar') this.drawFigure(poseSkeleton(lane.body.pose, lane.anchor.x, lane.anchor.y, lane.anchor.sw), lane.armOk, lane.anchor.sw);
      if (lane.body?.kind === 'camera' && lane.body.pts) this.drawCameraBody(lane.body.pts, lane.armOk);
      for (const f of this.fx.filter((f) => f.lane === lane.index)) {
        if (f.kind === 'pass') this.drawWall({ ...lane, anchor: f.anchor }, f.pose, 1 + f.age * 1.6, 1 - f.age / 0.6);
        else this.drawWall({ ...lane, anchor: f.anchor }, f.pose, 1, 1 - f.age / 0.6, true);
      }
      if (lane.ready !== undefined) this.drawReadyRing(lane.anchor, lane.ready);
      if (lane.target) this.drawTargetCard(lane);
      g.restore();
    }

    if (divider) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4; g.setLineDash([18, 14]);
      g.beginPath(); g.moveTo(this.fieldW / 2, 0); g.lineTo(this.fieldW / 2, 1000); g.stroke(); g.restore();
    }

    for (const d of this.debris) {
      g.save(); g.translate(d.x, d.y); g.rotate(d.rot); g.fillStyle = WALL.brick; g.fillRect(-d.s, -d.s / 2, d.s * 2, d.s); g.restore();
    }

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      g.globalAlpha = Math.min(1, 2.5 * (1.1 - p.age));
      g.font = `800 ${p.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      const y = p.y - p.age * 70;
      g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(p.text, p.x, y);
      g.fillStyle = p.color; g.fillText(p.text, p.x, y);
    }
    g.globalAlpha = 1;
  }

  drawBackground(video, dim) {
    const { g } = this;
    const W = this.fieldW;
    if (video && video.readyState >= 2 && video.videoWidth) {
      const a = video.videoWidth / video.videoHeight;
      const tl = mapToField(1, 0, a, W, 1000), br = mapToField(0, 1, a, W, 1000);
      g.save(); g.translate(br.x, tl.y); g.scale(-1, 1);
      g.drawImage(video, 0, 0, br.x - tl.x, br.y - tl.y);
      g.restore();
      g.fillStyle = `rgba(10, 16, 28, ${dim})`; g.fillRect(0, 0, W, 1000);
      return;
    }
    const grd = g.createLinearGradient(0, 0, 0, 1000);
    grd.addColorStop(0, '#13213a'); grd.addColorStop(0.62, '#1b2f52'); grd.addColorStop(0.62, '#22385f'); grd.addColorStop(1, '#0e1a2e');
    g.fillStyle = grd; g.fillRect(0, 0, W, 1000);
    g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 3;
    for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(W / 2 + i * 40, 620); g.lineTo(W / 2 + i * 260, 1000); g.stroke(); }
  }

  /** Stick figure of a known pose (keyboard avatar). */
  drawFigure(sk, armOk = {}, sw) {
    const { g } = this;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#e8eefb'; g.lineWidth = sw * 0.34;
    g.beginPath();
    g.moveTo(sk.left.shoulder.x, sk.left.shoulder.y); g.lineTo(sk.right.shoulder.x, sk.right.shoulder.y);
    g.lineTo(sk.hips.r.x, sk.hips.r.y); g.lineTo(sk.hips.l.x, sk.hips.l.y); g.closePath();
    g.fillStyle = '#e8eefb'; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(sk.hips.l.x, sk.hips.l.y); g.lineTo(sk.feet.l.x, sk.feet.l.y);
    g.moveTo(sk.hips.r.x, sk.hips.r.y); g.lineTo(sk.feet.r.x, sk.feet.r.y); g.stroke();
    for (const side of ['left', 'right']) {
      const a = sk[side];
      g.strokeStyle = armOk[side] ? OK : '#e8eefb';
      g.beginPath(); g.moveTo(a.shoulder.x, a.shoulder.y); g.lineTo(a.elbow.x, a.elbow.y); g.lineTo(a.wrist.x, a.wrist.y); g.stroke();
    }
    g.fillStyle = '#e8eefb'; g.beginPath(); g.arc(sk.head.x, sk.head.y, sk.head.r, 0, TAU); g.fill();
  }

  /** The player as the camera sees them: thick limbs over the video, arms green when right. */
  drawCameraBody(b, armOk = {}) {
    const { g } = this;
    const w = Math.max(10, b.sw * 0.16);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (pts, color) => {
      const p = pts.filter(Boolean);
      if (p.length < 2) return;
      g.strokeStyle = color; g.lineWidth = w;
      g.beginPath(); g.moveTo(p[0].x, p[0].y); for (const q of p.slice(1)) g.lineTo(q.x, q.y); g.stroke();
    };
    g.globalAlpha = 0.9;
    line([b.left.shoulder, b.right.shoulder], NEUTRAL);
    if (b.hipL && b.hipR) { line([b.left.shoulder, b.hipL, b.hipR, b.right.shoulder], NEUTRAL); }
    for (const side of ['left', 'right']) {
      const a = b[side];
      line([a.shoulder, a.elbow, a.wrist], armOk[side] ? OK : NEUTRAL);
      for (const p of [a.elbow, a.wrist]) if (p) { g.fillStyle = armOk[side] ? OK : NEUTRAL; g.beginPath(); g.arc(p.x, p.y, w * 0.75, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 1;
  }

  /**
   * The wall at progress p (1 = at the player; above 1 = flown past), cut with the pose's hole around the
   * lane's anchor. alpha fades it out; crashed shows cracks.
   */
  drawWall(lane, pose, p, alpha, crashed = false) {
    if (alpha <= 0) return;
    const { og, off, g } = this;
    const { x: ax, y: ay, sw } = lane.anchor;
    const s = p <= 1 ? wallScale(p) : 1 + (p - 1) * 1.2;
    const k = this.scale;
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.clearRect(0, 0, off.width, off.height);
    og.setTransform(k * s, 0, 0, k * s, k * (ax - ax * s), k * (ay - ay * s)); // scale about the anchor

    // the wall covers the lane when it arrives
    const x0 = lane.x0 - 20, x1 = lane.x1 + 20, y0 = -60, y1 = 1060;
    og.fillStyle = WALL.mortar; og.fillRect(x0, y0, x1 - x0, y1 - y0);
    og.fillStyle = WALL.brick;
    const bw = 120, bh = 56;
    for (let row = 0, y = y0; y < y1; row++, y += bh) {
      for (let x = x0 - (row % 2 ? bw / 2 : 0); x < x1; x += bw) og.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    }
    og.strokeStyle = WALL.edge; og.lineWidth = 16; og.strokeRect(x0, y0, x1 - x0, y1 - y0);

    // cut the hole: the pose's stick figure, drawn thick
    const sk = poseSkeleton(pose, ax, ay, sw);
    const holePath = (ctx, grow = 0) => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = sw * 0.62 + grow;
      ctx.beginPath();
      for (const side of ['left', 'right']) { const a = sk[side]; ctx.moveTo(a.shoulder.x, a.shoulder.y); ctx.lineTo(a.wrist.x, a.wrist.y); }
      ctx.moveTo(sk.hips.l.x, sk.hips.l.y); ctx.lineTo(sk.feet.l.x, sk.feet.l.y + 200);
      ctx.moveTo(sk.hips.r.x, sk.hips.r.y); ctx.lineTo(sk.feet.r.x, sk.feet.r.y + 200);
      ctx.stroke();
      ctx.beginPath();
      const pad = sw * 0.22 + grow / 2;
      ctx.moveTo(sk.left.shoulder.x - pad, sk.left.shoulder.y - pad); ctx.lineTo(sk.right.shoulder.x + pad, sk.right.shoulder.y - pad);
      ctx.lineTo(sk.hips.r.x + pad, sk.hips.r.y + pad); ctx.lineTo(sk.hips.l.x - pad, sk.hips.l.y + pad); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(sk.head.x, sk.head.y, sk.head.r * 1.35 + grow / 2, 0, TAU); ctx.fill();
    };
    // a glowing rim first, then the hole cut slightly smaller, so a teal edge outlines the shape
    og.strokeStyle = HOLE; og.fillStyle = HOLE;
    holePath(og, 18);
    og.globalCompositeOperation = 'destination-out';
    og.strokeStyle = '#000'; og.fillStyle = '#000';
    holePath(og);
    og.globalCompositeOperation = 'source-over';

    if (crashed) {
      og.strokeStyle = 'rgba(40,10,5,0.8)'; og.lineWidth = 6;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.3;
        og.beginPath(); og.moveTo(ax, ay + sw);
        og.lineTo(ax + Math.cos(a) * sw * 2.2, ay + sw + Math.sin(a) * sw * 2.2);
        og.lineTo(ax + Math.cos(a + 0.2) * sw * 4.5, ay + sw + Math.sin(a + 0.2) * sw * 4.5);
        og.stroke();
      }
    }

    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = Math.max(0, Math.min(1, alpha)) * (p < 0.15 ? 0.5 + p * 3.3 : 1) * 0.94;
    g.drawImage(off, 0, 0);
    g.restore();
  }

  drawReadyRing(anchor, f) {
    const { g } = this;
    const x = anchor.x, y = anchor.y - anchor.sw * 1.6, r = Math.max(40, anchor.sw * 0.45);
    g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.strokeStyle = OK; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * f); g.stroke();
  }

  /** Card at the top of a lane naming the pose to make, with a small figure and the time left as a bar. */
  drawTargetCard(lane) {
    const { g } = this;
    const cx = (lane.x0 + lane.x1) / 2, w = Math.min(560, lane.x1 - lane.x0 - 40), h = 130, x = cx - w / 2, y = 24;
    g.fillStyle = 'rgba(10, 16, 28, 0.85)';
    g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill();
    const sk = poseSkeleton(lane.target, x + 70, y + 48, 34);
    this.drawFigure(sk, {}, 34);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff'; g.font = '800 44px "Be Vietnam Pro", system-ui, sans-serif';
    g.fillText(lane.target.name, x + 140, y + 62);
    g.fillStyle = '#b9c6dc'; g.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
    g.fillText(lane.target.hint, x + 140, y + 98);
    if (lane.wall) {
      const left = 1 - Math.min(1, lane.wall.progress);
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x + 20, y + h - 14, w - 40, 6);
      g.fillStyle = left < 0.25 ? '#ff5a5f' : HOLE; g.fillRect(x + 20, y + h - 14, (w - 40) * left, 6);
    }
  }
}
