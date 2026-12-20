import { createGame, step, drainEvents, ballProgress, multiplier, versusWinner, timeLeft, toBody, toField, CFG } from './snow.js';
import { Renderer, START_SPOTS } from './render.js';
import * as audio from './audio.js';
import { mainBody, assignPlayers, jointToField, HandTracker, PresenceWatch } from '../../shared/body.js';
import { startPoseCamera, cameraErrorText, LOADING_TEXT } from '../../shared/camera.js';
import { bindMute, showBanner, fmt, clock } from '../../shared/ui.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const $ = (id) => document.getElementById(id);
const GAME_ID = 'snow-guard';
const COUNTDOWN = 3;
const READY_HOLD = 0.6;     // seconds both hands must stay on the start snowballs
const START_REACH = 0.9;    // shoulder widths
const OVER_GRACE = 1.5;     // seconds after a game before the camera can start the next one
const PLAYER = ['Người chơi 1', 'Người chơi 2'];
const handColor = (player, j) => isVersus() ? (player ? '#ff9f1c' : '#5ee7ff') : (j ? '#ffd84a' : '#5ee7ff');

const video = $('video');
const stage = $('stage');
const renderer = new Renderer(stage);
const presence = new PresenceWatch(1);
const trackers = [new HandTracker({ smoothing: 0.7 }), new HandTracker({ smoothing: 0.7 })];

let mode = 'menu';          // menu | loading | error | ready | countdown | play | paused | over | overVs
let input = 'pointer';      // pointer | camera
let players = 1;
let games = [];
let camera = null;
let pausedBy = null;
let countdownEnd = 0, lastCount = 0;
let overAt = 0;
let lastPoseT = 0;
const anchors = [null, null];      // smoothed { x, y, sw } per player, from the camera
const camHands = [[], []];         // field-unit hand points per player, from the camera
const readyHold = [0, 0];
const pointers = new Map();        // pointerId -> { x, y, touch }

const isVersus = () => players === 2;
const laneW = () => renderer.fieldW / players;
const lane = (i) => ({ x0: i * laneW(), x1: (i + 1) * laneW() });
const defaultAnchor = (i) => ({ x: (i + 0.5) * laneW(), y: 470, sw: Math.min(170, laneW() * 0.14) });
const anchorOf = (i) => (input === 'camera' && anchors[i]) || defaultAnchor(i);

/** Hand points (field units) of player i: the camera's, or the mouse / fingers in their half. */
function handsOf(i) {
  if (input === 'camera') return camHands[i];
  const { x0, x1 } = lane(i);
  return [...pointers.values()].filter((p) => p.x >= x0 && p.x < x1);
}

// ---------------- screens ----------------

const SCREENS = ['menu', 'loading', 'error', 'ready', 'paused', 'over', 'overVs'];

function setMode(m) {
  mode = m;
  for (const id of SCREENS) $(id).classList.toggle('hidden', id !== m);
  if (document.activeElement?.closest('.hidden')) document.activeElement.blur();
  const inGame = ['countdown', 'play', 'paused'].includes(m);
  $('hud').classList.toggle('hidden', !inGame || isVersus());
  $('hudVs').classList.toggle('hidden', !inGame || !isVersus());
  $('exitBtn').classList.toggle('hidden', m === 'menu' || m === 'loading' || m === 'error');
  stage.style.cursor = input === 'pointer' && m !== 'menu' ? 'none' : 'default';
  if (m === 'menu') { renderMenu(); renderer.clearEffects(); }
  if (m === 'ready') setupReady();
}

function renderMenu() {
  $('btnP1').setAttribute('aria-pressed', String(!isVersus()));
  $('btnP2').setAttribute('aria-pressed', String(isVersus()));
  $('modeNote').textContent = isVersus()
    ? `Màn hình chia đôi, hai người gặp cùng những quả bóng giống hệt nhau trong ${CFG.versusTime} giây. Bị trúng không mất mạng nhưng mất combo. Ai nhiều điểm hơn sẽ thắng. Chơi bằng camera, hoặc mỗi người chạm trên nửa màn hình cảm ứng của mình.`
    : `Bạn có ${CFG.lives} mạng. Mỗi lần bị bóng trúng người hoặc chạm vào cầu băng là mất 1 mạng. Bóng bay tới càng lúc càng nhanh.`;
  const best = getBest(GAME_ID);
  $('menuBest').textContent = !isVersus() && best ? `Kỷ lục của bạn: ${fmt(best)} điểm` : '';
}

function setPlayers(n) { players = n; presence.setPlayers(n); renderMenu(); }

