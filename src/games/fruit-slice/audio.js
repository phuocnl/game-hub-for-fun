// Small Web Audio synth for Chém Trái Cây: swoosh, squish, bomb, combo. No audio files.
const MUTE_KEY = 'fruit-slice-muted';
let ctx = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode */ }

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.7;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.02);
  return muted;
}

function noise(start, dur, { type = 'bandpass', from = 2000, to = 6000, q = 1, vol = 0.3 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, start); f.frequency.exponentialRampToValueAtTime(to, start + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(vol, start + dur * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(master);
  src.start(start, Math.random() * 0.5); src.stop(start + dur + 0.05);
}

function tone(freq, start, dur, { type = 'sine', vol = 0.25, slideTo } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(vol, start + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master); o.start(start); o.stop(start + dur + 0.05);
}

let lastSwoosh = 0;
export function sfx(name, n = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'swoosh':
      if (t - lastSwoosh < 0.18) return; // one per stroke, not per frame
      lastSwoosh = t;
      noise(t, 0.16, { from: 1200, to: 5000, q: 0.8, vol: 0.12 });
      break;
    case 'slice':
      noise(t, 0.12, { type: 'highpass', from: 3000, to: 8000, vol: 0.25 });
      noise(t + 0.02, 0.18, { type: 'lowpass', from: 900, to: 300, q: 3, vol: 0.35 });
      tone(180 + Math.random() * 60, t, 0.12, { type: 'triangle', vol: 0.2, slideTo: 90 });
      break;
    case 'combo':
      [0, 4, 7, 12, 16].slice(0, Math.min(5, n)).forEach((st, i) => tone(523 * 2 ** (st / 12), t + i * 0.06, 0.18, { type: 'square', vol: 0.09 }));
      break;
    case 'bomb':
      noise(t, 0.9, { type: 'lowpass', from: 1500, to: 60, q: 0.7, vol: 0.9 });
      tone(90, t, 0.6, { type: 'sawtooth', vol: 0.35, slideTo: 30 });
      break;
    case 'miss':
      tone(330, t, 0.18, { type: 'triangle', vol: 0.2, slideTo: 200 });
      break;
    case 'tick':
      tone(880, t, 0.06, { type: 'square', vol: 0.07 });
      break;
    case 'start':
      [0, 7, 12].forEach((st, i) => tone(392 * 2 ** (st / 12), t + i * 0.09, 0.2, { type: 'triangle', vol: 0.18 }));
      break;
    case 'over':
      [12, 7, 3, 0].forEach((st, i) => tone(392 * 2 ** (st / 12), t + i * 0.14, 0.3, { type: 'triangle', vol: 0.18 }));
      break;
  }
}
