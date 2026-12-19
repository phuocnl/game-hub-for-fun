// Sound effects of Chém Trái Cây: swoosh, squish, bomb, combo. Built on the shared synth.
import { createSynth, note } from '../../shared/synth.js';

export const synth = createSynth({ muteKey: 'fruit-slice-muted', volume: 0.7 });
export const initAudio = () => synth.init();
export const isMuted = () => synth.isMuted();
export const toggleMute = () => synth.toggleMute();

let lastSwoosh = 0;
export function sfx(name, n = 0) {
  if (!synth.ready()) return;
  const { tone, noise } = synth;
  const t = synth.now();
  switch (name) {
    case 'swoosh':
      if (t - lastSwoosh < 0.18) return; // one per stroke, not per frame
      lastSwoosh = t;
      noise(t, 0.16, { freq: 1200, to: 5000, q: 0.8, vol: 0.12, attack: 0.15 });
      break;
    case 'slice':
      noise(t, 0.12, { filter: 'highpass', freq: 3000, to: 8000, vol: 0.25, attack: 0.15 });
      noise(t + 0.02, 0.18, { filter: 'lowpass', freq: 900, to: 300, q: 3, vol: 0.35, attack: 0.15 });
      tone(180 + Math.random() * 60, t, 0.12, { type: 'triangle', vol: 0.2, slideTo: 90 });
      break;
    case 'combo':
      [0, 4, 7, 12, 16].slice(0, Math.min(5, n)).forEach((st, i) => tone(note(st), t + i * 0.06, 0.18, { type: 'square', vol: 0.09 }));
      break;
    case 'bomb':
      noise(t, 0.9, { filter: 'lowpass', freq: 1500, to: 60, q: 0.7, vol: 0.9, attack: 0.15 });
      tone(90, t, 0.6, { type: 'sawtooth', vol: 0.35, slideTo: 30 });
      break;
    case 'miss':
      tone(330, t, 0.18, { type: 'triangle', vol: 0.2, slideTo: 200 });
      break;
    case 'tick':
      tone(880, t, 0.06, { type: 'square', vol: 0.07 });
      break;
    case 'start':
      [0, 7, 12].forEach((st, i) => tone(note(st, 392), t + i * 0.09, 0.2, { type: 'triangle', vol: 0.18 }));
      break;
    case 'over':
      [12, 7, 3, 0].forEach((st, i) => tone(note(st, 392), t + i * 0.14, 0.3, { type: 'triangle', vol: 0.18 }));
      break;
  }
}
