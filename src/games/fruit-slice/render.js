// Canvas drawing for Chém Trái Cây. Everything is drawn in field units (height 1000), scaled to the canvas.
import { mapToField } from '../../shared/body.js';

const TAU = Math.PI * 2;

// Skin, flesh and juice colours per fruit
export const LOOK = {
  watermelon: { skin: '#2e8b3a', dark: '#1d6428', rind: '#e8f5c8', flesh: '#ff4f5a', juice: '#ff4f5a' },
  dragon: { skin: '#e5337b', dark: '#b01e5a', rind: '#f6a8c8', flesh: '#fbf7f2', juice: '#f25c9a' },
  mango: { skin: '#ffc23d', dark: '#ff7a3d', rind: '#ffd36b', flesh: '#ffb21e', juice: '#ffb000' },
  orange: { skin: '#ff9f1c', dark: '#e07b00', rind: '#ffe2a8', flesh: '#ffb547', juice: '#ffa31a' },
  apple: { skin: '#d7263d', dark: '#9c1426', rind: '#fff1d0', flesh: '#fff1d0', juice: '#ffe9b0' },
  kiwi: { skin: '#8b6b3d', dark: '#5e4524', rind: '#a5d65f', flesh: '#7cc242', juice: '#8bd14a' },
};

const HAND_COLORS = { screenLeft: '#5ee7ff', screenRight: '#ffd84a', mouse: '#ffffff' };
export const handColor = (hand) => HAND_COLORS[hand] ?? '#ffffff';

function shine(g, r) {
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath(); g.ellipse(-r * 0.35, -r * 0.4, r * 0.32, r * 0.18, -0.6, 0, TAU); g.fill();
}

function leaf(g, x, y, size, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.fillStyle = '#4caf50';
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(size * 0.6, -size * 0.5, size, 0); g.quadraticCurveTo(size * 0.6, size * 0.4, 0, 0); g.fill();
  g.restore();
}

/** A whole fruit or bomb centred on the origin. t (seconds) animates the bomb fuse. */
export function drawWhole(g, type, r, t = 0) {
  if (type === 'bomb') return drawBomb(g, r, t);
  const L = LOOK[type];
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.25)';
  switch (type) {
    case 'watermelon': {
      g.fillStyle = L.skin; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      g.save(); g.clip();
      g.strokeStyle = L.dark; g.lineWidth = r * 0.16;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(i * r * 0.42, 0, r * 0.12, r * 1.05, 0, 0, TAU); g.stroke(); }
      g.restore();
      break;
    }
    case 'dragon': {
      g.fillStyle = L.skin; g.beginPath(); g.ellipse(0, 0, r * 0.9, r, 0, 0, TAU); g.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.3;
        g.save(); g.translate(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.8); g.rotate(a + Math.PI / 2);
        g.fillStyle = '#86c440'; g.beginPath(); g.moveTo(-r * 0.12, 0); g.lineTo(0, -r * 0.36); g.lineTo(r * 0.12, 0); g.fill();
        g.restore();
      }
      break;
    }
    case 'mango': {
      const grd = g.createLinearGradient(-r, r, r, -r);
      grd.addColorStop(0, L.dark); grd.addColorStop(0.55, L.skin); grd.addColorStop(1, '#9ccc4a');
      g.fillStyle = grd; g.beginPath(); g.ellipse(0, 0, r, r * 0.8, 0.35, 0, TAU); g.fill();
      break;
    }
    case 'orange': {
      g.fillStyle = L.skin; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      g.fillStyle = L.dark;
      for (let i = 0; i < 14; i++) { const a = i * 2.4, d = r * (0.25 + 0.6 * ((i * 37) % 10) / 10); g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 3, 3); }
      leaf(g, 0, -r * 0.95, r * 0.5, -0.5);
      break;
    }
    case 'apple': {
      g.fillStyle = L.skin;
      g.beginPath(); g.arc(-r * 0.32, 0, r * 0.78, 0, TAU); g.arc(r * 0.32, 0, r * 0.78, 0, TAU); g.fill();
      g.beginPath(); g.arc(0, r * 0.1, r * 0.88, 0, TAU); g.fill();
      g.strokeStyle = '#5b3a1a'; g.lineWidth = r * 0.12; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, -r * 0.62); g.quadraticCurveTo(r * 0.05, -r * 0.95, r * 0.2, -r * 1.05); g.stroke();
      leaf(g, r * 0.08, -r * 0.85, r * 0.55, -0.3);
      break;
    }
    case 'kiwi': {
      g.fillStyle = L.skin; g.beginPath(); g.ellipse(0, 0, r, r * 0.85, 0, 0, TAU); g.fill();
      g.fillStyle = L.dark;
      for (let i = 0; i < 20; i++) { const a = i * 2.39, d = r * 0.8 * Math.sqrt(((i * 53) % 20) / 20); g.fillRect(Math.cos(a) * d, Math.sin(a) * d * 0.85, 2, 2); }
      break;
    }
  }
  shine(g, r);
}

