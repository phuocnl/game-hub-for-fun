import { createGame, step, drainEvents, multiplier, versusWinner, timeLeft, sackFromBody, approach, CFG } from './catch.js';
import { Renderer } from './render.js';
import * as audio from './audio.js';
import { mainBody, assignPlayers, jointToField, JOINT, PresenceWatch } from '../../shared/body.js';
import { startPoseCamera, cameraErrorText, LOADING_TEXT } from '../../shared/camera.js';
import { bindMute, showBanner, fmt, clock } from '../../shared/ui.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const $ = (id) => document.getElementById(id);
const GAME_ID = 'gift-catch';
const COUNTDOWN = 3;
const READY_HOLD = 0.8;     // seconds with both hands above the head to start or replay with the camera
const OVER_GRACE = 1.5;     // seconds after a game before the camera can start the next one
const KEY_SPEED = 1.5;      // lanes per second when moving the sack with keys
const MAX_SPEED = 2.8;      // lanes per second the sack can follow a body or a finger
const GAIN = [1.8, 1.5];    // how far the sack moves per step of the body, 1 and 2 players
const PLAYER = ['Người chơi 1', 'Người chơi 2'];
const SACK_COLOR = ['#5ee7ff', '#ff9f1c'];

const video = $('video');
const stage = $('stage');
const renderer = new Renderer(stage);
const presence = new PresenceWatch(1);

let mode = 'menu';          // menu | loading | error | ready | countdown | play | paused | over | overVs
let input = 'keys';         // keys (keyboard, mouse, touch) | camera
let players = 1;
let games = [];
let camera = null;
let pausedBy = null;
let countdownEnd = 0, lastCount = 0;
let overAt = 0;
let lastPoseT = 0;
const sacks = [0.5, 0.5];          // where each sack is shown, fraction of the lane
const targets = [0.5, 0.5];        // where each sack is heading
const bodyX = [null, null];        // camera: shoulder centre per player, field units
const handsUp = [false, false];
const headAt = [null, null];
const readyHold = [0, 0];
const held = new Set();            // keys held down

const isVersus = () => players === 2;
const laneW = () => renderer.fieldW / players;
const lane = (i) => ({ x0: i * laneW(), x1: (i + 1) * laneW() });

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
  if (m === 'menu') { renderMenu(); renderer.clearEffects(); }
  if (m === 'ready') setupReady();
}

function renderMenu() {
  $('btnP1').setAttribute('aria-pressed', String(!isVersus()));
  $('btnP2').setAttribute('aria-pressed', String(isVersus()));
  $('modeNote').textContent = isVersus()
    ? `Màn hình chia đôi, quà rơi giống hệt nhau ở hai bên trong ${CFG.versusTime} giây. Để rơi quà thì mất combo, hứng phải than bị trừ ${CFG.coalPenalty} điểm. Ai nhiều điểm hơn sẽ thắng. Bàn phím: người 1 dùng A D, người 2 dùng ← →.`
    : `Bạn có ${CFG.lives} mạng. Để rơi một hộp quà hoặc hứng phải cục than là mất 1 mạng. Quà rơi càng lúc càng nhanh.`;
  const best = getBest(GAME_ID);
  $('menuBest').textContent = !isVersus() && best ? `Kỷ lục của bạn: ${fmt(best)} điểm` : '';
}

function setPlayers(n) { players = n; presence.setPlayers(n); renderMenu(); }

function setupReady() {
  readyHold.fill(0);
  $('readyTitle').textContent = input === 'camera'
    ? (isVersus() ? 'Mỗi người đứng một nửa khung hình, giơ hai tay lên quá đầu và giữ 1 giây để báo sẵn sàng!' : 'Giơ hai tay lên quá đầu và giữ 1 giây để bắt đầu!')
    : 'Nhấn Enter hoặc chạm vào màn hình để bắt đầu';
  updateReadyState();
}