function setupReady() {
  readyHold.fill(0);
  $('readyTitle').textContent = input === 'camera'
    ? (isVersus() ? 'Mỗi người đứng một nửa khung hình, đưa hai tay chạm hai quả bóng trên vai và giữ yên để báo sẵn sàng!' : 'Đưa hai tay chạm hai quả bóng tuyết trên vai và giữ yên để bắt đầu!')
    : 'Nhấn Enter hoặc chạm vào màn hình để bắt đầu';
  updateReadyState();
}

function updateReadyState() {
  if (mode !== 'ready') return;
  if (input !== 'camera') {
    $('readyState').textContent = isVersus()
      ? 'Mỗi người đặt ngón tay trên nửa màn hình của mình. Găng tay đi theo ngón tay.'
      : 'Găng tay đi theo con trỏ chuột hoặc ngón tay. Đưa găng vào vòng tròn đích đúng lúc bóng tới.';
    return;
  }
  const st = (i) => readyHold[i] >= READY_HOLD ? 'sẵn sàng ✓' : !anchors[i] ? 'chưa thấy' : startNear(i).every(Boolean) ? 'giữ yên…' : 'đã thấy, đưa hai tay lên';
  $('readyState').innerHTML = isVersus()
    ? `<span class="ready-row"><span class="p1">Người chơi 1 (trái): ${st(0)}</span><span class="p2">Người chơi 2 (phải): ${st(1)}</span></span>`
    : !anchors[0] ? 'Chưa thấy bạn. Đứng lùi ra xa để camera thấy đầu, vai và hai tay.' : `Đã thấy bạn: ${st(0)}`;
}

/** Whether each start snowball has a hand on it, for player i. */
function startNear(i) {
  const hands = toBody(handsOf(i), anchorOf(i));
  return START_SPOTS.map((s) => hands.some((h) => Math.hypot(h.u - s.u, h.v - s.v) <= START_REACH));
}

// ---------------- game flow ----------------

function startGame() {
  audio.initAudio();
  const seed = Math.floor(Math.random() * 2 ** 31);
  games = Array.from({ length: players }, () => createGame({ versus: isVersus(), seed, oneHand: input === 'pointer' }));
  renderer.clearEffects();
  presence.setPlayers(players, performance.now() / 1000);
  renderHud();
  countdownEnd = performance.now() / 1000 + COUNTDOWN;
  lastCount = 0;
  setMode('countdown');
}

function endGame() {
  audio.sfx('over');
  overAt = performance.now() / 1000;
  readyHold.fill(0);
  const hint = input === 'camera' ? 'Đưa hai tay chạm hai quả bóng trên vai để chơi lại.' : 'Phím Enter: chơi lại · Esc: về menu';
  if (isVersus()) {
    const w = versusWinner(games);
    $('vsWinner').textContent = w < 0 ? 'Hòa! Hai bên bằng điểm' : `${PLAYER[w]} thắng!`;
    games.forEach((g, i) => {
      $(`vsrScore${i}`).textContent = fmt(g.score);
      $(`vsrBlocked${i}`).textContent = fmt(g.blocked);
      $(`vsrHits${i}`).textContent = fmt(g.hits);
      $(`vsrGifts${i}`).textContent = fmt(g.gifts);
      $(`vsrStreak${i}`).textContent = fmt(g.bestStreak);
      $(`vsCol${i}`).classList.toggle('win', w === i);
    });
    $('vsHint').textContent = hint;
    setMode('overVs');
    return;
  }
  const g = games[0];
  const isBest = g.score > 0 && submitScore(GAME_ID, g.score);
  $('overTag').textContent = 'HẾT MẠNG' + (isBest ? ' · KỶ LỤC MỚI!' : '');
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!' : g.blocked >= 60 ? 'Thủ môn tuyết số một!' : g.blocked >= 25 ? 'Giỏi lắm!' : 'Thử lại nào, lần sau sẽ tốt hơn!';
  $('ovScore').textContent = fmt(g.score);
  $('ovBlocked').textContent = fmt(g.blocked);
  $('ovStreak').textContent = fmt(g.bestStreak);
  $('ovBest').textContent = fmt(getBest(GAME_ID));
  $('overHint').textContent = hint;
  setMode('over');
}

const banner = (text) => showBanner($('banner'), text);
const quitToMenu = () => setMode('menu');

