// Sound effects of Bắt Quà Rơi, on the shared synth.
import { createSynth, note } from '../../shared/synth.js';

export const synth = createSynth({ muteKey: 'gift-catch-muted', volume: 0.75 });
export const initAudio = () => synth.init();

export function sfx(name, n = 0) {
  if (!synth.ready()) return;
  const { tone, noise } = synth;
  const t = synth.now();
  switch (name) {
    case 'catch': // a jingle that climbs with the combo
      tone(note([0, 2, 4, 7, 9, 12][n % 6], 659.25), t, 0.16, { type: 'triangle', vol: 0.16 });
      noise(t, 0.08, { filter: 'highpass', freq: 6000, vol: 0.08 });
      break;
    case 'big':
      [0, 4, 7, 12].forEach((s, i) => tone(note(s, 659.25), t + i * 0.04, 0.18, { type: 'triangle', vol: 0.14 }));
      break;
    case 'coal':
      noise(t, 0.4, { filter: 'lowpass', freq: 900, to: 120, vol: 0.6 });
      tone(160, t, 0.35, { type: 'sawtooth', vol: 0.2, slideTo: 60 });
      break;
    case 'miss':
      tone(330, t, 0.25, { type: 'triangle', vol: 0.18, slideTo: 160 });
      noise(t + 0.1, 0.15, { filter: 'lowpass', freq: 600, vol: 0.25 });
      break;
    case 'star':
      [0, 4, 7, 11, 14, 19].forEach((s, i) => tone(note(s), t + i * 0.05, 0.25, { type: 'square', vol: 0.07 }));
      break;
    case 'heart':
      [0, 7, 12].forEach((s, i) => tone(note(s, 440), t + i * 0.08, 0.25, { type: 'sine', vol: 0.2 }));
      break;
    case 'tick':
      tone(880, t, 0.08, { type: 'square', vol: 0.06 });
      break;
    case 'go':
      [0, 7, 12].forEach((s, i) => tone(note(s, 392), t + i * 0.09, 0.2, { type: 'triangle', vol: 0.18 }));
      break;
    case 'over':
      [12, 7, 3, 0].forEach((s, i) => tone(note(s, 392), t + i * 0.14, 0.3, { type: 'triangle', vol: 0.18 }));
      break;
  }
}