function updateReadyState() {
  if (mode !== 'ready') return;
  if (input !== 'camera') {
    $('readyState').innerHTML = isVersus()
      ? 'Người 1: <kbd>A</kbd> <kbd>D</kbd> · Người 2: <kbd>←</kbd> <kbd>→</kbd> · hoặc mỗi người chạm trên nửa màn hình của mình'
      : 'Di chuyển bao tải: <kbd>←</kbd> <kbd>→</kbd> hoặc <kbd>A</kbd> <kbd>D</kbd>, hoặc kéo chuột / ngón tay';
    return;
  }
  const st = (i) => readyHold[i] >= READY_HOLD ? 'sẵn sàng ✓' : bodyX[i] == null ? 'chưa thấy' : handsUp[i] ? 'giữ yên…' : 'đã thấy, hãy giơ hai tay';
  $('readyState').innerHTML = isVersus()
    ? `<span class="ready-row"><span class="p1">Người chơi 1 (trái): ${st(0)}</span><span class="p2">Người chơi 2 (phải): ${st(1)}</span></span>`
    : bodyX[0] == null ? 'Chưa thấy bạn. Đứng lùi ra xa để camera thấy vai và hai tay.' : `Đã thấy bạn: ${st(0)}`;
}

// ---------------- game flow ----------------