function drawBomb(g, r, t) {
  // red warning halo, so it reads as "do not cut" at a glance
  const pulse = 0.5 + 0.5 * Math.sin(t * 9);
  g.fillStyle = `rgba(255, 50, 50, ${0.18 + 0.2 * pulse})`;
  g.beginPath(); g.arc(0, 0, r * 1.45, 0, TAU); g.fill();
  g.fillStyle = '#1f2126'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  g.strokeStyle = '#ff4646'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#4a4d57'; g.fillRect(-r * 0.28, -r * 1.12, r * 0.56, r * 0.3);
  g.strokeStyle = '#c9a26b'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -r * 1.12); g.quadraticCurveTo(r * 0.3, -r * 1.5, r * 0.6, -r * 1.4); g.stroke();
  const s = r * (0.22 + 0.12 * pulse);
  g.fillStyle = '#ffd84a';
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + t * 6, d = i % 2 ? s * 0.45 : s; g.lineTo(r * 0.6 + Math.cos(a) * d, -r * 1.4 + Math.sin(a) * d); }
  g.fill();
  // danger mark: a white X
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = r * 0.14;
  g.beginPath(); g.moveTo(-r * 0.3, -r * 0.3); g.lineTo(r * 0.3, r * 0.3); g.moveTo(r * 0.3, -r * 0.3); g.lineTo(-r * 0.3, r * 0.3); g.stroke();
  shine(g, r);
}

