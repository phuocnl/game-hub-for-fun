import { createGame, step, slash, endHand, drainEvents, setField, timeLeft, segDist, versusWinner, CFG } from './slice.js';
import { HandTracker, mainBody, assignPlayers } from './hands.js';
import { Renderer, handColor } from './render.js';
import * as audio from './audio.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('vi-VN');
const SCORE_ID = { timed: 'fruit-slice', classic: 'fruit-slice-classic' };
const PAD = { camera: 34, pointer: 14 }; // camera hands are less precise: forgive more
const OVER_GRACE = 1.2;                   // seconds before the result screen's targets can be cut
const TARGET_R = 80 * CFG.fruitScale;     // start fruit
const MENU_R = 62 * CFG.fruitScale;       // replay / menu fruits after a game
const COUNTDOWN = 3;                      // seconds, versus only
const PLAYER = [
  { name: 'Người chơi 1', color: '#5ee7ff' },
  { name: 'Người chơi 2', color: '#ff9f1c' },
];

const video = $('video');
const renderer = new Renderer($('stage'));
const trackers = [new HandTracker(), new HandTracker()];

let mode = 'menu';          // menu | loading | error | ready | countdown | play | paused | over | overVs
let input = 'pointer';      // pointer | camera
let gameMode = 'timed';     // timed | classic (one player only)
let players = 1;            // 1 | 2
let games = [];             // one game per player; both made from the same seed in versus
let demo = createGame({ mode: 'timed', seed: 7 });
let targets = [];
let readyFlags = [false, false];
let countdownEnd = 0, lastCount = 0;
let overAt = 0;
let lastTick = 0;
let camera = null;          // { stop } once the camera runs
const lastSeen = [0, 0], visibleSince = [0, 0]; // per player, seconds on the camera clock
let pausedBy = null;        // 'camera' | 'hidden'

// Blade ids are "<player>:<source>"; in versus every blade takes its player's colour.
renderer.colorFor = (hand) => players === 2 ? PLAYER[Number(hand[0])]?.color ?? '#fff' : handColor(hand.slice(2));

/** Width of one player's half (the whole field for one player) and where it starts. */
const halfW = () => renderer.fieldW / players;
const offset = (i) => i * halfW();
const isVersus = () => players === 2;

// ---------------- screens ----------------

const SCREENS = ['menu', 'loading', 'error', 'ready', 'paused', 'over', 'overVs'];

function setMode(m) {
  mode = m;
  for (const id of SCREENS) $(id).classList.toggle('hidden', id !== m);
  const inGame = ['countdown', 'play', 'paused'].includes(m);
  $('hud').classList.toggle('hidden', !inGame || isVersus());
  $('hudVs').classList.toggle('hidden', !inGame || !isVersus());
  $('exitBtn').classList.toggle('hidden', !['ready', 'countdown', 'play', 'paused', 'over', 'overVs'].includes(m));
  if (m === 'menu') { renderMenu(); renderer.clearEffects(); targets = []; }
  if (m === 'ready') setupReady();
}

function renderMenu() {
  $('btnP1').setAttribute('aria-pressed', String(!isVersus()));
  $('btnP2').setAttribute('aria-pressed', String(isVersus()));
  $('btnTimed').setAttribute('aria-pressed', String(gameMode === 'timed'));
  $('btnClassic').setAttribute('aria-pressed', String(gameMode === 'classic'));
  $('modeSeg').classList.toggle('hidden', isVersus());
  const touch = navigator.maxTouchPoints > 0;
  $('btnPointer').textContent = isVersus() ? 'Chơi trên màn hình cảm ứng' : 'Chơi bằng chuột / cảm ứng';
  if (isVersus()) {
    $('modeNote').textContent = `Màn hình chia đôi, hai bên bay ra cùng một loạt trái cây. Sau ${CFG.timedLength} giây, ai nhiều điểm hơn sẽ thắng. Chém trúng bom bị trừ ${CFG.bombPenalty} điểm.`
      + (touch ? '' : ' Máy này không có màn hình cảm ứng, nên 2 người cần chơi bằng camera.');
    $('menuBest').textContent = '';
    return;
  }
  $('modeNote').textContent = gameMode === 'timed'
    ? `Chém được bao nhiêu thì chém trong ${CFG.timedLength} giây. Rơi mất trái cây không sao, chém trúng bom bị trừ ${CFG.bombPenalty} điểm.`
    : `Chơi tới khi hết ${CFG.lives} mạng. Mỗi trái cây rơi mất hoặc mỗi lần chém trúng bom là mất 1 mạng. Càng lâu càng nhanh.`;
  const best = getBest(SCORE_ID[gameMode]);
  $('menuBest').textContent = best ? `Kỷ lục chế độ ${gameMode === 'timed' ? '60 giây' : '3 mạng'}: ${fmt(best)} điểm` : '';
}

