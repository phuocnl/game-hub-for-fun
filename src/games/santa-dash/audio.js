// Santa Dash sound effects and a looping "Jingle Bells" (public-domain melody), on the shared synth.
import { createSynth, note } from '../../shared/synth.js';

const synth = createSynth({ muteKey: 'santa-dash-muted', volume: 0.8 });
let musicGain = null;
let musicTimer = null;

export function initAudio() {
  synth.init();
  if (synth.ctx && !musicGain) musicGain = synth.bus(0.16);
}
export const isMuted = () => synth.isMuted();
export const toggleMute = () => synth.toggleMute();

const tone = (...a) => synth.tone(...a);
// Santa's noise bursts start at full level and fade out linearly
const noise = (start, dur, { vol = 0.3, filter = 'lowpass', freq = 400 } = {}) =>
  synth.noise(start, dur, { vol, filter, freq, q: 1, decay: 'linear' });

const bell = (t, f, vol = 0.12) => {
  tone(f, t, 0.5, { vol });
  tone(f * 2.76, t, 0.25, { vol: vol * 0.4 });
};

export function sfx(name) {
  if (!synth.ready()) return;
  const t = synth.now();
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
  if (!synth.ctx) return;
  stopMusic();
  const ctx = synth.ctx;
  const beat = 60 / (150 * tempo);
  let i = 0;
  let next = ctx.currentTime + 0.1;
  let bar = 0;
  let beatInBar = 0;
  const schedule = () => {
    while (next < ctx.currentTime + 0.3) {
      const [semi, beats] = SONG[i];
      tone(note(semi), next, beats * beat * 0.9, { type: 'triangle', vol: 0.5, out: musicGain });
      // Simple bass + sleigh-bell pulse on each bar start
      if (beatInBar === 0) {
        tone(note(BASS[bar % BASS.length], 130.81), next, beat * 3.5, { type: 'sine', vol: 0.5, out: musicGain });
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
