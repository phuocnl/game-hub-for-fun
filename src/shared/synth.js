// Small Web Audio synth shared by the games: one master volume with a remembered mute, plus tone and
// noise helpers for building sound effects and music. No audio files.

/**
 * muteKey: localStorage key remembering mute for this game. volume: master level when not muted.
 * Call init() from a user gesture (browsers start audio only then).
 */
export function createSynth({ muteKey, volume = 0.75 } = {}) {
  let ctx = null, master = null, noiseBuf = null;
  let muted = false;
  try { muted = localStorage.getItem(muteKey) === '1'; } catch { /* private mode */ }

  const synth = {
    get ctx() { return ctx; },
    get master() { return master; },

    init() {
      if (ctx) { ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    },

    /** True when sounds can play: started and not muted. */
    ready: () => !!ctx && !muted,
    now: () => ctx?.currentTime ?? 0,
    isMuted: () => muted,

    toggleMute() {
      muted = !muted;
      try { localStorage.setItem(muteKey, muted ? '1' : '0'); } catch { /* ignore */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
      return muted;
    },

    /** A sub-mix with its own level, e.g. music under the effects. */
    bus(level) {
      const g = ctx.createGain();
      g.gain.value = level;
      g.connect(master);
      return g;
    },

    /** One pitched note. slideTo glides the pitch over the note. */
    tone(freq, start, dur, { type = 'sine', vol = 0.25, slideTo, out = master } = {}) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(freq, start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g).connect(out);
      o.start(start); o.stop(start + dur + 0.05);
    },

    /**
     * Filtered noise burst. freq (and optional `to`, a sweep target) sets the filter; attack is the
     * fraction of dur spent fading in; decay 'exp' (default) or 'linear'.
     */
    noise(start, dur, { filter = 'bandpass', freq = 2000, to, q = 1, vol = 0.3, attack = 0, decay = 'exp', out = master } = {}) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = filter; f.Q.value = q;
      f.frequency.setValueAtTime(freq, start);
      if (to) f.frequency.exponentialRampToValueAtTime(to, start + dur);
      const g = ctx.createGain();
      if (attack > 0) {
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(vol, start + dur * attack);
      } else g.gain.setValueAtTime(vol, start);
      if (decay === 'linear') g.gain.linearRampToValueAtTime(0, start + dur);
      else g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(f).connect(g).connect(out);
      src.start(start, Math.random() * 0.5); src.stop(start + dur + 0.05);
    },
  };
  return synth;
}

/** Frequency of a note `semitones` above `base` (default C5). */
export const note = (semitones, base = 523.25) => base * 2 ** (semitones / 12);