function setGameMode(m) { gameMode = m; renderMenu(); }
function setPlayers(n) { players = n; renderMenu(); }

function setupReady() {
  readyFlags = [false, false];
  if (isVersus()) {
    targets = [0, 1].map((i) => ({
      type: 'watermelon', owner: i, x: 0, y: 470, r: TARGET_R, label: PLAYER[i].name,
      action: () => markReady(i),
    }));
    $('readyTitle').textContent = input === 'camera'
      ? 'Mỗi người đứng một nửa khung hình và chém trái dưa của mình để báo sẵn sàng!'
      : 'Mỗi người vuốt qua trái dưa ở nửa màn hình của mình để báo sẵn sàng!';
  } else {
    targets = [{ type: 'watermelon', x: 0, y: 470, r: TARGET_R, label: 'Bắt đầu', action: startGame }];
    $('readyTitle').textContent = input === 'camera' ? 'Vung tay chém trái dưa để bắt đầu!' : 'Giữ chuột (hoặc ngón tay) và vuốt qua trái dưa để bắt đầu!';
  }
  placeTargets();
  updateReadyState();
}

/** Keeps menu targets where they belong as the window changes size. */
function placeTargets() {
  const W = renderer.fieldW;
  if (mode === 'ready') for (const tg of targets) tg.x = isVersus() ? offset(tg.owner) + halfW() / 2 : W / 2;
  if ((mode === 'over' || mode === 'overVs') && targets.length === 2) { targets[0].x = W * 0.2; targets[1].x = W * 0.8; }
}

function markReady(i) {
  readyFlags[i] = true;
  targets = targets.filter((t) => t.owner !== i);
  renderer.pop(offset(i) + halfW() / 2, 470, 'Sẵn sàng!', { color: PLAYER[i].color, size: 56 });
  updateReadyState();
  if (readyFlags[0] && readyFlags[1]) startGame();
}

function updateReadyState() {
  if (mode !== 'ready') return;
  if (isVersus()) {
    const seen = (i) => readyFlags[i] ? 'sẵn sàng ✓' : input !== 'camera' ? 'chưa sẵn sàng' : trackers[i].points().length ? 'đã thấy, hãy chém trái dưa' : 'chưa thấy';
    $('readyState').innerHTML = `<span class="ready-row"><span class="p1">Người chơi 1 (trái): ${seen(0)}</span><span class="p2">Người chơi 2 (phải): ${seen(1)}</span></span>`;
    return;
  }
  if (input !== 'camera') { $('readyState').textContent = 'Phím Enter cũng bắt đầu được.'; return; }
  const n = trackers[0].points().length;
  $('readyState').textContent = n === 2 ? 'Đã thấy cả hai tay của bạn.' : n === 1 ? 'Mới thấy một tay. Giơ cả hai tay lên.' : 'Chưa thấy tay của bạn. Lùi ra xa để camera thấy nửa người trên.';
}

// ---------------- game flow ----------------

function startGame() {
  audio.initAudio();
  const seed = Math.floor(Math.random() * 2 ** 31);
  const m = isVersus() ? 'timed' : gameMode;
  games = Array.from({ length: players }, () => createGame({ mode: m, fieldW: halfW(), pad: PAD[input], seed }));
  targets = [];
  lastTick = 0;
  renderer.clearEffects();
  $('hudTimeChip').classList.toggle('hidden', m !== 'timed');
  $('hudLivesChip').classList.toggle('hidden', m !== 'classic');
  renderHud();
  if (isVersus()) {
    countdownEnd = performance.now() / 1000 + COUNTDOWN;
    lastCount = 0;
    setMode('countdown');
  } else {
    banner('Bắt đầu!');
    audio.sfx('start');
    setMode('play');
  }
}

