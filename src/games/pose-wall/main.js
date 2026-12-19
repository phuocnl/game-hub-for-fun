import { createGame, step, drainEvents, wallProgress, readPose, matches, versusWinner, PoseFilter, CFG } from './wall.js';
import { Renderer } from './render.js';
import * as audio from './audio.js';
import { mainBody, assignPlayers, PresenceWatch } from '../../shared/body.js';
import { startPoseCamera, cameraErrorText, LOADING_TEXT } from '../../shared/camera.js';
import { bindMute, showBanner, fmt } from '../../shared/ui.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const $ = (id) => document.getElementById(id);
const GAME_ID = 'pose-wall';
const COUNTDOWN = 3;
const READY_HOLD = 1;       // seconds of "Y" (both arms up) to start or replay with the camera
const OVER_GRACE = 1.5;     // seconds after a game before the camera can start the next one
const Y_POSE = { left: 'up', right: 'up' };
const PLAYER = ['Người chơi 1', 'Người chơi 2'];

const video = $('video');
const renderer = new Renderer($('stage'));
const presence = new PresenceWatch(1);
const filters = [new PoseFilter(), new PoseFilter()];

let mode = 'menu';          // menu | loading | error | ready | countdown | play | paused | over | overVs
let input = 'keys';         // keys | camera
let players = 1;
let games = [];
let camera = null;
let pausedBy = null;
let countdownEnd = 0, lastCount = 0;
let overAt = 0;
const poses = [null, null];                 // steady pose per player
const bodies = [null, null];                // field-unit body points per player, for drawing
const anchors = [null, null];               // smoothed { x, y, sw } per player
const readyHold = [0, 0];                   // seconds each player has held "Y"
const wasMatching = [false, false];
const keyPose = { left: 'down', right: 'down' };
let lastPoseT = 0;

const isVersus = () => players === 2;
const laneW = () => renderer.fieldW / players;
const lane = (i) => ({ x0: i * laneW(), x1: (i + 1) * laneW() });
const defaultAnchor = (i) => ({ x: (i + 0.5) * laneW(), y: 430, sw: Math.min(150, laneW() * 0.16) });

// ---------------- screens ----------------

const SCREENS = ['menu', 'loading', 'error', 'ready', 'paused', 'over', 'overVs'];

function setMode(m) {
  mode = m;
  for (const id of SCREENS) $(id).classList.toggle('hidden', id !== m);
  // a focused button on a screen just hidden would swallow Enter; let keys go to the game
  if (document.activeElement?.closest('.hidden')) document.activeElement.blur();
  const inGame = ['countdown', 'play', 'paused'].includes(m);
  $('hud').classList.toggle('hidden', !inGame || isVersus());
  $('hudVs').classList.toggle('hidden', !inGame || !isVersus());
  $('exitBtn').classList.toggle('hidden', m === 'menu' || m === 'loading' || m === 'error');
  const pads = input === 'keys' && ['ready', 'countdown', 'play'].includes(m);
  $('padLeft').classList.toggle('hidden', !pads);
  $('padRight').classList.toggle('hidden', !pads);
  if (m === 'menu') { renderMenu(); renderer.clearEffects(); }
  if (m === 'ready') setupReady();
}

function renderMenu() {
  $('btnP1').setAttribute('aria-pressed', String(!isVersus()));
  $('btnP2').setAttribute('aria-pressed', String(isVersus()));
  $('btnKeys').classList.toggle('hidden', isVersus());
  $('modeNote').textContent = isVersus()
    ? `Hai người đứng cạnh nhau trước một camera, màn hình chia đôi. Cả hai gặp cùng ${CFG.versusWalls} bức tường giống hệt nhau; ai nhiều điểm hơn sẽ thắng. Chế độ 2 người cần camera.`
    : `Bạn có ${CFG.lives} mạng. Mỗi lần không chui qua được tường là mất 1 mạng. Qua liên tiếp nhiều tường để được cộng thêm điểm.`;
  const best = getBest(GAME_ID);
  $('menuBest').textContent = !isVersus() && best ? `Kỷ lục của bạn: ${fmt(best)} điểm` : '';
}

function setPlayers(n) { players = n; presence.setPlayers(n); renderMenu(); }

function setupReady() {
  readyHold.fill(0);
  if (input === 'camera') {
    $('readyTitle').textContent = isVersus()
      ? 'Mỗi người đứng một nửa khung hình, giơ hai tay lên cao (chữ Y) và giữ 1 giây để báo sẵn sàng!'
      : 'Giơ hai tay lên cao (chữ Y) và giữ 1 giây để bắt đầu!';
  } else {
    $('readyTitle').textContent = 'Nhấn Enter hoặc chạm vào màn hình để bắt đầu';
  }
  updateReadyState();
  renderPads();
}