function startGame() {
  audio.initAudio();
  const seed = Math.floor(Math.random() * 2 ** 31);
  games = Array.from({ length: players }, () => createGame({ versus: isVersus(), seed }));
  if (input !== 'camera') { sacks.fill(0.5); targets.fill(0.5); }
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
  const hint = input === 'camera' ? 'Giơ hai tay lên quá đầu và giữ 1 giây để chơi lại.' : 'Phím Enter: chơi lại · Esc: về menu';
  if (isVersus()) {
    const w = versusWinner(games);
    $('vsWinner').textContent = w < 0 ? 'Hòa! Hai bên bằng điểm' : `${PLAYER[w]} thắng!`;
    games.forEach((g, i) => {
      $(`vsrScore${i}`).textContent = fmt(g.score);
      $(`vsrCaught${i}`).textContent = fmt(g.caught);
      $(`vsrMissed${i}`).textContent = fmt(g.missed);
      $(`vsrCoal${i}`).textContent = fmt(g.coal);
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
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!' : g.caught >= 80 ? 'Trợ lý số một của ông già Noel!' : g.caught >= 30 ? 'Giỏi lắm!' : 'Thử lại nào, lần sau sẽ tốt hơn!';
  $('ovScore').textContent = fmt(g.score);
  $('ovCaught').textContent = fmt(g.caught);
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
  $('hudStar').classList.toggle('hidden', !(g.starLeft > 0));
  $('hudStarBar').style.width = `${(g.starLeft / CFG.starTime) * 100}%`;
  $('hudLives').innerHTML = Array.from({ length: CFG.lives }, (_, i) => `<i class="${i < g.lives ? 'on' : ''}" aria-hidden="true"></i>`).join('');
  $('hudLivesChip').setAttribute('aria-label', `Còn ${g.lives} mạng`);
}

function handleEvents(i) {
  const L = lane(i);
  const X = (u) => L.x0 + u * (L.x1 - L.x0);
  for (const e of drainEvents(games[i])) {
    const x = e.item ? X(e.item.u) : 0;
    switch (e.type) {
      case 'catch':
        renderer.sparkle(x, CFG.sackY, e.item.kind === 'big' ? '#7dffa8' : '#ffd84a', e.item.kind === 'big' ? 24 : 12);
        renderer.pop(x, CFG.sackY - 80, `+${e.points}`, { color: games[i].starLeft > 0 ? '#ffd84a' : '#ffffff' });
        audio.sfx(e.item.kind === 'big' ? 'big' : 'catch', e.streak);
        if (e.streak > 0 && e.streak % CFG.comboStep === 0 && multiplier(e.streak) <= CFG.comboMax) banner(`Combo ×${multiplier(e.streak)}!`);
        break;
      case 'coal':
        renderer.sparkle(x, CFG.sackY, '#444', 18);
        renderer.pop(x, CFG.sackY - 80, isVersus() ? `Than! −${e.lost}` : 'Than! −1 mạng', { color: '#ff6b6b' });
        audio.sfx('coal');
        break;
      case 'miss':
        renderer.sparkle(x, 980, '#ffffff', 10);
        renderer.pop(x, 900, isVersus() ? 'Rơi mất!' : 'Rơi mất! −1 mạng', { color: '#ff6b6b', size: 42 });
        audio.sfx('miss');
        break;
      case 'star':
        renderer.sparkle(x, CFG.sackY, '#ffd84a', 30);
        if (!isVersus()) banner('★ Điểm ×2!');
        else renderer.pop(x, CFG.sackY - 100, '★ ×2!', { color: '#ffd84a' });
        audio.sfx('star');
        break;
      case 'heart':
        renderer.sparkle(x, CFG.sackY, '#ff4d6d', 20);
        renderer.pop(x, CFG.sackY - 80, '+1 mạng', { color: '#ff8fa3' });
        audio.sfx('heart');
        break;
    }
  }
}

// ---------------- input: keyboard, mouse and touch ----------------

/** Keys moving each player's sack: [left keys, right keys]. One player may use either set. */
const MOVE_KEYS = () => isVersus()
  ? [[['KeyA'], ['KeyD']], [['ArrowLeft'], ['ArrowRight']]]
  : [[['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']]];

function keyDirection(i) {
  const [l, r] = MOVE_KEYS()[i];
  return (r.some((k) => held.has(k)) ? 1 : 0) - (l.some((k) => held.has(k)) ? 1 : 0);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') return; // handled by bindMute
  if (mode === 'paused' && pausedBy === 'hidden') { resume(); return; }
  if (e.code === 'Escape') {
    if (mode === 'menu') location.href = HUB_URL;
    else if (mode !== 'loading') quitToMenu();
    return;
  }
  if (mode === 'menu' && (e.code === 'Digit1' || e.code === 'Digit2')) { setPlayers(e.code === 'Digit1' ? 1 : 2); return; }
  if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(e.code) && mode !== 'menu') { e.preventDefault(); held.add(e.code); return; }
  if ((e.code === 'Enter' || e.code === 'Space') && ['ready', 'over', 'overVs'].includes(mode) && !e.target.closest('button, a')) {
    e.preventDefault();
    startGame();
  }
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => held.clear());

const pointers = new Map(); // pointerId -> player
function pointTo(e) {
  const r = stage.getBoundingClientRect();
  const fx = ((e.clientX - r.left) / r.height) * 1000;
  const i = isVersus() && fx >= renderer.fieldW / 2 ? 1 : 0;
  const L = lane(i);
  targets[i] = Math.max(0, Math.min(1, (fx - L.x0) / (L.x1 - L.x0)));
  return i;
}
stage.addEventListener('pointerdown', (e) => {
  audio.initAudio();
  if (input !== 'keys') return;
  if (mode === 'ready') { startGame(); return; }
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, pointTo(e));
});
stage.addEventListener('pointermove', (e) => {
  if (input !== 'keys') return;
  if (pointers.has(e.pointerId) || (e.pointerType === 'mouse' && !isVersus())) pointTo(e);
});
const pointerEnd = (e) => pointers.delete(e.pointerId);
stage.addEventListener('pointerup', pointerEnd);
stage.addEventListener('pointercancel', pointerEnd);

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
  const P = (lm, i) => jointToField(lm, i, aspect, W, 1000);

  found.forEach((lm, i) => {
    const a = lm && P(lm, JOINT.leftShoulder), b = lm && P(lm, JOINT.rightShoulder);
    bodyX[i] = a && b ? (a.x + b.x) / 2 : null;
    if (bodyX[i] != null) {
      const L = lane(i);
      targets[i] = sackFromBody(bodyX[i], L.x0, L.x1, GAIN[players - 1]);
    }
    // both wrists above the nose: hands up
    const nose = lm && P(lm, JOINT.nose), wl = lm && P(lm, JOINT.leftWrist), wr = lm && P(lm, JOINT.rightWrist);
    handsUp[i] = !!(nose && wl && wr && wl.y < nose.y && wr.y < nose.y);
    headAt[i] = nose ? { x: nose.x, y: Math.max(70, nose.y - 150) } : null;

    const canReady = mode === 'ready' || ((mode === 'over' || mode === 'overVs') && performance.now() / 1000 - overAt > OVER_GRACE);
    if (canReady && handsUp[i]) readyHold[i] = Math.min(READY_HOLD, readyHold[i] + dt);
    else if (readyHold[i] < READY_HOLD || mode !== 'ready') readyHold[i] = 0;
  });
  for (let i = found.length; i < 2; i++) { bodyX[i] = null; handsUp[i] = false; headAt[i] = null; }
  updateReadyState();

  if (['ready', 'over', 'overVs'].includes(mode) && readyHold.slice(0, found.length).every((h) => h >= READY_HOLD)) { readyHold.fill(0); startGame(); }

  const missing = presence.missing(t);
  if ((mode === 'play' || mode === 'countdown') && missing >= 0) pause('camera', missing);
  else if (mode === 'paused' && pausedBy === 'camera' && presence.allBack(t)) resume();
}