function endGame() {
  audio.sfx('over');
  overAt = performance.now() / 1000;
  const W = renderer.fieldW;
  targets = input === 'camera' ? [
    { type: 'orange', x: W * 0.2, y: 620, r: MENU_R, label: isVersus() ? 'Đấu lại' : 'Chơi lại', action: startGame },
    { type: 'apple', x: W * 0.8, y: 620, r: MENU_R, label: 'Menu', action: () => setMode('menu') },
  ] : [];
  const hint = input === 'camera' ? `Hoặc chém trái cam để ${isVersus() ? 'đấu' : 'chơi'} lại, trái táo để về menu.` : 'Phím Enter: chơi lại · Esc: về menu';
  if (isVersus()) { showVersusResult(hint); return; }

  const game = games[0];
  const id = SCORE_ID[gameMode];
  const isBest = game.score > 0 && submitScore(id, game.score);
  $('overTag').textContent = (gameMode === 'timed' ? 'HẾT GIỜ' : 'HẾT MẠNG') + (isBest ? ' · KỶ LỤC MỚI!' : '');
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!' : game.score >= 600 ? 'Đao pháp thượng thừa!' : game.score >= 250 ? 'Giỏi lắm!' : 'Thử lại nào, lần sau sẽ tốt hơn!';
  $('ovScore').textContent = fmt(game.score);
  $('ovSliced').textContent = fmt(game.sliced);
  $('ovCombo').textContent = game.bestCombo ? `×${game.bestCombo}` : '–';
  $('ovBest').textContent = fmt(getBest(id));
  $('overHint').textContent = hint;
  setMode('over');
}

function showVersusResult(hint) {
  const w = versusWinner(games);
  $('vsWinner').textContent = w < 0 ? 'Hòa! Hai bên bằng điểm' : `${PLAYER[w].name} thắng!`;
  games.forEach((g, i) => {
    $(`vsrScore${i}`).textContent = fmt(g.score);
    $(`vsrSliced${i}`).textContent = fmt(g.sliced);
    $(`vsrCombo${i}`).textContent = g.bestCombo ? `×${g.bestCombo}` : '–';
    $(`vsrBombs${i}`).textContent = fmt(g.bombs);
    $(`vsCol${i}`).classList.toggle('win', w === i);
  });
  $('vsHint').textContent = hint;
  setMode('overVs');
}

function quitToMenu() { setMode('menu'); }

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hidden', 'show');
  void b.offsetWidth;
  b.classList.add('show');
}

const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function renderHud() {
  const s = Math.ceil(timeLeft(games[0]));
  if (isVersus()) {
    games.forEach((g, i) => $(`vsScore${i}`).textContent = fmt(g.score));
    const w = versusWinner(games);
    $('hudVs').querySelectorAll('.vs-chip').forEach((el, i) => el.classList.toggle('lead', w === i));
    $('vsTime').textContent = clock(s);
    $('vsTime').classList.toggle('warn', s <= 5);
    return;
  }
  const game = games[0];
  $('hudScore').textContent = fmt(game.score);
  if (game.mode === 'timed') {
    $('hudTime').textContent = clock(s);
    $('hudTimeChip').classList.toggle('warn', s <= 5);
  } else {
    $('hudLives').innerHTML = Array.from({ length: CFG.lives }, (_, i) =>
      `<i class="${i < game.lives ? 'on' : ''}" aria-hidden="true"></i>`).join('');
    $('hudLivesChip').setAttribute('aria-label', `Còn ${game.lives} mạng`);
  }
}

