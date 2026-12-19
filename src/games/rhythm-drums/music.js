// Trống Nhịp – the backing music of each song as a list of timed events, no audio here (audio.js plays them).
// Built from the song's seed, so it is the same every time and lines up with the chart's 2-bar phrases.
import { CFG, beatLength, rng } from './drums.js';

const A3 = 220;
const freq = (semis) => A3 * 2 ** (semis / 12);
const MAJOR = [0, 4, 7], MINOR = [0, 3, 7];

/**
 * All events of a song, sorted by time:
 * { t, kind: 'kick' | 'hat' | 'stick' | 'bass' | 'chord' | 'lead', freq?, freqs?, dur?, accent? }
 * The first intro bar is drums only; the second adds the count-in sticks on every beat.
 */
export function arrangement(song) {
  const { music: m } = song;
  const beat = beatLength(song);
  const eighth = beat / 2;
  const rand = rng(song.seed * 7 + 1);
  const ev = [];

  // a 4-bar lead melody, reused through the song: [bar][eighth] = chord-tone index or null
  const lead = Array.from({ length: 4 }, () => Array.from({ length: 8 }, (_, i) => (i === 0 || rand() > m.leadRest ? Math.floor(rand() * 5) : null)));

  for (let bar = 0; bar < song.bars; bar++) {
    const t0 = bar * 4 * beat;
    const intro = bar < CFG.introBars;
    const last = bar === song.bars - 1;
    const [root, minor] = m.progression[bar % m.progression.length];
    const tones = (minor ? MINOR : MAJOR).map((s) => s + root + m.key);

    for (let e = 0; e < 8; e++) {
      const t = t0 + e * eighth;
      if (last && e > 0) break; // the song ends on the first beat of its last bar
      if (e % 4 === 0) ev.push({ t, kind: 'kick', accent: e === 0 });
      if (!last) ev.push({ t, kind: 'hat', accent: e % 2 === 0 });
      if (bar === CFG.introBars - 1 && e % 2 === 0) ev.push({ t, kind: 'stick', accent: e === 0 });
    }
    if (intro) continue;

    ev.push({ t: t0, kind: 'chord', freqs: tones.map((s) => freq(s + 12)), dur: last ? 2 * beat : 4 * beat * 0.95 });
    if (last) { ev.push({ t: t0, kind: 'bass', freq: freq(root + m.key - 12), dur: 2 * beat }); continue; }

    // bass: root on beats 1 and 3, more notes as songs get busier
    for (let b = 0; b < 4; b++) {
      const t = t0 + b * beat;
      if (b % 2 === 0) ev.push({ t, kind: 'bass', freq: freq(root + m.key - 12), dur: beat * 0.9 });
      else if (m.bassBusy >= 0.5) ev.push({ t, kind: 'bass', freq: freq(root + m.key - 5), dur: beat * 0.45 });
      if (m.bassBusy >= 1) ev.push({ t: t + eighth, kind: 'bass', freq: freq(root + m.key), dur: eighth * 0.8 });
    }

    // lead: chord tones over two octaves, quiet, so the player's drums stay in front
    const row = lead[(bar - CFG.introBars) % 4];
    const pool = [...tones, tones[0] + 12, tones[1] + 12].map((s) => freq(s + 12));
    row.forEach((k, e) => { if (k !== null) ev.push({ t: t0 + e * eighth, kind: 'lead', freq: pool[k], dur: eighth * 0.9 }); });
  }
  return ev.sort((a, b) => a.t - b.t);
}

/** Events with from <= t < to, from a sorted list (for scheduling a little ahead). */
export function eventsBetween(events, from, to) {
  let lo = 0, hi = events.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (events[mid].t < from) lo = mid + 1; else hi = mid; }
  const out = [];
  for (let i = lo; i < events.length && events[i].t < to; i++) out.push(events[i]);
  return out;
}
