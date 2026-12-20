// Sound effects of Đỡ Bóng Tuyết, on the shared synth.
import { createSynth, note } from '../../shared/synth.js';

export const synth = createSynth({ muteKey: 'snow-guard-muted', volume: 0.75 });
export const initAudio = () => synth.init();

let lastThrow = 0;
export function sfx(name, n = 0) {
  if (!synth.ready()) return;
  const { tone, noise } = synth;
  const t = synth.now();
  switch (name) {
    case 'throw':
      if (t - lastThrow < 0.08) return; // a pair of balls makes one whoosh
      lastThrow = t;
      noise(t, 0.3, { freq: 600, to: 2400, q: 0.9, vol: 0.12, attack: 0.5 });
      break;
    case 'block': // soft snow thud, brighter as the combo grows
      noise(t, 0.16, { filter: 'lowpass', freq: 1400, to: 300, vol: 0.4 });
      tone(note(Math.min(12, n), 392), t, 0.12, { type: 'triangle', vol: 0.14 });
      break;
    case 'big':
      noise(t, 0.3, { filter: 'lowpass', freq: 900, to: 150, vol: 0.6 });
      [0, 4, 7].forEach((s, i) => tone(note(s), t + i * 0.05, 0.18, { type: 'triangle', vol: 0.14 }));
      break;
    case 'catch':
      [0, 4, 7, 12].forEach((s, i) => tone(note(s + 7), t + i * 0.05, 0.2, { type: 'square', vol: 0.07 }));
      break;
    case 'hit':
      noise(t, 0.35, { filter: 'lowpass', freq: 2200, to: 200, q: 0.6, vol: 0.7 });
      tone(220, t, 0.3, { type: 'sawtooth', vol: 0.18, slideTo: 90 });
      break;
    case 'hurt': // ice shatters on the hand
      noise(t, 0.4, { filter: 'highpass', freq: 3000, to: 9000, vol: 0.4 });
      tone(180, t, 0.35, { type: 'square', vol: 0.15, slideTo: 70 });
      break;
    case 'dodge':
      noise(t, 0.2, { filter: 'highpass', freq: 5000, vol: 0.12 });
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