/** Effects for one player's game events; that game's coordinates start at offset(i). */
function handleEvents(i) {
  const ox = offset(i);
  const at = (item) => ({ ...item, x: item.x + ox });
  const classic = games[i].mode === 'classic';
  for (const e of drainEvents(games[i])) {
    switch (e.type) {
      case 'slice': renderer.sliceFx(at(e.item), e.angle); audio.sfx('slice'); break;
      case 'combo':
        renderer.pop(e.x + ox, e.y - 40, `Combo ×${e.count}  +${e.bonus}`, { color: '#ffd84a', size: 52 });
        audio.sfx('combo', e.count);
        break;
      case 'bomb':
        renderer.bombFx(at(e.item)); audio.sfx('bomb');
        if (classic) renderer.pop(e.item.x + ox, e.item.y, '−1 mạng', { color: '#ff6b6b' });
        break;
      case 'penalty': renderer.pop(e.x + ox, e.y, `−${e.points}`, { color: '#ff6b6b', size: 56 }); break;
      case 'miss':
        if (classic) { renderer.pop(Math.min(Math.max(e.item.x, 60), halfW() - 60) + ox, 930, '✕', { color: '#ff6b6b', size: 64 }); audio.sfx('miss'); }
        break;
    }
  }
}

// ---------------- blades ----------------

/**
 * One blade movement of a player, in screen-wide field units: cuts in that player's game,
 * or picks a menu target. A blade that strays into the other half finds nothing to cut there.
 */
function bladeMove(player, hand, x0, y0, x1, y1, dt) {
  const fast = dt > 0 && Math.hypot(x1 - x0, y1 - y0) / dt >= CFG.minSliceSpeed;
  if (mode === 'play') {
    const ox = offset(player);
    slash(games[player], hand, x0 - ox, y0, x1 - ox, y1, dt);
    if (fast) audio.sfx('swoosh');
    return;
  }
  if (!fast || !targets.length) return;
  if ((mode === 'over' || mode === 'overVs') && performance.now() / 1000 - overAt < OVER_GRACE) return;
  for (const tg of targets) {
    if (tg.owner !== undefined && tg.owner !== player) continue;
    if (segDist(x0, y0, x1, y1, tg.x, tg.y) <= tg.r + PAD[input]) {
      audio.initAudio();
      renderer.sliceFx({ ...tg, vx: 0, vy: 0 }, Math.atan2(y1 - y0, x1 - x0));
      audio.sfx('slice');
      tg.action();
      return;
    }
  }
}

// Mouse and touch: cut while the button or finger is down. In versus a finger belongs to the half it touched first.
const pointers = new Map(); // pointerId -> { x, y, t, player }
const stage = $('stage');
const trailId = (player, pointerId) => `${player}:p${pointerId}`;
stage.addEventListener('pointerdown', (e) => {
  if (!['ready', 'play', 'over', 'overVs'].includes(mode)) return;
  audio.initAudio();
  stage.setPointerCapture(e.pointerId);
  const p = renderer.toField(e.clientX, e.clientY);
  const player = isVersus() && p.x >= renderer.fieldW / 2 ? 1 : 0;
  pointers.set(e.pointerId, { ...p, t: e.timeStamp / 1000, player });
  renderer.addTrailPoint(trailId(player, e.pointerId), p.x, p.y, performance.now() / 1000);
});
stage.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const evs = e.getCoalescedEvents?.() ?? [e];
  let last = prev;
  for (const ev of evs.length ? evs : [e]) {
    const p = renderer.toField(ev.clientX, ev.clientY);
    const t = ev.timeStamp / 1000;
    const dt = Math.max(t - last.t, 1 / 240);
    bladeMove(prev.player, `${prev.player}:mouse${e.pointerId}`, last.x, last.y, p.x, p.y, dt);
    renderer.addTrailPoint(trailId(prev.player, e.pointerId), p.x, p.y, performance.now() / 1000);
    last = { ...p, t, player: prev.player };
  }
  pointers.set(e.pointerId, last);
});
const pointerEnd = (e) => {
  const p = pointers.get(e.pointerId);
  if (p) {
    renderer.endTrail(trailId(p.player, e.pointerId));
    if (mode === 'play') endHand(games[p.player], `${p.player}:mouse${e.pointerId}`); // lifting the blade ends the swipe
  }
  pointers.delete(e.pointerId);
};
stage.addEventListener('pointerup', pointerEnd);
stage.addEventListener('pointercancel', pointerEnd);

// ---------------- camera ----------------