function pause(by, who = 0) {
  if (mode !== 'play' && mode !== 'countdown') return;
  pausedBy = by;
  held.clear();
  $('pausedText').textContent = by === 'camera'
    ? (isVersus() ? `Không thấy ${PLAYER[who].toLowerCase()}. Hãy quay lại nửa ${who === 0 ? 'trái' : 'phải'} khung hình, game sẽ tự chạy tiếp.` : 'Không thấy bạn. Hãy quay lại trước camera, game sẽ tự chạy tiếp.')
    : 'Bấm vào màn hình hoặc nhấn phím bất kỳ để chơi tiếp.';
  setMode('paused');
}

function resume() {
  if (mode !== 'paused') return;
  pausedBy = null;
  countdownEnd = performance.now() / 1000 + COUNTDOWN;
  lastCount = 0;
  setMode('countdown');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) pause('hidden'); });
$('paused').addEventListener('click', () => { if (pausedBy === 'hidden') resume(); });

// ---------------- buttons ----------------

$('btnP1').addEventListener('click', () => setPlayers(1));
$('btnP2').addEventListener('click', () => setPlayers(2));
$('btnCamera').addEventListener('click', startCamera);
$('btnKeys').addEventListener('click', () => { input = 'keys'; audio.initAudio(); setMode('ready'); });
$('btnRetry').addEventListener('click', startCamera);
$('btnErrKeys').addEventListener('click', () => { input = 'keys'; setMode('ready'); });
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
  const active = ['ready', 'countdown', 'play'].includes(mode);

  // move the sacks: keys push the target, then the sack follows it at a human speed
  for (let i = 0; i < players; i++) {
    if (input === 'keys' && active) {
      const d = keyDirection(i);
      if (d) targets[i] = Math.max(0, Math.min(1, sacks[i] + d * KEY_SPEED * dt * 1.5));
    }
    const speed = input === 'keys' && keyDirection(i) ? KEY_SPEED : MAX_SPEED;
    sacks[i] = approach(sacks[i], targets[i], speed, dt);
  }

  if (mode === 'countdown') {
    const left = Math.ceil(countdownEnd - now);
    if (left !== lastCount && left > 0) { lastCount = left; banner(String(left)); audio.sfx('tick'); }
    if (now >= countdownEnd) { banner('Bắt đầu!'); audio.sfx('go'); setMode('play'); }
  } else if (mode === 'play') {
    games.forEach((g, i) => {
      step(g, dt, sacks[i]);
      sacks[i] = g.sack; // the game keeps the sack inside the lane
      handleEvents(i);
    });
    renderHud();
    if (games.every((g) => g.over)) endGame();
  }
  renderer.update(dt);

  const showVideo = input === 'camera' && camera && mode !== 'menu';
  const playing = ['countdown', 'play', 'paused'].includes(mode);
  const readyShown = input === 'camera' && (mode === 'ready' || ((mode === 'over' || mode === 'overVs') && now - overAt > OVER_GRACE));
  const lanes = Array.from({ length: players }, (_, i) => {
    const g = games[i];
    return {
      index: i, ...lane(i),
      sack: mode === 'menu' ? null : sacks[i],
      items: playing && g ? g.items : [],
      star: playing && g ? g.starLeft : 0,
      color: isVersus() ? SACK_COLOR[i] : '#ffd84a',
      ready: readyShown && headAt[i] ? readyHold[i] / READY_HOLD : undefined,
      readyAt: headAt[i],
    };
  });
  renderer.draw({ video: showVideo ? video : null, lanes, divider: isVersus() && mode !== 'menu', dim: mode === 'play' ? 0.35 : 0.5 });
  requestAnimationFrame(frame);
}

setMode('menu');
requestAnimationFrame(frame);