function renderHud() {
  if (isVersus()) {
    games.forEach((g, i) => { $(`vsScore${i}`).textContent = fmt(g.score); });
    const w = versusWinner(games);
    $('hudVs').querySelectorAll('.vs-chip').forEach((el, i) => el.classList.toggle('lead', w === i));
    const left = Math.ceil(timeLeft(games[0]));
    $('vsTime').textContent = clock(left);
    $('vsTime').classList.toggle('warn', left <= 10);
    return;
  }
  const g = games[0];
  $('hudScore').textContent = fmt(g.score);
  $('hudCombo').textContent = `×${multiplier(g.streak)}` + (g.streak ? ` · ${g.streak}` : '');
  $('hudLives').innerHTML = Array.from({ length: CFG.lives }, (_, i) => `<i class="${i < g.lives ? 'on' : ''}" aria-hidden="true"></i>`).join('');
  $('hudLivesChip').setAttribute('aria-label', `Còn ${g.lives} mạng`);
}

function handleEvents(i) {
  const a = anchorOf(i);
  for (const e of drainEvents(games[i])) {
    const at = e.ball ? toField(e.ball, a) : null;
    switch (e.type) {
      case 'throw': audio.sfx('throw'); break;
      case 'block':
        renderer.burst(at.x, at.y, e.ball.kind, a.sw);
        renderer.pop(at.x, at.y - a.sw * 0.5, `+${e.points}`, { color: e.ball.kind === 'big' ? '#7dffa8' : '#ffffff' });
        audio.sfx(e.ball.kind === 'big' ? 'big' : 'block', e.streak % 12);
        if (e.streak > 0 && e.streak % CFG.comboStep === 0 && multiplier(e.streak) <= CFG.comboMax) banner(`Combo ×${multiplier(e.streak)}!`);
        break;
      case 'catch':
        renderer.burst(at.x, at.y, 'gift', a.sw);
        renderer.pop(at.x, at.y - a.sw * 0.5, `Quà! +${e.points}`, { color: '#ffd84a' });
        audio.sfx('catch');
        break;
      case 'hit':
        renderer.burst(at.x, at.y, e.ball.kind, a.sw);
        renderer.hitFlash(i);
        renderer.pop(a.x, a.y - a.sw * 1.4, isVersus() ? 'Trúng rồi!' : 'Trúng rồi! −1 mạng', { color: '#ff6b6b' });
        audio.sfx('hit');
        break;
      case 'hurt':
        renderer.burst(at.x, at.y, 'ice', a.sw);
        renderer.hitFlash(i, 'rgba(255, 90, 110, 0.45)');
        renderer.pop(at.x, at.y - a.sw * 0.5, isVersus() ? 'Ui, băng!' : 'Ui, băng! −1 mạng', { color: '#ff6b6b' });
        audio.sfx('hurt');
        break;
      case 'dodge':
        renderer.pop(at.x, at.y, 'Né!', { color: '#9fe6ff', size: 40 });
        audio.sfx('dodge');
        break;
    }
  }
}

// ---------------- input: mouse and touch ----------------

function fieldPoint(e) {
  const r = stage.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.height) * 1000, y: ((e.clientY - r.top) / r.height) * 1000 };
}

stage.addEventListener('pointerdown', (e) => {
  audio.initAudio();
  const touch = e.pointerType !== 'mouse';
  if (touch) stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { ...fieldPoint(e), touch });
  if (input === 'pointer' && mode === 'ready') startGame();
});
stage.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (e.pointerType === 'mouse' || p) pointers.set(e.pointerId, { ...fieldPoint(e), touch: e.pointerType !== 'mouse' });
});
const pointerEnd = (e) => { if (e.pointerType !== 'mouse') pointers.delete(e.pointerId); };
stage.addEventListener('pointerup', pointerEnd);
stage.addEventListener('pointercancel', pointerEnd);
stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pointers.delete(e.pointerId); });

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') return; // handled by bindMute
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

// ---------------- camera ----------------

async function startCamera() {
  input = 'camera';
  audio.initAudio();
  if (camera) { setMode('ready'); return; }
  setMode('loading');
  try {
    camera = await startPoseCamera({
      video, numPoses: 2, onPose,
      onStep: (s) => { $('loadingText').textContent = LOADING_TEXT[s]; },
    });
    if (mode === 'loading') setMode('ready');
  } catch (e) {
    console.warn(e);
    $('errorText').textContent = cameraErrorText(e);
    setMode('error');
  }
}