async function startCamera() {
  input = 'camera';
  audio.initAudio();
  if (camera) { setMode('ready'); return; }
  if (!window.isSecureContext) { showError('Camera chỉ hoạt động khi mở game qua https hoặc localhost.'); return; }
  setMode('loading');
  $('loadingText').textContent = 'Đang mở camera…';
  try {
    const pose = await import('../../shared/pose.js');
    await pose.openCamera(video);
    $('loadingText').textContent = 'Đang tải bộ nhận diện cử động…';
    let landmarker;
    try { landmarker = await pose.createLandmarker({ numPoses: 2 }); } catch (e) { throw Object.assign(e, { code: 'model' }); }
    const stop = pose.trackPose(video, landmarker, onPose);
    camera = { stop };
    lastSeen[0] = lastSeen[1] = performance.now() / 1000;
    if (mode === 'loading') setMode('ready');
  } catch (e) {
    console.warn(e);
    const msg = {
      denied: 'Bạn đã chặn quyền dùng camera. Hãy bấm vào biểu tượng ổ khóa trên thanh địa chỉ, cho phép camera rồi thử lại.',
      unavailable: 'Không tìm thấy camera, hoặc camera đang được ứng dụng khác dùng.',
      unsupported: 'Trình duyệt này không hỗ trợ camera. Hãy thử Chrome, Edge hoặc Safari bản mới.',
      model: 'Không tải được bộ nhận diện cử động. Hãy tải lại trang.',
    }[e.code] ?? 'Đã có lỗi khi mở camera. Hãy thử lại.';
    showError(msg);
  }
}

function showError(text) {
  $('errorText').textContent = text;
  setMode('error');
}

function onPose(poses, tsMs) {
  const t = tsMs / 1000;
  const bodies = isVersus() ? assignPlayers(poses) : [mainBody(poses)];
  bodies.forEach((b, i) => { if (b) { lastSeen[i] = t; visibleSince[i] ||= t; } else visibleSince[i] = 0; });
  if (input !== 'camera') return;
  const aspect = video.videoWidth / video.videoHeight || 4 / 3;
  const now = performance.now() / 1000;
  bodies.forEach((body, i) => {
    for (const m of trackers[i].update(body, t, aspect, renderer.fieldW, 1000)) {
      const id = `${i}:${m.hand}`;
      renderer.addTrailPoint(id, m.x1, m.y1, now);
      bladeMove(i, id, m.x0, m.y0, m.x1, m.y1, m.dt);
    }
  });
  if (!isVersus()) trackers[1].reset();
  updateReadyState();

  // Pause when a player walks out of view, resume shortly after everyone is back.
  const missing = bodies.findIndex((b, i) => !b && t - lastSeen[i] > 1);
  if ((mode === 'play' || mode === 'countdown') && missing >= 0) pause('camera', missing);
  else if (mode === 'paused' && pausedBy === 'camera' && bodies.every((b, i) => b && t - visibleSince[i] > 0.6)) resume();
}

function pause(by, who = 0) {
  if (mode !== 'play' && mode !== 'countdown') return;
  pausedBy = by;
  $('pausedText').textContent = by === 'camera'
    ? (isVersus() ? `Không thấy ${PLAYER[who].name.toLowerCase()}. Hãy quay lại nửa ${who === 0 ? 'trái' : 'phải'} khung hình, game sẽ tự chạy tiếp.` : 'Không thấy bạn. Hãy quay lại trước camera, game sẽ tự chạy tiếp.')
    : 'Bấm vào màn hình hoặc nhấn phím bất kỳ để chơi tiếp.';
  setMode('paused');
}

function resume() {
  if (mode !== 'paused') return;
  pausedBy = null;
  if (isVersus() && games[0].t === 0) { // paused during the countdown: count again
    countdownEnd = performance.now() / 1000 + COUNTDOWN;
    lastCount = 0;
    setMode('countdown');
    return;
  }
  setMode('play');
  banner('Tiếp tục!');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause('hidden'); });
$('paused').addEventListener('click', () => { if (pausedBy === 'hidden') resume(); });

// ---------------- controls ----------------

