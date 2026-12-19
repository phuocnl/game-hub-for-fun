// Small UI pieces every game page uses.
import { HUB_URL } from './paths.js';

const ICON_SOUND = '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
const ICON_MUTED = '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

/** Draws the sound on/off icon on a button and keeps its pressed state for screen readers. */
export function renderMuteButton(btn, muted, size = 26) {
  btn.setAttribute('aria-pressed', String(muted));
  btn.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${muted ? ICON_MUTED : ICON_SOUND}</svg>`;
}

/**
 * Wires a mute button and the M key to a synth (see synth.js).
 * Returns a render function to call if mute changes elsewhere.
 */
export function bindMute(btn, synth, size) {
  const render = () => renderMuteButton(btn, synth.isMuted(), size);
  btn.addEventListener('click', () => { synth.init(); synth.toggleMute(); render(); });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.target.closest?.('input, textarea')) return;
    synth.toggleMute(); render();
  });
  render();
  return render;
}

/** Big centred word that pops in and fades out (needs the .banner styles of base.css). */
export function showBanner(el, text) {
  el.textContent = text;
  el.classList.remove('hidden', 'show');
  void el.offsetWidth; // restart the animation
  el.classList.add('show');
}

export function goToHub() { location.href = HUB_URL; }

/** m:ss */
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`;

export const fmt = (n) => Math.floor(n).toLocaleString('vi-VN');
