// Canvas drawing for Bắt Quà Rơi, in field units (height 1000) like the other games.
// Each player has a lane (the whole screen, or one half in versus); across a lane, game positions are fractions.
import { mapToField } from '../../shared/body.js';
import { CFG } from './catch.js';

const TAU = Math.PI * 2;
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
const GIFT_COLORS = [['#d6453d', '#ffd84a'], ['#2f9e5b', '#ffffff'], ['#3d7bd6', '#ff8fb1'], ['#9b59d0', '#ffd84a']];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fieldW = 1778;
    this.pops = [];
    this.bits = [];
    this.time = 0;
    this.flakes = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 3, s: 25 + Math.random() * 50 }));
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scale = h / 1000;
    this.fieldW = (w / h) * 1000;
    return this.fieldW;
  }

  clearEffects() { this.pops = []; this.bits = []; }

  pop(x, y, text, { color = '#fff', size = 52 } = {}) { this.pops.push({ x, y, text, color, size, age: 0 }); }

  sparkle(x, y, color, n = 16) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 120 + Math.random() * 360;
      this.bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 220, r: 4 + Math.random() * 6, color, age: 0 });
    }
  }

  update(dt) {
    this.time += dt;
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < 1.1);
    for (const b of this.bits) { b.age += dt; b.vy += 1300 * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    this.bits = this.bits.filter((b) => b.age < 0.9);
    for (const f of this.flakes) { f.y += (f.s / 1000) * dt; if (f.y > 1) { f.y = 0; f.x = Math.random(); } }
  }

  /** Field x of a lane fraction. */
  laneX(lane, u) { return lane.x0 + u * (lane.x1 - lane.x0); }

  /**
   * lanes: [{ index, x0, x1, sack, items: [{ id, kind, u, y }], star: 0..1, color, ready: 0..1 | undefined, readyAt: {x, y} }]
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
      const sackW = CFG.sackW * (lane.x1 - lane.x0);
      const sx = this.laneX(lane, lane.sack);
      if (lane.sack != null) this.drawSackBack(sx, sackW, lane.star);
      for (const it of lane.items) this.drawItem(it, this.laneX(lane, it.u), it.y, (lane.x1 - lane.x0) * CFG.itemHalf * 1.7);
      if (lane.sack != null) this.drawSackFront(sx, sackW, lane.color);
      if (lane.ready !== undefined) this.drawReady(lane.readyAt, lane.ready);
      g.restore();
    }

    if (divider) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4; g.setLineDash([18, 14]);
      g.beginPath(); g.moveTo(this.fieldW / 2, 0); g.lineTo(this.fieldW / 2, 1000); g.stroke(); g.restore();
    }

    for (const b of this.bits) {
      g.globalAlpha = Math.max(0, 1 - b.age / 0.9);
      g.fillStyle = b.color; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      g.globalAlpha = Math.min(1, 2.5 * (1.1 - p.age));
      g.font = `800 ${p.size}px ${FONT}`;
      const y = p.y - p.age * 80;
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
      g.fillStyle = `rgba(20, 10, 30, ${dim})`; g.fillRect(0, 0, W, 1000);
    } else {
      const sky = g.createLinearGradient(0, 0, 0, 1000);
      sky.addColorStop(0, '#1a0f33'); sky.addColorStop(0.7, '#3b2160'); sky.addColorStop(1, '#53306e');
      g.fillStyle = sky; g.fillRect(0, 0, W, 1000);
      // rooftops
      g.fillStyle = '#24163d';
      for (let x = -40, i = 0; x < W; x += 170, i++) {
        const h = 120 + ((i * 53) % 90);
        g.fillRect(x, 1000 - h, 150, h);
        g.beginPath(); g.moveTo(x - 12, 1000 - h); g.lineTo(x + 75, 1000 - h - 60); g.lineTo(x + 162, 1000 - h); g.fill();
        g.fillStyle = '#ffd27a';
        if (i % 2 === 0) g.fillRect(x + 30, 1000 - h + 30, 26, 30);
        if (i % 3 !== 1) g.fillRect(x + 95, 1000 - h + 45, 26, 30);
        g.fillStyle = '#24163d';
      }
      g.fillStyle = '#f4f2ff'; g.fillRect(0, 960, W, 40);
    }
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (const f of this.flakes) { g.beginPath(); g.arc(f.x * W, f.y * 1000, f.r, 0, TAU); g.fill(); }
  }

  drawItem(it, x, y, r) {
    const { g } = this;
    g.save(); g.translate(x, y);
    switch (it.kind) {
      case 'gift':
      case 'big': {
        const [box, ribbon] = GIFT_COLORS[it.id % GIFT_COLORS.length];
        const s = it.kind === 'big' ? r * 2.6 : r * 1.9;
        g.rotate(Math.sin(this.time * 3 + it.id) * 0.15);
        g.fillStyle = box; g.fillRect(-s / 2, -s / 2 + s * 0.14, s, s * 0.86);
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-s * 0.56, -s / 2, s * 1.12, s * 0.26);
        g.fillStyle = box; g.fillRect(-s * 0.56, -s / 2 + 2, s * 1.12, s * 0.22);
        g.fillStyle = ribbon; g.fillRect(-s * 0.08, -s / 2, s * 0.16, s);
        g.beginPath(); g.ellipse(-s * 0.17, -s * 0.56, s * 0.17, s * 0.1, -0.5, 0, TAU); g.ellipse(s * 0.17, -s * 0.56, s * 0.17, s * 0.1, 0.5, 0, TAU); g.fill();
        if (it.kind === 'big') { g.font = `800 ${Math.round(s * 0.3)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('+25', 0, s * 0.15); }
        break;
      }
      case 'coal': {
        g.rotate(this.time * 2 + it.id);
        g.fillStyle = '#1b1b1f';
        g.beginPath();
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, rr = r * (0.85 + ((i * 7) % 3) * 0.12); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill();
        g.strokeStyle = '#ff5a3d'; g.lineWidth = 4; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(-r * 0.3, -r * 0.3, r * 0.2, 0, TAU); g.fill();
        break;
      }
      case 'star': {
        g.rotate(this.time * 2);
        g.shadowColor = '#ffd84a'; g.shadowBlur = 30;
        g.fillStyle = '#ffd84a';
        g.beginPath();
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, rr = i % 2 ? r * 0.55 : r * 1.3; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill();
        break;
      }
      case 'heart': {
        const s = r * 1.2 * (1 + Math.sin(this.time * 8) * 0.06);
        g.shadowColor = '#ff4d6d'; g.shadowBlur = 24;
        g.fillStyle = '#ff4d6d';
        g.beginPath(); g.moveTo(0, s * 0.9);
        g.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.6, -s * 1.1, 0, -s * 0.4);
        g.bezierCurveTo(s * 0.6, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
        g.fill();
        break;
      }
    }
    g.restore();
  }

  /** The inside of the sack's mouth, drawn behind the falling things so gifts drop in. */
  drawSackBack(x, w, star) {
    const { g } = this;
    if (star > 0) {
      g.fillStyle = `rgba(255, 216, 74, ${0.25 + 0.15 * Math.sin(this.time * 10)})`;
      g.beginPath(); g.ellipse(x, CFG.sackY + 40, w * 0.85, 110, 0, 0, TAU); g.fill();
    }
    g.fillStyle = '#3a2412';
    g.beginPath(); g.ellipse(x, CFG.sackY, w / 2, w * 0.12, 0, 0, TAU); g.fill();
  }

  drawSackFront(x, w, color) {
    const { g } = this;
    const y = CFG.sackY;
    g.fillStyle = '#b5763d';
    g.beginPath();
    g.moveTo(x - w / 2, y);
    g.quadraticCurveTo(x - w * 0.72, y + w * 0.55, x - w * 0.42, y + w * 0.78);
    g.lineTo(x + w * 0.42, y + w * 0.78);
    g.quadraticCurveTo(x + w * 0.72, y + w * 0.55, x + w / 2, y);
    g.quadraticCurveTo(x, y + w * 0.16, x - w / 2, y);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x - w * 0.18, y + w * 0.2); g.quadraticCurveTo(x - w * 0.24, y + w * 0.5, x - w * 0.12, y + w * 0.74); g.stroke();
    g.strokeStyle = color; g.lineWidth = 10;
    g.beginPath(); g.ellipse(x, y, w / 2, w * 0.12, 0, 0, Math.PI); g.stroke();
  }

  drawReady(at, f) {
    const { g } = this;
    const r = 52;
    g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.beginPath(); g.arc(at.x, at.y, r, 0, TAU); g.stroke();
    g.strokeStyle = '#5cf08a'; g.beginPath(); g.arc(at.x, at.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * f); g.stroke();
    g.fillStyle = '#fff'; g.font = `800 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🙌', at.x, at.y + 2);
  }
}
