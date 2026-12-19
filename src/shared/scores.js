// Best scores per game, kept in localStorage so the hub can show them.
const key = (id) => `gamehub:${id}:best`;

// Scores saved before the hub existed, under each game's own key.
const LEGACY = { 'santa-dash': 'santa-dash-best' };

function read(k) {
  try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; }
}

export function getBest(id) {
  const now = read(key(id));
  const old = LEGACY[id] ? read(LEGACY[id]) : 0;
  return Math.max(now, old);
}

/** Saves score if it beats the stored best. Returns true when it is a new best. */
export function submitScore(id, score) {
  if (!(score > getBest(id))) return false;
  try { localStorage.setItem(key(id), String(Math.round(score))); } catch { /* private mode */ }
  return true;
}
