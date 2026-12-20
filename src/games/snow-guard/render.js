// Canvas drawing for Đỡ Bóng Tuyết, in field units (height 1000) like the other games.
// Each player has a lane (the whole screen, or one half in versus) with an anchor: their shoulder centre and
// shoulder width on screen. Balls fly from a snowman far away to spots around that anchor.
import { mapToField } from '../../shared/body.js';
import { CFG, toField } from './snow.js';

const TAU = Math.PI * 2;
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
export const KIND_COLOR = { snow: '#bfefff', big: '#7dffa8', ice: '#ff5a6e', gift: '#ffd84a' };
const RADIUS = { snow: 0.42, big: 0.75, ice: 0.42, gift: 0.46 }; // at impact, in shoulder widths

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fieldW = 1778;
    this.pops = [];
    this.bits = [];     // splash particles
    this.flash = [];    // per lane: { lane, age, color }
    this.flakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 3, s: 30 + Math.random() * 60 }));
    this.time = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scale = h / 1000;
    this.fieldW = (w / h) * 1000;
    return this.fieldW;
  }

  clearEffects() { this.pops = []; this.bits = []; this.flash = []; }

  pop(x, y, text, { color = '#fff', size = 56 } = {}) { this.pops.push({ x, y, text, color, size, age: 0 }); }

  /** A ball reached its spot: splash it. kind decides the look. */
  burst(x, y, kind, sw) {
    const n = kind === 'big' ? 30 : 18;
    const color = kind === 'ice' ? '#9fe6ff' : kind === 'gift' ? '#ffd84a' : '#ffffff';
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 150 + Math.random() * 450;
      this.bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, r: (kind === 'big' ? 10 : 6) + Math.random() * sw * 0.06, color, shard: kind === 'ice', rot: Math.random() * TAU, age: 0 });
    }
  }

  /** The player was hit: a splash over their half of the screen. */
  hitFlash(lane, color = 'rgba(255,255,255,0.85)') { this.flash.push({ lane, age: 0, color }); }

  update(dt) {
    this.time += dt;
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < 1.1);
    for (const b of this.bits) { b.age += dt; b.vy += 1400 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += dt * 6; }
    this.bits = this.bits.filter((b) => b.age < 0.9 && b.y < 1100);
    for (const f of this.flash) f.age += dt;
    this.flash = this.flash.filter((f) => f.age < 0.7);
    for (const f of this.flakes) { f.y += (f.s / 1000) * dt; if (f.y > 1) { f.y = 0; f.x = Math.random(); } }
  }

  /**
   * lanes: [{ index, x0, x1, anchor, balls: [{ kind, u, v, p }], hands: [{ x, y, color }], avatar: bool,
   *           start: { progress: 0..1, near: [bool, bool] } | null }]
   */
  draw({ video, lanes, divider, dim = 0.35 }) {
    const { g } = this;
    const k = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    this.drawBackground(video, dim);

    for (const lane of lanes) {
      g.save();
      g.beginPath(); g.rect(lane.x0, -100, lane.x1 - lane.x0, 1200); g.clip();
      const origin = { x: (lane.x0 + lane.x1) / 2, y: 470 };
      if (!video) this.drawSnowman(origin.x, origin.y, 0.8);
      if (lane.avatar) this.drawAvatar(lane.anchor);
      // markers first, then balls far to near
      for (const b of lane.balls) this.drawMarker(b, lane.anchor);
      for (const b of [...lane.balls].sort((a, c) => a.p - c.p)) this.drawFlying(b, lane.anchor, origin);
      if (lane.start) this.drawStart(lane.anchor, lane.start);
      for (const h of lane.hands) this.drawMitten(h.x, h.y, Math.max(26, lane.anchor.sw * 0.22), h.color);
      for (const f of this.flash.filter((f) => f.lane === lane.index)) this.drawSplat(lane, f);
      g.restore();
    }

    if (divider) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4; g.setLineDash([18, 14]);
      g.beginPath(); g.moveTo(this.fieldW / 2, 0); g.lineTo(this.fieldW / 2, 1000); g.stroke(); g.restore();
    }

    for (const b of this.bits) {
      g.globalAlpha = Math.max(0, 1 - b.age / 0.9);
      g.fillStyle = b.color;
      if (b.shard) { g.save(); g.translate(b.x, b.y); g.rotate(b.rot); g.beginPath(); g.moveTo(0, -b.r * 1.6); g.lineTo(b.r * 0.6, 0); g.lineTo(0, b.r * 1.6); g.lineTo(-b.r * 0.6, 0); g.fill(); g.restore(); }
      else { g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 1;

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      g.globalAlpha = Math.min(1, 2.5 * (1.1 - p.age));
      g.font = `800 ${p.size}px ${FONT}`;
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
      g.fillStyle = `rgba(8, 20, 40, ${dim})`; g.fillRect(0, 0, W, 1000);
    } else {
      const sky = g.createLinearGradient(0, 0, 0, 560);
      sky.addColorStop(0, '#081428'); sky.addColorStop(1, '#1f3d6e');
      g.fillStyle = sky; g.fillRect(0, 0, W, 560);
      g.fillStyle = '#f2f7ff';
      g.beginPath(); g.moveTo(0, 520);
      for (let x = 0; x <= W; x += 60) g.lineTo(x, 520 + Math.sin(x / 140) * 14);
      g.lineTo(W, 1000); g.lineTo(0, 1000); g.fill();
      const shade = g.createLinearGradient(0, 520, 0, 1000);
      shade.addColorStop(0, 'rgba(120,160,220,0.35)'); shade.addColorStop(1, 'rgba(120,160,220,0)');
      g.fillStyle = shade; g.fillRect(0, 520, W, 480);
      // pines on the horizon
      g.fillStyle = '#16314f';
      for (let x = 30; x < W; x += 150) {
        const h = 70 + ((x * 37) % 50);
        g.beginPath(); g.moveTo(x, 525 - h); g.lineTo(x + 38, 528); g.lineTo(x - 38, 528); g.fill();
      }
    }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (const f of this.flakes) { g.beginPath(); g.arc(f.x * W, f.y * 1000, f.r, 0, TAU); g.fill(); }
  }

  drawSnowman(x, y, s) {
    const { g } = this;
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(0, 30, 34, 0, TAU); g.arc(0, -16, 24, 0, TAU); g.arc(0, -52, 17, 0, TAU); g.fill();
    g.fillStyle = '#ff8a2a'; g.beginPath(); g.moveTo(2, -52); g.lineTo(22, -48); g.lineTo(2, -46); g.fill();
    g.fillStyle = '#222'; g.beginPath(); g.arc(-6, -56, 2.6, 0, TAU); g.arc(8, -56, 2.6, 0, TAU); g.fill();
    g.fillStyle = '#d33b3b'; g.fillRect(-20, -38, 40, 8);
    g.strokeStyle = '#6b4423'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-20, -18); g.lineTo(-48, -40); g.moveTo(20, -18); g.lineTo(46, -46); g.stroke();
    g.restore();
  }

  /** The player in mouse / touch play: a child in a winter coat, facing the throws. */
  drawAvatar(a) {
    const { g } = this;
    const sw = a.sw;
    g.save(); g.translate(a.x, a.y);
    g.fillStyle = '#d6453d';
    g.beginPath(); g.roundRect(-sw * 0.55, -sw * 0.05, sw * 1.1, sw * 1.6, sw * 0.3); g.fill();
    g.fillStyle = '#2b4a7a';
    g.fillRect(-sw * 0.45, sw * 1.5, sw * 0.36, sw * 1.2); g.fillRect(sw * 0.09, sw * 1.5, sw * 0.36, sw * 1.2);
    g.fillStyle = '#ffd9b8'; g.beginPath(); g.arc(0, -sw * 0.5, sw * 0.36, 0, TAU); g.fill();
    g.fillStyle = '#3dd6c6'; g.beginPath(); g.arc(0, -sw * 0.62, sw * 0.38, Math.PI, 0); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -sw * 1.02, sw * 0.12, 0, TAU); g.fill();
    g.restore();
  }

  /** Where a ball will land: a ring that closes in as it comes, so the player knows where to put a hand. */
  drawMarker(b, anchor) {
    if (b.p < 0.25) return;
    const { g } = this;
    const { x, y } = toField(b, anchor);
    const reach = (b.kind === 'big' ? CFG.bigReach : CFG.reach) * anchor.sw * 0.7;
    const r = reach * (1 + 1.4 * (1 - b.p));
    const color = KIND_COLOR[b.kind];
    g.globalAlpha = Math.min(1, (b.p - 0.25) * 3);
    g.lineWidth = 6; g.strokeStyle = color;
    if (b.kind === 'ice') g.setLineDash([14, 10]);
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.setLineDash([]);
    if (b.kind === 'ice') {
      const c = reach * 0.35;
      g.lineWidth = 8; g.beginPath(); g.moveTo(x - c, y - c); g.lineTo(x + c, y + c); g.moveTo(x + c, y - c); g.lineTo(x - c, y + c); g.stroke();
    }
    if (b.kind === 'big') {
      g.font = `800 ${Math.round(anchor.sw * 0.24)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = color; g.fillText('2 TAY', x, y - r - anchor.sw * 0.18);
    }
    g.globalAlpha = 1;
  }

  /** A ball on its way: from the snowman to the spot, growing as it comes near, on a slight arc. */
  drawFlying(b, anchor, origin) {
    const { g } = this;
    const dest = toField(b, anchor);
    const p = b.p;
    const x = origin.x + (dest.x - origin.x) * p;
    const y = origin.y + (dest.y - origin.y) * p - Math.sin(Math.PI * p) * 140;
    const r = RADIUS[b.kind] * anchor.sw * (0.14 + 0.86 * p * p);
    g.save(); g.translate(x, y);
    drawBall(g, b.kind, r, this.time);
    g.restore();
  }

  drawMitten(x, y, r, color) {
    const { g } = this;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(3, 5, r, 0, TAU); g.fill();
    g.fillStyle = color; g.beginPath(); g.ellipse(0, 0, r * 0.85, r, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(-r * 0.8, r * 0.05, r * 0.32, r * 0.48, -0.5, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.fillRect(-r * 0.85, r * 0.62, r * 1.7, r * 0.4);
    g.restore();
  }

  /** Start: two snowballs above the shoulders; touch both and hold. */
  drawStart(anchor, st) {
    const { g } = this;
    for (const [i, s] of START_SPOTS.entries()) {
      const { x, y } = toField(s, anchor);
      const r = anchor.sw * 0.42;
      g.save(); g.translate(x, y); drawBall(g, 'snow', r, this.time); g.restore();
      g.lineWidth = 8; g.strokeStyle = st.near[i] ? '#5cf08a' : 'rgba(255,255,255,0.5)';
      g.beginPath(); g.arc(x, y, r * 1.5, 0, TAU); g.stroke();
      if (st.progress > 0) {
        g.strokeStyle = '#5cf08a'; g.lineWidth = 10;
        g.beginPath(); g.arc(x, y, r * 1.5, -Math.PI / 2, -Math.PI / 2 + TAU * st.progress); g.stroke();
      }
    }
  }

  drawSplat(lane, f) {
    const { g } = this;
    const a = Math.max(0, 1 - f.age / 0.7);
    const w = lane.x1 - lane.x0;
    g.globalAlpha = a;
    g.fillStyle = f.color;
    const cx = lane.x0 + w / 2, cy = 500;
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const ang = (i / 24) * TAU;
      const rr = (i % 2 ? 0.75 : 1) * Math.min(w, 1000) * 0.42 * (0.9 + 0.1 * Math.sin(i * 7));
      g.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
    }
    g.fill();
    g.globalAlpha = 1;
  }
}

/** Where the two start snowballs float, in shoulder widths from the shoulder centre. */
export const START_SPOTS = [{ u: -1.1, v: -1.3 }, { u: 1.1, v: -1.3 }];

/** One ball centred on the origin. */
export function drawBall(g, kind, r, t = 0) {
  switch (kind) {
    case 'snow':
    case 'big': {
      const grd = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
      grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.7, '#e6f1ff'); grd.addColorStop(1, '#a9c4e8');
      g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      if (kind === 'big') { g.lineWidth = Math.max(3, r * 0.08); g.strokeStyle = '#7dffa8'; g.stroke(); }
      break;
    }
    case 'ice': {
      g.save(); g.rotate(t * 3);
      g.fillStyle = '#8fdcff';
      g.beginPath();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, rr = i % 2 ? r * 0.62 : r * 1.05; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.lineWidth = Math.max(2, r * 0.08); g.strokeStyle = '#ff5a6e'; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(-r * 0.2, -r * 0.2, r * 0.22, 0, TAU); g.fill();
      g.restore();
      break;
    }
    case 'gift': {
      const s = r * 1.5;
      g.fillStyle = '#d6453d'; g.fillRect(-s / 2, -s / 2 + s * 0.12, s, s * 0.88);
      g.fillStyle = '#ee5a50'; g.fillRect(-s * 0.56, -s / 2, s * 1.12, s * 0.24);
      g.fillStyle = '#ffd84a'; g.fillRect(-s * 0.09, -s / 2, s * 0.18, s);
      g.beginPath(); g.ellipse(-s * 0.18, -s * 0.56, s * 0.18, s * 0.1, -0.5, 0, TAU); g.ellipse(s * 0.18, -s * 0.56, s * 0.18, s * 0.1, 0.5, 0, TAU); g.fill();
      break;
    }
  }
}
