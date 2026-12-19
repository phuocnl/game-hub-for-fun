// Sound of Trống Nhịp: the backing music (scheduled a little ahead on the audio clock) and the four drums.
import { createSynth, note } from '../../shared/synth.js';
import { eventsBetween } from './music.js';

export const synth = createSynth({ muteKey: 'rhythm-drums-muted', volume: 0.8 });
export const initAudio = () => synth.init();

const LOOKAHEAD = 0.25; // seconds of music scheduled ahead of the clock

/**
 * The song clock. Runs on the audio clock when there is one (so music and notes cannot drift apart),
 * else on performance.now(). songTime() is what the player hears now: the audio device's output delay is
 * taken off, so notes on screen line up with the sound.
 */
export class SongPlayer {
  constructor() {
    this.events = [];
    this.running = false;
    this.base = 0;        // clock time of song time 0
    this.pausedAt = 0;
    this.scheduledTo = 0; // song time up to which music is scheduled
    this.bus = null;
  }

  clock() { return synth.ctx ? synth.ctx.currentTime : performance.now() / 1000; }
  lag() { const c = synth.ctx; return c ? (c.outputLatency || c.baseLatency || 0) : 0; }

  /** Start (or resume) playing from song time `from`, `delay` seconds from now. */
  play(events, from = 0, delay = 0.1) {
    this.stopSound();
    this.events = events;
    this.base = this.clock() + delay - from;
    this.scheduledTo = from;
    this.running = true;
    if (synth.ctx) this.bus = synth.bus(0.5);
  }

  pause() {
    if (!this.running) return;
    this.pausedAt = this.songTime();
    this.running = false;
    this.stopSound();
  }

  stop() { this.running = false; this.stopSound(); }

  /** Silences what is already scheduled: those sounds were made on this bus. */
  stopSound() {
    if (!this.bus) return;
    const b = this.bus;
    b.gain.setTargetAtTime(0, synth.now(), 0.015);
    setTimeout(() => b.disconnect(), 200);
    this.bus = null;
  }

  songTime() { return this.running ? this.clock() - this.base - this.lag() : this.pausedAt; }

  /** Call every frame: schedules the music of the next moment. */
  pump() {
    if (!this.running || !this.bus) return;
    const now = this.clock() - this.base;
    const to = now + LOOKAHEAD;
    if (to <= this.scheduledTo) return;
    for (const e of eventsBetween(this.events, this.scheduledTo, to)) playMusic(e, Math.max(synth.now(), this.base + e.t), this.bus);
    this.scheduledTo = to;
  }
}

function playMusic(e, at, out) {
  const { tone, noise } = synth;
  switch (e.kind) {
    case 'kick':
      tone(140, at, 0.16, { type: 'sine', vol: e.accent ? 0.5 : 0.35, slideTo: 45, out });
      break;
    case 'hat':
      noise(at, 0.035, { filter: 'highpass', freq: 7500, vol: e.accent ? 0.07 : 0.04, out });
      break;
    case 'stick':
      tone(e.accent ? 1760 : 1320, at, 0.05, { type: 'square', vol: 0.12, out });
      break;
    case 'bass':
      tone(e.freq, at, e.dur, { type: 'triangle', vol: 0.32, out });
      break;
    case 'chord':
      for (const f of e.freqs) tone(f, at, e.dur, { type: 'sine', vol: 0.05, out });
      break;
    case 'lead':
      tone(e.freq, at, e.dur, { type: 'square', vol: 0.035, out });
      break;
  }
}

/** The player's drums, loud and in front of the music. soft: a strike with no note. */
export function drum(pad, { soft = false } = {}) {
  if (!synth.ready()) return;
  const { tone, noise } = synth;
  const t = synth.now();
  const v = soft ? 0.45 : 1;
  switch (pad) {
    case 0: // tom
      tone(210, t, 0.28, { type: 'sine', vol: 0.55 * v, slideTo: 120 });
      noise(t, 0.06, { freq: 1200, vol: 0.12 * v });
      break;
    case 1: // bass drum
      tone(120, t, 0.3, { type: 'sine', vol: 0.8 * v, slideTo: 38 });
      noise(t, 0.03, { filter: 'lowpass', freq: 900, vol: 0.2 * v });
      break;
    case 2: // cymbal
      noise(t, 0.7, { filter: 'highpass', freq: 5200, vol: 0.28 * v });
      noise(t, 0.25, { freq: 9000, q: 0.6, vol: 0.12 * v });
      break;
    case 3: // snare
      noise(t, 0.2, { freq: 2200, q: 0.5, vol: 0.5 * v });
      tone(190, t, 0.1, { type: 'triangle', vol: 0.3 * v, slideTo: 150 });
      break;
  }
}

export function sfx(name) {
  if (!synth.ready()) return;
  const { tone } = synth;
  const t = synth.now();
  switch (name) {
    case 'miss':
      tone(110, t, 0.12, { type: 'sawtooth', vol: 0.06, slideTo: 80 });
      break;
    case 'ready':
      tone(note(7), t, 0.12, { type: 'triangle', vol: 0.15 });
      break;
    case 'clear':
      [0, 4, 7, 12, 16].forEach((s, i) => tone(note(s), t + i * 0.09, 0.3, { type: 'triangle', vol: 0.16 }));
      break;
  }
}