/** The cut face of a fruit, a disc seen head-on. */
function drawFace(g, type, r) {
  const L = LOOK[type];
  g.fillStyle = L.skin; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  g.fillStyle = L.rind; g.beginPath(); g.arc(0, 0, r * 0.9, 0, TAU); g.fill();
  g.fillStyle = L.flesh; g.beginPath(); g.arc(0, 0, r * 0.82, 0, TAU); g.fill();
  switch (type) {
    case 'watermelon':
      g.fillStyle = '#2a1a14';
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 3, 6, a, 0, TAU); g.fill(); }
      break;
    case 'dragon':
      g.fillStyle = '#1a1a1a';
      for (let i = 0; i < 40; i++) { const a = i * 2.39, d = r * 0.75 * Math.sqrt(i / 40); g.fillRect(Math.cos(a) * d - 1.5, Math.sin(a) * d - 1.5, 3, 3); }
      break;
    case 'mango':
      g.fillStyle = '#f6e7a8'; g.beginPath(); g.ellipse(0, 0, r * 0.5, r * 0.28, 0, 0, TAU); g.fill();
      break;
    case 'orange':
      g.strokeStyle = 'rgba(255,240,200,0.8)'; g.lineWidth = 3;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82); g.stroke(); }
      break;
    case 'apple':
      g.fillStyle = '#5b3a1a';
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22, 3, 6, a, 0, TAU); g.fill(); }
      break;
    case 'kiwi':
      g.fillStyle = '#eef3c0'; g.beginPath(); g.arc(0, 0, r * 0.3, 0, TAU); g.fill();
      g.fillStyle = '#1a1a1a';
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, 2, 4, a, 0, TAU); g.fill(); }
      break;
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fieldW = 1778;
    this.halves = []; this.drops = []; this.splats = []; this.pops = []; this.flashes = [];
    this.trails = new Map(); // hand -> [{x, y, t}]
    this.shake = 0;
    this.colorFor = handColor; // blade colour per hand id; the game sets player colours in versus
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scale = h / 1000;
    this.fieldW = (w / h) * 1000;
    return this.fieldW;
  }

  /** Screen pixel (CSS) to field units. */
  toField(clientX, clientY) {
    const k = 1000 / innerHeight;
    return { x: clientX * k, y: clientY * k };
  }

  clearEffects() {
    this.halves = []; this.drops = []; this.splats = []; this.pops = []; this.flashes = []; this.trails.clear(); this.shake = 0;
  }

  // ---------- effects spawned from game events ----------

  sliceFx(item, angle, rand = Math.random) {
    const L = LOOK[item.type];
    const nx = -Math.sin(angle), ny = Math.cos(angle); // normal of the cut
    for (const side of [-1, 1]) {
      this.halves.push({
        type: item.type, r: item.r, x: item.x, y: item.y, angle, side, born: performance.now() / 1000,
        vx: item.vx * 0.6 + nx * side * 160, vy: Math.min(item.vy, 0) * 0.4 + ny * side * 160 - 120,
        spin: side * (1.5 + rand() * 2), rot: 0,
      });
    }
    for (let i = 0; i < 18; i++) {
      const a = rand() * TAU, sp = 150 + rand() * 450;
      this.drops.push({ x: item.x, y: item.y, vx: Math.cos(a) * sp + item.vx * 0.3, vy: Math.sin(a) * sp - 150, life: 0.5 + rand() * 0.4, age: 0, size: 4 + rand() * 7, color: L.juice });
    }
    this.splats.push({ x: item.x, y: item.y, r: item.r * (1.1 + rand() * 0.4), color: L.juice, age: 0, seed: rand() * 10 });
  }

  bombFx(item) {
    this.flashes.push({ x: item.x, y: item.y, age: 0 });
    this.shake = 0.45;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, sp = 200 + Math.random() * 700;
      this.drops.push({ x: item.x, y: item.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6, age: 0, size: 5 + Math.random() * 8, color: i % 2 ? '#ffd84a' : '#ff5a36' });
    }
  }

  pop(x, y, text, { color = '#fff', size = 44 } = {}) {
    this.pops.push({ x, y, text, color, size, age: 0 });
  }

  addTrailPoint(hand, x, y, t) {
    let tr = this.trails.get(hand);
    if (!tr) { tr = []; this.trails.set(hand, tr); }
    tr.push({ x, y, t });
  }

  endTrail(hand) { this.trails.delete(hand); }

  // ---------- per-frame ----------

  update(dt) {
    const G = 1600;
    for (const h of this.halves) { h.vy += G * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.spin * dt; }
    this.halves = this.halves.filter((h) => h.y < 1000 + h.r * 2);
    for (const d of this.drops) { d.age += dt; d.vy += G * 0.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; }
    this.drops = this.drops.filter((d) => d.age < d.life);
    for (const s of this.splats) s.age += dt;
    this.splats = this.splats.filter((s) => s.age < 3);
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < 1);
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < 0.5);
    this.shake = Math.max(0, this.shake - dt);
  }

  /**
   * scene: { video, items, t, cursors: [{hand, x, y}], targets: [{type, x, y, r, label}], dim }
   */
  draw(scene) {
    const { g } = this;
    const now = performance.now() / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.scale;
    const sh = this.shake > 0 ? this.shake * 30 : 0;
    g.setTransform(k, 0, 0, k, (Math.random() - 0.5) * sh * k, (Math.random() - 0.5) * sh * k);

    this.drawBackground(scene.video, scene.dim ?? 0.55);

    for (const s of this.splats) {
      // a round splash with droplets thrown around it, fading out
      g.globalAlpha = 0.5 * (1 - s.age / 3);
      g.fillStyle = s.color;
      g.beginPath(); g.arc(s.x, s.y, s.r * 0.62, 0, TAU); g.fill();
      for (let i = 0; i < 9; i++) {
        const a = s.seed + i * 2.4, d = s.r * (0.7 + 0.6 * ((i * 37 + s.seed * 10) % 10) / 10);
        const rr = s.r * (0.08 + 0.16 * ((i * 53) % 7) / 7);
        g.beginPath(); g.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, rr, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;

    for (const h of this.halves) {
      g.save();
      g.translate(h.x, h.y); g.rotate(h.angle + h.rot);
      g.beginPath();
      if (h.side > 0) g.rect(-h.r * 1.2, 0, h.r * 2.4, h.r * 1.2); else g.rect(-h.r * 1.2, -h.r * 1.2, h.r * 2.4, h.r * 1.2);
      g.clip();
      drawFace(g, h.type, h.r);
      g.restore();
    }

    // groups: one per player in versus, each clipped to its half; items are in that half's own coordinates
    const groups = scene.groups ?? [{ x0: 0, x1: this.fieldW, items: scene.items ?? [] }];
    for (const grp of groups) {
      g.save();
      g.beginPath(); g.rect(grp.x0, -200, grp.x1 - grp.x0, 1400); g.clip();
      g.translate(grp.x0, 0);
      for (const it of grp.items) {
        g.save(); g.translate(it.x, it.y); g.rotate(it.bomb ? 0 : it.rot);
        drawWhole(g, it.type, it.r, scene.t ?? now);
        g.restore();
      }
      g.restore();
    }
    if (scene.divider) {
      g.save();
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4; g.setLineDash([18, 14]);
      g.beginPath(); g.moveTo(this.fieldW / 2, 0); g.lineTo(this.fieldW / 2, 1000); g.stroke();
      g.restore();
    }

    for (const tg of scene.targets ?? []) {
      g.save(); g.translate(tg.x, tg.y + Math.sin(now * 2.2 + tg.x) * 10); g.rotate(Math.sin(now * 1.3) * 0.15);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 4; g.setLineDash([12, 10]);
      g.beginPath(); g.arc(0, 0, tg.r * 1.45, now, now + TAU); g.stroke(); g.setLineDash([]);
      drawWhole(g, tg.type, tg.r, now);
      g.restore();
      g.font = '800 34px "Be Vietnam Pro", system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'top';
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(tg.label, tg.x, tg.y + tg.r * 1.65);
      g.fillStyle = '#fff'; g.fillText(tg.label, tg.x, tg.y + tg.r * 1.65);
    }

    for (const d of this.drops) {
      g.globalAlpha = 1 - d.age / d.life;
      g.fillStyle = d.color; g.beginPath(); g.arc(d.x, d.y, d.size, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    for (const f of this.flashes) {
      const a = 1 - f.age / 0.5;
      g.fillStyle = `rgba(255, 230, 160, ${0.7 * a})`;
      g.beginPath(); g.arc(f.x, f.y, 80 + f.age * 900, 0, TAU); g.fill();
    }

    this.drawTrails(now);

    for (const c of scene.cursors ?? []) {
      const col = this.colorFor(c.hand);
      g.strokeStyle = col; g.lineWidth = 5;
      g.beginPath(); g.arc(c.x, c.y, 26, 0, TAU); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(c.x, c.y, 7, 0, TAU); g.fill();
    }

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      g.globalAlpha = Math.min(1, 2.5 * (1 - p.age));
      g.font = `800 ${p.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      const y = p.y - p.age * 80;
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(p.text, p.x, y);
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
      g.save();
      g.translate(tl.x + (br.x - tl.x), tl.y); g.scale(-1, 1); // mirror
      g.drawImage(video, 0, 0, br.x - tl.x, br.y - tl.y);
      g.restore();
      g.fillStyle = `rgba(12, 14, 20, ${dim})`;
      g.fillRect(0, 0, W, 1000);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, 1000);
      grd.addColorStop(0, '#2a2118'); grd.addColorStop(1, '#17120d');
      g.fillStyle = grd; g.fillRect(0, 0, W, 1000);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3;
      for (let x = 0; x < W; x += 180) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 1000); g.stroke(); }
    }
  }

  drawTrails(now) {
    const { g } = this;
    const life = 0.16;
    for (const [hand, tr] of this.trails) {
      while (tr.length && now - tr[0].t > life) tr.shift();
      if (tr.length < 2) continue;
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [w, alpha, color] of [[26, 0.3, this.colorFor(hand)], [9, 1, '#ffffff']]) {
        for (let i = 1; i < tr.length; i++) {
          const f = 1 - (now - tr[i].t) / life;
          g.globalAlpha = alpha * f;
          g.strokeStyle = color; g.lineWidth = w * f + 1;
          g.beginPath(); g.moveTo(tr[i - 1].x, tr[i - 1].y); g.lineTo(tr[i].x, tr[i].y); g.stroke();
        }
      }
      g.globalAlpha = 1;
    }
  }
}