function onPose(raw, tsMs) {
  const t = tsMs / 1000;
  const dt = lastPoseT ? Math.min(0.2, t - lastPoseT) : 0;
  lastPoseT = t;
  const found = isVersus() ? assignPlayers(raw) : [mainBody(raw)];
  if (presence.players !== found.length) presence.setPlayers(found.length, t);
  presence.update(found, t);
  if (input !== 'camera') return;
  const aspect = video.videoWidth / video.videoHeight || 4 / 3;
  const W = renderer.fieldW;

  found.forEach((lm, i) => {
    trackers[i].update(lm, t, aspect, W, 1000);
    camHands[i] = trackers[i].points();
    const a = lm && jointToField(lm, 11, aspect, W, 1000), b = lm && jointToField(lm, 12, aspect, W, 1000);
    if (a && b) {
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, sw: Math.max(40, Math.abs(a.x - b.x)) };
      const o = anchors[i], k = o ? 0.35 : 1; // smooth so the spots do not shake with every frame
      anchors[i] = o ? { x: o.x + (c.x - o.x) * k, y: o.y + (c.y - o.y) * k, sw: o.sw + (c.sw - o.sw) * k } : c;
    } else if (!lm) anchors[i] = null;

    const canReady = mode === 'ready' || ((mode === 'over' || mode === 'overVs') && performance.now() / 1000 - overAt > OVER_GRACE);
    if (canReady && anchors[i] && startNear(i).every(Boolean)) readyHold[i] = Math.min(READY_HOLD, readyHold[i] + dt);
    else if (readyHold[i] < READY_HOLD || mode !== 'ready') readyHold[i] = 0;
  });
  for (let i = found.length; i < 2; i++) { camHands[i] = []; anchors[i] = null; trackers[i].reset(); }
  updateReadyState();

  if (['ready', 'over', 'overVs'].includes(mode) && readyHold.slice(0, found.length).every((h) => h >= READY_HOLD)) { readyHold.fill(0); startGame(); }

  const missing = presence.missing(t);
  if ((mode === 'play' || mode === 'countdown') && missing >= 0) pause('camera', missing);
  else if (mode === 'paused' && pausedBy === 'camera' && presence.allBack(t)) resume();
}

function pause(by, who = 0) {
  if (mode !== 'play' && mode !== 'countdown') return;
  pausedBy = by;
  $('pausedText').textContent = by === 'camera'
    ? (isVersus() ? `Không thấy ${PLAYER[who].toLowerCase()}. Hãy quay lại nửa ${who === 0 ? 'trái' : 'phải'} khung hình, game sẽ tự chạy tiếp.` : 'Không thấy bạn. Hãy quay lại trước camera, game sẽ tự chạy tiếp.')
    : 'Bấm vào màn hình hoặc nhấn phím bất kỳ để chơi tiếp.';
  setMode('paused');
}

function resume() {
  if (mode !== 'paused') return;
  pausedBy = null;
  countdownEnd = performance.now() / 1000 + COUNTDOWN; // count in again: balls in the air do not wait
  lastCount = 0;
  setMode('countdown');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause('hidden'); });
$('paused').addEventListener('click', () => { if (pausedBy === 'hidden') resume(); });

// ---------------- buttons ----------------

$('btnP1').addEventListener('click', () => setPlayers(1));
$('btnP2').addEventListener('click', () => setPlayers(2));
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
bindMute($('muteBtn'), audio.synth);

// ---------------- main loop ----------------

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  renderer.resize();
  const now = nowMs / 1000;

  if (mode === 'countdown') {
    const left = Math.ceil(countdownEnd - now);
    if (left !== lastCount && left > 0) { lastCount = left; banner(String(left)); audio.sfx('tick'); }
    if (now >= countdownEnd) { banner('Bắt đầu!'); audio.sfx('go'); setMode('play'); }
  } else if (mode === 'play') {
    games.forEach((g, i) => {
      step(g, dt, toBody(handsOf(i), anchorOf(i)));
      handleEvents(i);
    });
    renderHud();
    if (games.every((g) => g.over)) endGame();
  }
  renderer.update(dt);

  const showVideo = input === 'camera' && camera && mode !== 'menu';
  const playing = ['countdown', 'play', 'paused'].includes(mode);
  const startShown = input === 'camera' && (mode === 'ready' || ((mode === 'over' || mode === 'overVs') && now - overAt > OVER_GRACE));
  const lanes = Array.from({ length: players }, (_, i) => {
    const g = games[i];
    const anchor = anchorOf(i);
    const seen = input !== 'camera' || anchors[i];
    return {
      index: i, ...lane(i), anchor,
      avatar: input === 'pointer' && mode !== 'menu',
      balls: playing && g ? g.balls.map((b) => ({ kind: b.kind, u: b.u, v: b.v, p: ballProgress(g, b) })) : [],
      hands: mode === 'menu' ? [] : handsOf(i).map((h, j) => ({ x: h.x, y: h.y, color: handColor(i, j) })),
      start: startShown && seen ? { progress: readyHold[i] / READY_HOLD, near: startNear(i) } : null,
    };
  });
  renderer.draw({ video: showVideo ? video : null, lanes, divider: isVersus() && mode !== 'menu', dim: mode === 'play' ? 0.3 : 0.45 });
  requestAnimationFrame(frame);
}

setMode('menu');
requestAnimationFrame(frame);