$('btnP1').addEventListener('click', () => setPlayers(1));
$('btnP2').addEventListener('click', () => setPlayers(2));
$('btnTimed').addEventListener('click', () => setGameMode('timed'));
$('btnClassic').addEventListener('click', () => setGameMode('classic'));
$('btnCamera').addEventListener('click', startCamera);
$('btnPointer').addEventListener('click', () => { input = 'pointer'; audio.initAudio(); setMode('ready'); });
$('btnRetry').addEventListener('click', startCamera);
$('btnErrPointer').addEventListener('click', () => { input = 'pointer'; setMode('ready'); });
$('btnErrMenu').addEventListener('click', quitToMenu);
$('btnAgain').addEventListener('click', startGame);
$('btnMenu').addEventListener('click', quitToMenu);
$('btnVsAgain').addEventListener('click', startGame);
$('btnVsMenu').addEventListener('click', quitToMenu);
$('exitBtn').addEventListener('click', quitToMenu);

function renderMute() {
  const m = audio.isMuted();
  $('muteBtn').setAttribute('aria-pressed', String(m));
  $('muteBtn').innerHTML = m
    ? '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
    : '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
}
$('muteBtn').addEventListener('click', () => { audio.toggleMute(); renderMute(); });

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') { audio.toggleMute(); renderMute(); return; }
  if (mode === 'paused' && pausedBy === 'hidden') { resume(); return; }
  if (e.code === 'Escape') {
    if (mode === 'menu') location.href = HUB_URL;
    else if (mode !== 'loading') quitToMenu();
    return;
  }
  if (mode === 'menu' && (e.code === 'Digit1' || e.code === 'Digit2')) { setPlayers(e.code === 'Digit1' ? 1 : 2); return; }
  if ((e.code === 'Enter' || e.code === 'Space') && ['ready', 'over', 'overVs'].includes(mode) && !e.target.closest('button, a')) {
    e.preventDefault();
    startGame();
  }
});

// ---------------- main loop ----------------

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  const fieldW = renderer.resize();
  const now = nowMs / 1000;

  if (mode === 'countdown') {
    const left = Math.ceil(countdownEnd - now);
    if (left !== lastCount && left > 0) { lastCount = left; banner(String(left)); audio.sfx('tick'); }
    if (now >= countdownEnd) { banner('Chém!'); audio.sfx('start'); setMode('play'); }
  } else if (mode === 'play') {
    const n = Math.ceil(dt / (1 / 120));
    for (let k = 0; k < n && mode === 'play'; k++) {
      games.forEach((g, i) => { setField(g, halfW()); step(g, dt / n); handleEvents(i); });
      if (games.every((g) => g.over)) { endGame(); break; }
    }
    if (mode === 'play') {
      renderHud();
      if (games[0].mode === 'timed') {
        const left = Math.ceil(timeLeft(games[0]));
        if (left <= 5 && left !== lastTick) { lastTick = left; audio.sfx('tick'); }
      }
    }
  } else if (mode === 'menu') {
    setField(demo, fieldW);
    step(demo, dt);
    drainEvents(demo);
    if (demo.over) demo = createGame({ mode: 'timed', seed: Math.random() * 1e9, fieldW });
  }
  renderer.update(dt);
  placeTargets();

  const showVideo = input === 'camera' && camera && mode !== 'menu';
  const playing = ['countdown', 'play', 'paused'].includes(mode);
  renderer.draw({
    video: showVideo ? video : null,
    dim: mode === 'play' ? 0.55 : 0.4,
    groups: mode === 'menu'
      ? [{ x0: 0, x1: fieldW, items: demo.items }]
      : games.map((g, i) => ({ x0: offset(i), x1: offset(i) + halfW(), items: playing ? g.items : [] })),
    divider: isVersus() && mode !== 'menu',
    t: now,
    cursors: showVideo ? trackers.flatMap((tr, i) => tr.points().map((p) => ({ ...p, hand: `${i}:${p.hand}` }))) : [],
    targets: ['ready', 'over', 'overVs'].includes(mode) ? targets : [],
  });
  requestAnimationFrame(frame);
}

renderMute();
setMode('menu');
requestAnimationFrame(frame);
