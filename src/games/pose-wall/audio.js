// Sound effects of Tạo Dáng Qua Tường, on the shared synth.
import { createSynth, note } from '../../shared/synth.js';

export const synth = createSynth({ muteKey: 'pose-wall-muted', volume: 0.75 });
export const initAudio = () => synth.init();

export function sfx(name) {
  if (!synth.ready()) return;
  const { tone, noise } = synth;
  const t = synth.now();
  switch (name) {
    case 'wall': // a heavy wall starts sliding toward you
      tone(70, t, 0.5, { type: 'sine', vol: 0.4, slideTo: 50 });
      noise(t, 0.4, { filter: 'lowpass', freq: 400, to: 120, vol: 0.18, attack: 0.3 });
      break;
    case 'pass':
      noise(t, 0.35, { freq: 800, to: 4000, q: 0.7, vol: 0.18, attack: 0.3 });
      [0, 4, 7].forEach((s, i) => tone(note(s), t + 0.05 + i * 0.07, 0.22, { type: 'triangle', vol: 0.16 }));
      break;
    case 'perfect':
      noise(t, 0.35, { freq: 800, to: 4000, q: 0.7, vol: 0.18, attack: 0.3 });
      [0, 4, 7, 12, 16].forEach((s, i) => tone(note(s), t + 0.05 + i * 0.06, 0.25, { type: 'square', vol: 0.08 }));
      break;
    case 'fail':
      noise(t, 0.7, { filter: 'lowpass', freq: 1800, to: 80, q: 0.6, vol: 0.8 });
      tone(110, t, 0.45, { type: 'sawtooth', vol: 0.25, slideTo: 40 });
      break;
    case 'match': // the pose just became right
      tone(note(12), t, 0.08, { type: 'sine', vol: 0.12 });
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
