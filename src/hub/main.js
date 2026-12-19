import { GAMES, CONTROL_LABELS } from './games.js';
import { getBest } from '../shared/scores.js';

const grid = document.getElementById('grid');
const fmt = (n) => Math.floor(n).toLocaleString('vi-VN');

const ICONS = {
  camera: '<path d="M4 7h3l2-2h6l2 2h3v12H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10h1M11 10h1M15 10h1M8 14h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  touch: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11l4.2.8a2 2 0 0 1 1.6 2.3L17 19H10l-3.5-4.5a1.4 1.4 0 0 1 2.2-1.8L9 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  mouse: '<rect x="7" y="3" width="10" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

function card(g) {
  const soon = g.status === 'soon';
  const records = (g.records ?? [{ id: g.id }])
    .map((r) => ({ ...r, best: getBest(r.id) }))
    .filter((r) => r.best > 0);
  const best = records.length
    ? 'Kỷ lục: ' + records.map((r) => `${r.label ? r.label + ' ' : ''}<b>${fmt(r.best)}</b>`).join(' · ') + ` ${g.scoreUnit}`
    : '';
  const li = document.createElement('li');
  li.className = 'card' + (soon ? ' soon' : '');
  li.style.setProperty('--card-accent', g.accent);
  const tag = soon ? 'div' : 'a';
  li.innerHTML = `
    <${tag} class="card-link" ${soon ? 'aria-disabled="true"' : `href="games/${g.id}/"`}>
      <div class="cover">${g.cover}${soon ? '<span class="ribbon">Sắp ra mắt</span>' : ''}</div>
      <div class="body">
        <div class="meta"><span>${g.genre}</span><span aria-hidden="true">·</span><span>${g.players}</span></div>
        <h3>${g.title}</h3>
        <p>${g.blurb}</p>
        <ul class="controls" aria-label="Cách điều khiển">
          ${g.controls.map((c) => `<li><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">${ICONS[c]}</svg>${CONTROL_LABELS[c]}</li>`).join('')}
        </ul>
        <div class="foot-row">
          <span class="best">${best || 'Chưa có kỷ lục'}</span>
          ${soon ? '' : '<span class="play">Chơi <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>'}
        </div>
      </div>
    </${tag}>`;
  return li;
}

grid.append(...GAMES.map(card));
document.getElementById('count').textContent = `${GAMES.length} game`;

// Arrow keys move between cards, row by row as the grid lays them out.
const links = () => [...grid.querySelectorAll('a.card-link')];
window.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  const all = links();
  if (!all.length) return;
  const i = all.indexOf(document.activeElement);
  if (i < 0) { all[0].focus(); e.preventDefault(); return; }
  const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
  const next = all[i + step];
  if (next) { next.focus(); e.preventDefault(); }
});

// Coming back with the browser's back button can restore a cached page: refresh the records.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) { grid.replaceChildren(...GAMES.map(card)); }
});
