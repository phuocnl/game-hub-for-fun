// Canvas drawing for Trống Nhịp, in field units (height 1000) like the other games.
// Each player has a lane (whole screen, or one half in versus) with four drum pads. A note shows as a ring
// shrinking onto its pad: strike the pad when the ring meets the pad's rim.
import { mapToField } from '../../shared/body.js';
import { PADS } from './drums.js';

const TAU = Math.PI * 2;
const HAND_COLORS = { screenLeft: '#5cf0d0', screenRight: '#ffd84a' };
const JUDGE = { perfect: { text: 'Hoàn hảo', color: '#ffd84a' }, good: { text: 'Tốt', color: '#5cf08a' }, miss: { text: 'Trượt', color: '#ff6b6b' } };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.fieldW = 1778;
    this.flashes = []; // { lane, pad, kind, age }
    this.pops = [];
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scale = h / 1000;
    this.fieldW = (w / h) * 1000;
    return this.fieldW;
  }

  clearEffects() { this.flashes = []; this.pops = []; }

  /** A pad was struck (kind 'perfect' | 'good' | 'ghost') or its note missed ('miss'). */
  flash(lane, pad, kind) { this.flashes.push({ lane, pad, kind, age: 0 }); }

  /** Judgement text over a pad. */
  judge(p, kind, extra = '') {
    const j = JUDGE[kind];
    this.pops.push({ x: p.x, y: p.y - p.r * 1.35, text: j.text + extra, color: j.color, size: Math.max(30, p.r * 0.42), age: 0 });
  }

  update(dt) {
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < 0.35);
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < 0.7);
  }

  /** Field-unit points of a body (mirrored, cover-fit) for the pad layout and drawing. */
  bodyAnchor(landmarks, aspect) {
    const P = (i) => {
      const p = landmarks?.[i];
      return p && (p.visibility ?? 1) >= 0.5 ? mapToField(p.x, p.y, aspect, this.fieldW, 1000) : null;
    };
    const a = P(11), b = P(12);
    if (!a || !b) return null;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, sw: Math.abs(a.x - b.x) };
  }

  /**
   * lanes: [{ index, x0, x1, pads: [{ id, x, y, r }], notes: [{ pad, dt }] (dt: seconds until the note),
   *          approach, hands: [{ hand, x, y }], keys: ['E', 'D', 'I', 'K'] | null, glow: Set of pad ids,
   *          progress: 0..1 | null, combo, showCombo }]
   * beat: 0..1 through the current beat (0 on the beat), for the pulse.
   */
  draw({ video, dim = 0.5, lanes, divider, beat = 1 }) {
    const { g } = this;
    const k = this.scale;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    this.drawBackground(video, dim, beat);

    for (const lane of lanes) {
      g.save();
      g.beginPath(); g.rect(lane.x0, 0, lane.x1 - lane.x0, 1000); g.clip();
      if (lane.showCombo && lane.combo >= 2) this.drawCombo(lane);
      for (const p of lane.pads) this.drawPad(lane, p);
      for (const n of lane.notes) this.drawNote(lane.pads[n.pad], n.dt, lane.approach);
      for (const h of lane.hands ?? []) this.drawHand(h);
      if (lane.progress != null) this.drawProgress(lane);
      g.restore();
    }

    if (divider) {
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 4; g.setLineDash([18, 14]);
      g.beginPath(); g.moveTo(this.fieldW / 2, 0); g.lineTo(this.fieldW / 2, 1000); g.stroke(); g.restore();
    }

    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of this.pops) {
      g.globalAlpha = Math.min(1, 3 * (0.7 - p.age));
      g.font = `800 ${p.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      const y = p.y - p.age * 60;
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(p.text, p.x, y);
      g.fillStyle = p.color; g.fillText(p.text, p.x, y);
    }
    g.globalAlpha = 1;
  }

  drawBackground(video, dim, beat) {
    const { g } = this;
    const W = this.fieldW;
    const pulse = Math.max(0, 1 - beat * 3); // a short glow on each beat
    if (video && video.readyState >= 2 && video.videoWidth) {
      const a = video.videoWidth / video.videoHeight;
      const tl = mapToField(1, 0, a, W, 1000), br = mapToField(0, 1, a, W, 1000);
      g.save(); g.translate(br.x, tl.y); g.scale(-1, 1);
      g.drawImage(video, 0, 0, br.x - tl.x, br.y - tl.y);
      g.restore();
      g.fillStyle = `rgba(20, 10, 34, ${dim - pulse * 0.08})`; g.fillRect(0, 0, W, 1000);
      return;
    }
    const grd = g.createRadialGradient(W / 2, 380, 60, W / 2, 500, W * 0.65);
    grd.addColorStop(0, `rgb(${60 + pulse * 30}, ${30 + pulse * 14}, ${92 + pulse * 30})`);
    grd.addColorStop(1, '#120a22');
    g.fillStyle = grd; g.fillRect(0, 0, W, 1000);
    // stage lights
    g.globalCompositeOperation = 'lighter';
    for (const [x, c] of [[W * 0.2, '255,77,109'], [W * 0.5, '77,210,255'], [W * 0.8, '255,176,32']]) {
      const lg = g.createLinearGradient(x, 0, x, 900);
      lg.addColorStop(0, `rgba(${c},${0.1 + pulse * 0.08})`); lg.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 30, 0); g.lineTo(x + 220, 900); g.lineTo(x - 220, 900); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  drawPad(lane, p) {
    const { g } = this;
    const pad = PADS[p.id];
    const fl = this.flashes.filter((f) => f.lane === lane.index && f.pad === p.id).at(-1);
    const hit = fl && fl.kind !== 'miss' ? 1 - fl.age / 0.35 : 0;
    const missed = fl?.kind === 'miss' ? 1 - fl.age / 0.35 : 0;
    const glow = lane.glow?.has(p.id);
    const r = p.r * (1 + hit * 0.08);

    g.save();
    if (hit > 0 || glow) { g.shadowColor = pad.color; g.shadowBlur = 40 * Math.max(hit, glow ? 0.7 : 0); }
    // shell
    g.fillStyle = 'rgba(12, 8, 24, 0.75)';
    g.beginPath(); g.arc(p.x, p.y, r * 1.08, 0, TAU); g.fill();
    // skin
    const skin = g.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
    skin.addColorStop(0, hit > 0 ? '#ffffff' : '#f3eef9');
    skin.addColorStop(1, hit > 0 ? pad.color : '#c9c0d8');
    g.globalAlpha = 0.28 + 0.6 * Math.max(hit, glow ? 0.5 : 0);
    g.fillStyle = skin; g.beginPath(); g.arc(p.x, p.y, r * 0.92, 0, TAU); g.fill();
    g.globalAlpha = 1;
    g.restore();
    // rim
    g.lineWidth = Math.max(5, r * 0.11);
    g.strokeStyle = missed > 0 ? `rgba(255,107,107,${0.5 + missed * 0.5})` : pad.color;
    g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke();

    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    if (lane.keys) {
      g.font = `800 ${Math.round(r * 0.5)}px "Be Vietnam Pro", system-ui, sans-serif`;
      g.fillText(lane.keys[p.id], p.x, p.y - r * 0.05);
    }
    g.globalAlpha = 0.85;
    g.font = `600 ${Math.max(16, Math.round(r * 0.2))}px "Be Vietnam Pro", system-ui, sans-serif`;
    g.fillText(pad.name, p.x, p.y + r * (lane.keys ? 0.45 : 0));
    g.globalAlpha = 1;
  }

  /** A note dt seconds away: a ring that shrinks onto the pad's rim as dt reaches 0. */
  drawNote(p, dt, approach) {
    if (!p) return;
    const { g } = this;
    const u = Math.max(0, dt / approach); // 1 when it appears, 0 when due
    const r = p.r * (1 + 2.2 * u);
    const color = PADS[p.id].color;
    g.globalAlpha = Math.min(1, (1 - u) * 2.5) * (dt < 0 ? Math.max(0, 1 + dt / 0.12) : 1);
    g.lineWidth = Math.max(6, p.r * 0.14) * (1 - 0.5 * u);
    g.strokeStyle = color;
    g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke();
    if (u < 0.12) { // almost due: light the rim
      g.lineWidth = 3; g.strokeStyle = '#fff';
      g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
  }

  drawHand(h) {
    const { g } = this;
    const c = HAND_COLORS[h.hand] ?? '#fff';
    g.save();
    g.shadowColor = c; g.shadowBlur = 24;
    g.fillStyle = c; g.globalAlpha = 0.9;
    g.beginPath(); g.arc(h.x, h.y, 22, 0, TAU); g.fill();
    g.restore();
    g.lineWidth = 4; g.strokeStyle = '#fff';
    g.beginPath(); g.arc(h.x, h.y, 22, 0, TAU); g.stroke();
  }

  drawCombo(lane) {
    const { g } = this;
    const x = (lane.x0 + lane.x1) / 2;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.font = '800 150px "Be Vietnam Pro", system-ui, sans-serif';
    g.fillText(String(lane.combo), x, 500);
    g.font = '800 30px "Be Vietnam Pro", system-ui, sans-serif';
    g.fillText('COMBO', x, 600);
  }

  drawProgress(lane) {
    const { g } = this;
    const w = lane.x1 - lane.x0;
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(lane.x0, 0, w, 6);
    g.fillStyle = '#ff4d9d'; g.fillRect(lane.x0, 0, w * Math.min(1, lane.progress), 6);
  }
}
