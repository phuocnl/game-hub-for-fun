// Tiny Web Audio synth: sound effects and a looping "Jingle Bells" (public-domain melody).
let ctx = null;
let master = null;
let musicGain = null;
let musicTimer = null;
let muted = localStorage.getItem('santa-dash-muted') === '1';

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0.16;
  musicGain.connect(master);
}

export function isMuted() { return muted; }

export function toggleMute() {
  muted = !muted;
  localStorage.setItem('santa-dash-muted', muted ? '1' : '0');
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.02);
  return muted;
}

function tone(freq, start, dur, { type = 'sine', vol = 0.3, slideTo, out = master } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(out);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(start, dur, { vol = 0.3, filter = 'lowpass', freq = 400 } = {}) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = filter; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(start);
}

const bell = (t, f, vol = 0.12) => {
  tone(f, t, 0.5, { vol });
  tone(f * 2.76, t, 0.25, { vol: vol * 0.4 });
};

export function sfx(name) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'jump':
      tone(380, t, 0.18, { type: 'triangle', vol: 0.25, slideTo: 900 });
      bell(t + 0.02, 1760, 0.06);
      break;
    case 'lane':
      noise(t, 0.14, { vol: 0.14, filter: 'bandpass', freq: 1400 });
      tone(520, t, 0.1, { type: 'triangle', vol: 0.1, slideTo: 700 });
      break;
    case 'duck':
      tone(620, t, 0.16, { type: 'triangle', vol: 0.22, slideTo: 260 });
      noise(t, 0.12, { vol: 0.12, filter: 'highpass', freq: 2500 });
      break;
    case 'save':
      tone(500, t, 0.18, { type: 'triangle', vol: 0.25, slideTo: 1100 });
      break;
    case 'gift':
      bell(t, 1318.5, 0.14);
      bell(t + 0.07, 1975.5, 0.12);
      break;
    case 'star': // rising sparkle arpeggio
      [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => bell(t + i * 0.06, f, 0.12));
      noise(t, 0.4, { vol: 0.08, filter: 'highpass', freq: 6000 });
      break;
    case 'starEnd':
      tone(1568, t, 0.12, { type: 'triangle', vol: 0.12, slideTo: 784 });
      break;
    case 'heart': // warm two-note "ba-dum"
      tone(392, t, 0.16, { type: 'sine', vol: 0.35 });
      tone(523.25, t + 0.14, 0.3, { type: 'sine', vol: 0.35 });
      bell(t + 0.14, 1568, 0.1);
      break;
    case 'hit':
      noise(t, 0.35, { vol: 0.7, freq: 500 });
      tone(160, t, 0.3, { type: 'square', vol: 0.12, slideTo: 60 });
      break;
    case 'tick':
      tone(880, t, 0.12, { type: 'triangle', vol: 0.2 });
      break;
    case 'go':
      bell(t, 1046.5, 0.2); bell(t + 0.1, 1568, 0.18);
      break;
    case 'calibrated':
      bell(t, 1318.5, 0.14); bell(t + 0.1, 1568, 0.14); bell(t + 0.2, 2093, 0.14);
      break;
    case 'over':
      [784, 659, 523, 392].forEach((f, i) => tone(f, t + i * 0.16, 0.3, { type: 'triangle', vol: 0.2 }));
      break;
  }
}

// Jingle Bells chorus: [semitones from C5, beats]. null = rest.
const N = { C: 0, D: 2, E: 4, F: 5, G: 7, Gl: -5 };
const SONG = [
  [N.E, 1], [N.E, 1], [N.E, 2], [N.E, 1], [N.E, 1], [N.E, 2],
  [N.E, 1], [N.G, 1], [N.C, 1.5], [N.D, 0.5], [N.E, 4],
  [N.F, 1], [N.F, 1], [N.F, 1.5], [N.F, 0.5], [N.F, 1], [N.E, 1], [N.E, 1], [N.E, 0.5], [N.E, 0.5],
  [N.E, 1], [N.D, 1], [N.D, 1], [N.E, 1], [N.D, 2], [N.G, 2],
  [N.E, 1], [N.E, 1], [N.E, 2], [N.E, 1], [N.E, 1], [N.E, 2],
  [N.E, 1], [N.G, 1], [N.C, 1.5], [N.D, 0.5], [N.E, 4],
  [N.F, 1], [N.F, 1], [N.F, 1.5], [N.F, 0.5], [N.F, 1], [N.E, 1], [N.E, 1], [N.E, 0.5], [N.E, 0.5],
  [N.G, 1], [N.G, 1], [N.F, 1], [N.D, 1], [N.C, 4],
];
const BASS = [N.C, N.C, N.F, N.G]; // one root per bar, cycles

export function startMusic(tempo = 1) {
  if (!ctx) return;
  stopMusic();
  const beat = 60 / (150 * tempo);
  let i = 0;
  let next = ctx.currentTime + 0.1;
  let bar = 0;
  let beatInBar = 0;
  const schedule = () => {
    while (next < ctx.currentTime + 0.3) {
      const [semi, beats] = SONG[i];
      const f = 523.25 * Math.pow(2, semi / 12);
      tone(f, next, beats * beat * 0.9, { type: 'triangle', vol: 0.5, out: musicGain });
      // Simple bass + sleigh-bell pulse on each bar start
      if (beatInBar === 0) {
        const root = 130.81 * Math.pow(2, BASS[bar % BASS.length] / 12);
        tone(root, next, beat * 3.5, { type: 'sine', vol: 0.5, out: musicGain });
      }
      beatInBar += beats;
      while (beatInBar >= 4) { beatInBar -= 4; bar++; }
      next += beats * beat;
      i = (i + 1) % SONG.length;
    }
  };
  schedule();
  musicTimer = setInterval(schedule, 100);
}

export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}