function updateReadyState() {
  if (mode !== 'ready') return;
  if (input !== 'camera') {
    $('readyState').innerHTML = 'Tay trái: <kbd>W</kbd> lên · <kbd>A</kbd> ngang · <kbd>S</kbd> xuống — Tay phải: <kbd>↑</kbd> lên · <kbd>→</kbd> ngang · <kbd>↓</kbd> xuống';
    return;
  }
  const st = (i) => readyHold[i] >= READY_HOLD ? 'sẵn sàng ✓' : !bodies[i] ? 'chưa thấy' : poses[i] && matches(poses[i], Y_POSE) ? 'giữ yên…' : 'đã thấy, hãy giơ hai tay';
  $('readyState').innerHTML = isVersus()
    ? `<span class="ready-row"><span class="p1">Người chơi 1 (trái): ${st(0)}</span><span class="p2">Người chơi 2 (phải): ${st(1)}</span></span>`
    : !bodies[0] ? 'Chưa thấy bạn. Đứng lùi ra xa để camera thấy đầu, vai và hai tay.' : `Đã thấy bạn: ${st(0)}`;
}

// ---------------- game flow ----------------

function startGame() {
  audio.initAudio();
  const seed = Math.floor(Math.random() * 2 ** 31);
  games = Array.from({ length: players }, () => createGame({ versus: isVersus(), seed }));
  wasMatching.fill(false);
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
  const hint = input === 'camera' ? 'Giơ hai tay lên cao (chữ Y) và giữ 1 giây để chơi lại.' : 'Phím Enter: chơi lại · Esc: về menu';
  if (isVersus()) {
    const w = versusWinner(games);
    $('vsWinner').textContent = w < 0 ? 'Hòa! Hai bên bằng điểm' : `${PLAYER[w]} thắng!`;
    games.forEach((g, i) => {
      $(`vsrScore${i}`).textContent = fmt(g.score);
      $(`vsrPassed${i}`).textContent = `${g.passed} / ${g.walls}`;
      $(`vsrPerfect${i}`).textContent = fmt(g.perfects);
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
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!' : g.passed >= 15 ? 'Dẻo như diễn viên xiếc!' : g.passed >= 6 ? 'Giỏi lắm!' : 'Thử lại nào, lần sau sẽ tốt hơn!';
  $('ovScore').textContent = fmt(g.score);
  $('ovPassed').textContent = fmt(g.passed);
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
    $('vsWalls').textContent = `${Math.min(CFG.versusWalls, Math.max(1, games[0].walls))} / ${CFG.versusWalls}`;
    return;
  }
  const g = games[0];
  $('hudScore').textContent = fmt(g.score);
  $('hudStreak').textContent = fmt(g.streak);
  $('hudLives').innerHTML = Array.from({ length: CFG.lives }, (_, i) => `<i class="${i < g.lives ? 'on' : ''}" aria-hidden="true"></i>`).join('');
  $('hudLivesChip').setAttribute('aria-label', `Còn ${g.lives} mạng`);
}

function handleEvents(i) {
  const a = anchors[i] ?? defaultAnchor(i);
  for (const e of drainEvents(games[i])) {
    switch (e.type) {
      case 'wall': {
        audio.sfx('wall');
        wasMatching[i] = false;
        const p = e.wall.pose;
        const sr = $('srTarget');
        sr.textContent = `${isVersus() ? PLAYER[i] + ', tường' : 'Tường'} mới: ${p.name}. ${p.hint}.`;
        sr.dataset.left = p.left; sr.dataset.right = p.right;
        break;
      }
      case 'pass':
        renderer.wallFx(i, 'pass', e.wall.pose, a);
        renderer.pop(a.x, a.y - a.sw * 2, e.perfect ? `Hoàn hảo! +${e.points}` : `Qua rồi! +${e.points}`, { color: e.perfect ? '#ffd84a' : '#5cf08a' });
        audio.sfx(e.perfect ? 'perfect' : 'pass');
        break;
      case 'fail':
        renderer.wallFx(i, 'fail', e.wall.pose, a);
        renderer.pop(a.x, a.y - a.sw * 2, isVersus() ? 'Ối!' : 'Ối! −1 mạng', { color: '#ff6b6b' });
        audio.sfx('fail');
        break;
    }
  }
}

// ---------------- input: keyboard and arm buttons ----------------

function setArm(side, state) {
  keyPose[side] = state;
  renderPads();
}

function renderPads() {
  document.querySelectorAll('.arm-pad button').forEach((b) => b.setAttribute('aria-pressed', String(keyPose[b.dataset.side] === b.dataset.state)));
}

document.querySelectorAll('.arm-pad button').forEach((b) => b.addEventListener('click', () => { audio.initAudio(); setArm(b.dataset.side, b.dataset.state); }));

const KEYS = {
  KeyW: ['left', 'up'], KeyA: ['left', 'side'], KeyS: ['left', 'down'],
  ArrowUp: ['right', 'up'], ArrowRight: ['right', 'side'], ArrowDown: ['right', 'down'],
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') return; // handled by bindMute
  if (mode === 'paused' && pausedBy === 'hidden') { resume(); return; }
  if (e.code === 'Escape') {
    if (mode === 'menu') location.href = HUB_URL;
    else if (mode !== 'loading') quitToMenu();
    return;
  }
  if (mode === 'menu' && (e.code === 'Digit1' || e.code === 'Digit2')) { setPlayers(e.code === 'Digit1' ? 1 : 2); return; }
  if (input === 'keys' && KEYS[e.code] && ['ready', 'countdown', 'play'].includes(mode)) {
    e.preventDefault();
    setArm(...KEYS[e.code]);
    return;
  }
  if ((e.code === 'Enter' || e.code === 'Space') && ['ready', 'over', 'overVs'].includes(mode) && !e.target.closest('button, a')) {
    e.preventDefault();
    startGame();
  }
});

$('stage').addEventListener('pointerdown', () => { if (mode === 'ready' && input === 'keys') startGame(); });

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

  found.forEach((lm, i) => {
    poses[i] = filters[i].update(lm ? readPose(lm, aspect) : null, t);
    bodies[i] = lm ? renderer.bodyPoints(lm, aspect) : null;
    if (bodies[i]) {
      const b = bodies[i], a = anchors[i];
      const k = a ? 0.3 : 1; // smooth so the hole does not shake with every frame
      anchors[i] = a ? { x: a.x + (b.center.x - a.x) * k, y: a.y + (b.center.y - a.y) * k, sw: a.sw + (b.sw - a.sw) * k } : { ...b.center, sw: b.sw };
    }
    // holding "Y" readies a player (start screen) or asks for a rematch (result screen)
    const canReady = mode === 'ready' || ((mode === 'over' || mode === 'overVs') && performance.now() / 1000 - overAt > OVER_GRACE);
    if (canReady && poses[i] && matches(poses[i], Y_POSE)) readyHold[i] = Math.min(READY_HOLD, readyHold[i] + dt);
    else if (readyHold[i] < READY_HOLD || mode !== 'ready') readyHold[i] = 0;
  });
  for (let i = found.length; i < 2; i++) { poses[i] = null; bodies[i] = null; }
  updateReadyState();

  const needed = found.length;
  if (['ready', 'over', 'overVs'].includes(mode) && readyHold.slice(0, needed).every((h) => h >= READY_HOLD)) { readyHold.fill(0); startGame(); }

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
  countdownEnd = performance.now() / 1000 + COUNTDOWN; // always count in again: walls do not wait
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
$('btnErrKeys').addEventListener('click', () => { input = 'keys'; setPlayers(1); setMode('ready'); });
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
  const current = (i) => input === 'keys' ? { ...keyPose } : poses[i];

  if (mode === 'countdown') {
    const left = Math.ceil(countdownEnd - now);
    if (left !== lastCount && left > 0) { lastCount = left; banner(String(left)); audio.sfx('tick'); }
    if (now >= countdownEnd) { banner('Bắt đầu!'); audio.sfx('go'); setMode('play'); }
  } else if (mode === 'play') {
    games.forEach((g, i) => {
      step(g, dt, current(i));
      const m = !!g.wall && matches(current(i), g.wall.pose);
      if (m && !wasMatching[i]) audio.sfx('match');
      wasMatching[i] = m;
      handleEvents(i);
    });
    renderHud();
    if (games.every((g) => g.over)) endGame();
  }
  renderer.update(dt);

  const showVideo = input === 'camera' && camera && mode !== 'menu';
  const playing = ['countdown', 'play', 'paused'].includes(mode);
  const lanes = Array.from({ length: players }, (_, i) => {
    const g = games[i];
    const wall = playing && g?.wall ? { pose: g.wall.pose, progress: wallProgress(g) } : null;
    const pose = current(i);
    const anchor = input === 'camera' && anchors[i] ? anchors[i] : defaultAnchor(i);
    return {
      index: i, ...lane(i), anchor, wall,
      target: wall?.pose ?? null,
      armOk: wall ? { left: pose?.left === wall.pose.left, right: pose?.right === wall.pose.right } : {},
      body: mode === 'menu' ? null : input === 'keys' ? { kind: 'avatar', pose: keyPose } : { kind: 'camera', pts: bodies[i] },
      ready: input === 'camera' && ['ready', 'over', 'overVs'].includes(mode) && bodies[i] ? readyHold[i] / READY_HOLD : undefined,
    };
  });
  renderer.draw({ video: showVideo ? video : null, lanes, divider: isVersus() && mode !== 'menu', dim: mode === 'play' ? 0.3 : 0.45 });
  requestAnimationFrame(frame);
}

setMode('menu');
requestAnimationFrame(frame);
