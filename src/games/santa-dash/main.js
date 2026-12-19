import * as THREE from 'three';
import { World } from './world.js';
import { createGame, step, jump, setDuck, setLane, moveLane, score, nextObstacle, drainEvents, runSpeed, timeLeft, multiplier, CFG } from './game.js';
import { JumpDetector, assignPoses } from './jump.js';
import * as audio from './audio.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const GAME_ID = 'santa-dash';
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.floor(n).toLocaleString('vi-VN');

const world = new World($('game'));
Object.assign(window, { renderer: world.renderer, scene: world.scene }); // smoke checks / console

const dets = [new JumpDetector(), new JumpDetector()];
const det = dets[0];
let mode = 'menu';            // menu | loading | error | calib | countdown | play | over | overVs
let input = 'keyboard';       // keyboard | camera
let players = 1;              // 1 = solo run, 2 = split-screen race
let games = [createGame({ spawn: false })];
let game = games[0];
let cam = null;               // { pose, landmarker, stop }
let lastDets = [null, null];
let lastDet = null;
let lastLandmarks = null;
let ready = [false, false];   // 2 players: each jumped once after calibrating
let calibDone = [false, false];
let lastSecond = 0;
// Duck is held while any source says so: a key, a crouch in front of the camera, or a finger
// swiped down and kept on the screen.
const duckIn = [0, 1].map(() => ({ key: false, cam: false, touch: false }));
const wantsDuck = (i) => duckIn[i].key || duckIn[i].cam || duckIn[i].touch;
function applyDuck(i) {
  const g = games[i];
  if (g) setDuck(g, mode === 'play' && !paused && wantsDuck(i));
}
const NAMES = ['Ông già Noel', 'Yêu tinh'];
const SHORT = ['Noel', 'Yêu tinh'];
let countdownEnd = 0;
let lastCountShown = 0;
let overAt = 0;
let paused = false;
let resumeAt = 0;
let best = getBest(GAME_ID);

// ---------------- screens ----------------

const SCREENS = ['menu', 'loading', 'error', 'calib', 'over', 'overVs'];

function setMode(m) {
  mode = m;
  // Drop focus from buttons on the screen we leave, so Space goes to the game, not a stale button.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== m);
  const inRun = m === 'countdown' || m === 'play';
  const vs = players === 2 && m !== 'menu';
  document.body.classList.toggle('vs', vs);
  $('hud').classList.toggle('hidden', vs || !(inRun || m === 'over'));
  $('speed').classList.toggle('hidden', vs || !inRun);
  $('hudVs').classList.toggle('hidden', !(vs && (inRun || m === 'overVs')));
  $('vsDivider').classList.toggle('hidden', !(vs && (inRun || m === 'overVs')));
  $('vsLead').classList.toggle('hidden', !(vs && m === 'play'));
  const pip = $('pip');
  pip.classList.toggle('hidden', !(input === 'camera' && cam && ['calib', 'countdown', 'play', 'over', 'overVs'].includes(m)));
  pip.classList.toggle('big', m === 'calib');
  document.body.classList.toggle('with-pip', !pip.classList.contains('hidden'));
  world.menuTarget = m === 'menu' ? 1 : 0;
  if (m !== 'play') { $('banner').classList.add('hidden'); $('banner2').classList.add('hidden'); hideToast(); }
  if (m !== 'countdown') $('countdown').classList.add('hidden');
  if (m === 'menu') {
    games = [createGame({ spawn: false })];
    game = games[0];
    world.setPlayers(1);
    renderPlayersChoice();
  }
}

function setPlayers(n) {
  players = n;
  if (mode === 'menu') renderPlayersChoice();
}

function renderPlayersChoice() {
  $('btnP1').setAttribute('aria-pressed', String(players === 1));
  $('btnP2').setAttribute('aria-pressed', String(players === 2));
  if (players === 1) {
    document.querySelector('.lead').textContent = 'Bạn nhảy thật, ông già Noel nhảy theo. Vượt người tuyết, nhặt quà, chạy xa nhất có thể!';
    $('menuHint').innerHTML = 'Bàn phím: <kbd>Space</kbd> / <kbd>↑</kbd> nhảy · giữ <kbd>↓</kbd> ngồi · <kbd>←</kbd> <kbd>→</kbd> đổi làn · cảm ứng: chạm để nhảy, vuốt xuống để ngồi, vuốt ngang để đổi làn';
    $('menuBest').textContent = best ? `Kỷ lục của bạn: ${fmt(best)} điểm` : '';
  } else {
    document.querySelector('.lead').textContent = `Hai người đứng cạnh nhau trước một camera: bên trái là ông già Noel, bên phải là yêu tinh. Sau ${CFG.versusTime} giây, ai nhiều điểm hơn sẽ thắng!`;
    $('menuHint').innerHTML = 'Bàn phím: người 1 <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> · người 2 <kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> · cảm ứng: mỗi người dùng nửa màn hình của mình';
    $('menuBest').textContent = '';
  }
}

function toast(text) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); }
function hideToast() { $('toast').classList.add('hidden'); }

function renderMute() {
  const m = audio.isMuted();
  $('muteBtn').innerHTML = m
    ? '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
    : '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
}

// ---------------- camera flow ----------------

const ERRORS = {
  denied: 'Bạn đã chặn quyền dùng camera. Bấm vào biểu tượng camera trên thanh địa chỉ để cho phép, rồi bấm “Thử lại”.',
  unsupported: 'Trình duyệt này không mở được camera. Hãy dùng Chrome hoặc Edge bản mới, và mở game qua https hoặc localhost.',
  unavailable: 'Không tìm thấy camera, hoặc camera đang được ứng dụng khác sử dụng.',
  model: 'Không tải được bộ nhận diện cơ thể. Hãy kiểm tra kết nối rồi thử lại.',
};

async function startCamera() {
  audio.initAudio();
  input = 'camera';
  setMode('loading');
  $('loadingText').textContent = 'Đang mở camera…';
  try {
    if (!cam) {
      const pose = await import('../../shared/pose.js');
      await pose.openCamera($('video'));
      $('loadingText').textContent = 'Đang tải bộ nhận diện cơ thể…';
      let landmarker;
      try { landmarker = await pose.createLandmarker(); } catch (e) { throw Object.assign(e, { code: 'model' }); }
      cam = { pose, landmarker };
      cam.stop = pose.trackPose($('video'), landmarker, onPose);
    }
    startCalibration();
  } catch (e) {
    console.error(e);
    $('errorText').textContent = ERRORS[e.code] || ERRORS.unavailable;
    setMode('error');
  }
}

function startCalibration() {
  for (const d of dets) d.reset();
  ready = [false, false];
  calibDone = [false, false];
  calibAnnounced = false;
  const two = players === 2;
  $('calibVs').classList.toggle('hidden', !two);
  $('calibChecks').classList.toggle('hidden', two);
  $('calibRing').parentElement.classList.toggle('hidden', two);
  $('calibTitle').textContent = two ? 'Mỗi người đứng một nửa khung hình' : 'Đứng yên trong khung nhé!';
  $('calibText').textContent = two
    ? 'Người chơi 1 đứng bên trái, người chơi 2 đứng bên phải, cách camera khoảng 3 m. Đứng yên 3 giây rồi mỗi người nhảy một cái để sẵn sàng.'
    : 'Game đo chiều cao và tư thế đứng của bạn để nhận ra cú nhảy chính xác, dù bạn cao hay thấp, đứng gần hay xa.';
  setMode('calib');
}

let calibAnnounced = false;

function onPose(poses, t) {
  const assigned = assignPoses(poses, players);
  lastLandmarks = assigned[0];
  const results = assigned.map((lm, i) => dets[i].update(lm, t));
  lastDets = results;
  lastDet = results[0];

  // In the mirrored view player 1 (left) is the right half of the raw image.
  const spans = players === 2 ? [[0.5, 1], [0, 0.5]] : [[0, 1]];
  const idle = players === 2 ? ['#FF8A82', '#3DD68C'] : ['#3DD68C'];
  cam.pose.drawPoses($('skel'), results.map((r, i) => {
    const d = dets[i];
    return {
      landmarks: assigned[i],
      baseline: d.calibrated ? d.baseline : null,
      threshold: d.calibrated ? d.baseline - d.o.riseThreshold * d.torso : null,
      color: r.phase === 'air' ? '#F2C14E' : idle[i],
      x0: spans[i][0], x1: spans[i][1],
    };
  }), { midline: players === 2 });
  updatePip(results);

  if (mode === 'calib') updateCalib(results);
  results.forEach((r, i) => {
    duckIn[i].cam = !!r.ducking;
    applyDuck(i);
    if (r.event === 'jump') onBodyJump(i);
  });
}

function updatePip(results) {
  const pip = $('pip');
  pip.classList.toggle('lost', results.some((x) => x.phase === 'lost'));
  if (players === 2) {
    const word = { lost: 'không thấy', calibrating: 'đang đo', ready: 'đứng', air: 'đang nhảy', duck: 'đang ngồi' };
    const say = (r) => (r.phase === 'ready' && r.side ? (r.side < 0 ? 'nghiêng trái' : 'nghiêng phải') : word[r.phase]);
    $('pipLabel').textContent = `P1 · ${say(results[0])}`;
    $('pipValue').textContent = `P2 · ${say(results[1])}`;
    $('pipLabel').style.color = results[0].phase === 'lost' ? '#ff8a82' : '';
    $('pipValue').style.color = results[1].phase === 'lost' ? '#ff8a82' : '';
    return;
  }
  $('pipLabel').style.color = $('pipValue').style.color = '';
  const r = results[0];
  const label = {
    lost: 'KHÔNG THẤY BẠN',
    calibrating: 'ĐANG HIỆU CHỈNH',
    ready: 'SẴN SÀNG',
    air: 'ĐÃ NHẬN: NHẢY',
    duck: 'ĐÃ NHẬN: NGỒI XUỐNG',
  }[r.phase];
  $('pipLabel').textContent = r.phase === 'ready' && r.side ? `ĐÃ NHẬN: NGHIÊNG ${r.side < 0 ? 'TRÁI' : 'PHẢI'}` : label;
  const rise = Math.max(0, r.rise);
  $('pipValue').textContent = det.calibrated ? `${r.rise >= 0 ? '+' : ''}${Math.round(r.rise * 100)}% thân` : '';
  const bar = $('riseBar');
  bar.style.width = `${Math.min(100, (rise / (det.o.riseThreshold * 2)) * 100)}%`;
  bar.style.background = rise >= det.o.riseThreshold ? '#F2C14E' : '#3DD68C';
  if (r.phase === 'duck') { bar.style.width = '100%'; bar.style.background = '#4EA8FF'; }
}

function updateCalibVs(results) {
  results.forEach((r, i) => {
    const d = dets[i], m = r.metrics;
    const p = d.calibrated ? 1 : r.progress;
    $('calibRing' + i).style.setProperty('--p', String(Math.round(p * 100)));
    $('calibCount' + i).textContent = ready[i] ? '✓' : d.calibrated ? '↑' : String(Math.max(1, Math.ceil((1 - p) * 3)));
    let state;
    if (ready[i]) state = 'Sẵn sàng!';
    else if (d.calibrated) state = 'Nhảy một cái để sẵn sàng!';
    else if (!m) state = i === 0 ? 'Đứng vào nửa bên trái khung hình' : 'Đứng vào nửa bên phải khung hình';
    else if (!m.feetVisible) state = 'Lùi thêm chút để thấy cả chân…';
    else state = 'Giữ nguyên tư thế…';
    $('calibState' + i).textContent = state;
    document.querySelector(`.pcard.p${i + 1}`).classList.toggle('ready', ready[i]);
    if (d.calibrated && !calibDone[i]) { calibDone[i] = true; audio.sfx('calibrated'); }
  });
  $('calibTitle').textContent = ready[0] && ready[1] ? 'Cả hai đã sẵn sàng!'
    : dets[0].calibrated && dets[1].calibrated ? 'Mỗi người nhảy thử một cái!'
      : 'Mỗi người đứng một nửa khung hình';
}

function updateCalib(results) {
  if (players === 2) { updateCalibVs(results); return; }
  const r = results[0];
  const m = r.metrics;
  const set = (id, state) => {
    const el = $(id);
    el.classList.toggle('ok', state === 'ok');
    el.classList.toggle('active', state === 'active');
  };
  set('chkBody', m ? 'ok' : 'active');
  set('chkFeet', m?.feetVisible ? 'ok' : m ? 'active' : '');
  set('chkStill', det.calibrated ? 'ok' : m ? 'active' : '');
  set('chkJump', det.calibrated ? 'active' : '');

  const p = det.calibrated ? 1 : r.progress;
  $('calibRing').style.setProperty('--p', String(Math.round(p * 100)));
  $('calibCount').textContent = det.calibrated ? '✓' : String(Math.max(1, Math.ceil((1 - p) * 3)));

  let state;
  if (det.calibrated) state = 'Nhảy lên một cái thật cao!';
  else if (!m) state = 'Không thấy bạn. Lùi ra xa để camera thấy cả vai và hông.';
  else if (!m.feetVisible) state = 'Lùi thêm chút nữa để thấy cả chân nhé…';
  else state = 'Giữ nguyên tư thế…';
  $('calibState').textContent = state;

  if (det.calibrated && !calibAnnounced) {
    calibAnnounced = true;
    $('calibTitle').textContent = 'Tuyệt! Giờ nhảy thử một cái!';
    audio.sfx('calibrated');
  }
}

function onBodyJump(i) {
  if (mode === 'calib' && dets[i].calibrated) {
    if (players === 1) { startCountdown(); return; }
    if (!ready[i]) { ready[i] = true; audio.sfx('gift'); }
    if (ready[0] && ready[1]) startCountdown();
  } else if (mode === 'play') doJump(i);
  else if ((mode === 'over' || mode === 'overVs') && performance.now() - overAt > 1800) startCountdown();
}

// ---------------- run flow ----------------

function startKeyboard() {
  audio.initAudio();
  input = 'keyboard';
  startCountdown();
}

function startCountdown() {
  // Both racers get the same course (same seed); it only drifts apart when someone stumbles.
  const seed = Date.now();
  games = Array.from({ length: players }, () => createGame({ seed, spawn: true, versus: players === 2 }));
  game = games[0];
  world.setPlayers(players);
  lastSecond = 0;
  for (const d of duckIn) d.key = d.touch = false;
  pointers.clear();
  paused = false;
  resumeAt = 0;
  countdownEnd = performance.now() + 3000;
  lastCountShown = 0;
  setMode('countdown');
  $('countdown').classList.remove('hidden', 'go');
  updateHud(true);
}

function doJump(i = 0) {
  if (mode !== 'play' || paused || !games[i]) return;
  jump(games[i]);
}

function endVs() {
  overAt = performance.now();
  audio.stopMusic();
  audio.sfx('over');
  const sc = games.map(score);
  const win = sc[0] === sc[1] ? -1 : sc[0] > sc[1] ? 0 : 1;
  $('vsWinner').textContent = win < 0 ? 'Hòa nhau! Cả hai đều giỏi' : `${NAMES[win]} thắng!`;
  games.forEach((g, i) => {
    $('vsrScore' + i).textContent = fmt(sc[i]);
    $('vsrDist' + i).textContent = `${fmt(g.dist)} m`;
    $('vsrGifts' + i).textContent = fmt(g.gifts);
    $('vsrHits' + i).textContent = fmt(g.hits);
    $('vsCol' + i).classList.toggle('win', win === i);
  });
  $('vsHint').textContent = input === 'camera' ? 'Một người nhảy để đấu lại!' : 'Nhấn Space để đấu lại';
  setMode('overVs');
}

function endRun() {
  if (players === 2) { endVs(); return; }
  overAt = performance.now();
  audio.stopMusic();
  audio.sfx('over');
  const s = score(game);
  const isBest = submitScore(GAME_ID, s);
  if (isBest) best = s;
  $('overTag').textContent = isBest ? 'HẾT LƯỢT · KỶ LỤC MỚI!' : 'HẾT LƯỢT';
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!' : s > 1500 ? 'Giỏi lắm, chú tuần lộc nhỏ!' : 'Suýt nữa thì được rồi!';
  $('ovScore').textContent = fmt(s);
  $('ovDist').textContent = `${fmt(game.dist)} m`;
  $('ovGifts').textContent = fmt(game.gifts);
  $('ovBest').textContent = fmt(best);
  if (input === 'camera') {
    const cookies = ((det.jumps * 0.35 + det.ducks * 0.3 + det.leans * 0.1) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
    $('ovFun').innerHTML = `Bạn đã nhảy <strong>${det.jumps} lần</strong>, ngồi xuống <strong>${det.ducks} lần</strong>, nghiêng người <strong>${det.leans} lần</strong> và đốt khoảng <strong>${cookies} cái bánh quy gừng</strong>.`;
    $('overHint').textContent = 'Nhảy một cái để chơi lại!';
  } else {
    $('ovFun').innerHTML = `Bạn đã bấm nhảy <strong>${game.jumps} lần</strong>, ngồi <strong>${game.ducks} lần</strong> và đổi làn <strong>${game.laneChanges} lần</strong>. Lần sau thử chơi bằng camera để vận động thật nhé!`;
    $('overHint').textContent = 'Nhấn Space để chơi lại';
  }
  if (game.stars || game.hearts) {
    $('ovFun').innerHTML += ` Bạn còn nhặt được <strong>${game.stars} ngôi sao</strong> (thưởng <strong>${fmt(game.bonus)} điểm</strong>) và <strong>${game.hearts} trái tim</strong>.`;
  }
  setMode('over');
}

// ---------------- HUD ----------------

const hudCache = {};
function setText(id, text) {
  if (hudCache[id] !== text) { hudCache[id] = text; $(id).textContent = text; }
}

function updateVsHud() {
  const sc = games.map(score);
  games.forEach((g, i) => {
    setText('vsScore' + i, fmt(sc[i]));
    setText('vsDist' + i, `${fmt(g.dist)} m`);
  });
  const left = Math.ceil(timeLeft(games[0]));
  setText('vsTime', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  $('vsTime').classList.toggle('low', left <= 10);
  const diff = sc[0] - sc[1];
  setText('vsLead', diff === 0 ? 'Ngang điểm!' : `${SHORT[diff > 0 ? 0 : 1]} dẫn trước ${fmt(Math.abs(diff))} điểm`);
  if (mode === 'play' && left <= 5 && left > 0 && left !== lastSecond) { lastSecond = left; audio.sfx('tick'); }
}

function updateHud(force = false) {
  if (force) for (const k in hudCache) delete hudCache[k];
  if (players === 2) { updateVsHud(); return; }
  setText('hudScore', fmt(score(game)));
  setText('hudDist', `${fmt(game.dist)} m`);
  setText('hudGifts', `× ${game.gifts}`);
  const livesKey = `lives${game.lives}`;
  if (hudCache.lives !== livesKey) {
    hudCache.lives = livesKey;
    $('hudLives').setAttribute('aria-label', `Còn ${game.lives} mạng`);
    $('hudLives').innerHTML = Array.from({ length: CFG.maxLives }, (_, i) =>
      `<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="${i < game.lives ? '#E8473F' : '#3A4D75'}"/></svg>`).join('');
  }
  // Star: ×2 chip with a bar that empties, blinking in the last 2 seconds
  const starKey = game.star > 0 ? (game.star <= 2 ? 'ending' : 'on') : 'off';
  if (hudCache.star !== starKey) {
    hudCache.star = starKey;
    $('hudStar').classList.toggle('hidden', starKey === 'off');
    $('hudStar').classList.toggle('ending', starKey === 'ending');
    $('hudScore').parentElement.classList.toggle('star-chip', starKey !== 'off');
  }
  if (game.star > 0) $('hudStarBar').style.width = `${(game.star / CFG.starTime) * 100}%`;
  const k = (game.speed - CFG.startSpeed) / (CFG.maxSpeed - CFG.startSpeed);
  const on = 1 + Math.round(k * 7);
  const barsKey = `bars${on}`;
  if (hudCache.bars !== barsKey) {
    hudCache.bars = barsKey;
    $('speedBars').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
  }
  setText('speedValue', `x${(game.speed / CFG.startSpeed).toFixed(1)}`);
}

/** Big floating text for a power-up (single player). */
function powerPop(text, kind) {
  const el = $('powerPop');
  el.textContent = text;
  el.className = 'power-pop ' + kind;
  void el.offsetWidth; // restart the animation
  el.classList.add('show');
}

function flash(i = 0) {
  const f = $(i === 1 ? 'flash2' : 'flash');
  f.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
}

// ---------------- main loop ----------------

const timer = new THREE.Timer();
timer.connect(document);

world.renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.05);
  const now = performance.now();
  let running = false;

  if (mode === 'menu') {
    step(games[0], dt);
    running = true;
  } else if (mode === 'countdown') {
    const left = Math.ceil((countdownEnd - now) / 1000);
    if (left !== lastCountShown && left > 0) {
      lastCountShown = left;
      $('countdown').textContent = String(left);
      audio.sfx('tick');
    }
    if (now >= countdownEnd) {
      setMode('play');
      const c = $('countdown');
      c.textContent = 'CHẠY!';
      c.classList.remove('hidden');
      c.classList.add('go');
      setTimeout(() => { if (mode === 'play') c.classList.add('hidden'); }, 700);
      audio.sfx('go');
      audio.startMusic();
    }
  } else if (mode === 'play') {
    // Pause while the camera can't see a player, then resume after a short grace.
    const lost = input === 'camera' ? lastDets.slice(0, players).findIndex((r) => r?.phase === 'lost') : -1;
    if (lost >= 0) {
      if (!paused) {
        paused = true;
        toast(players === 2
          ? `Không thấy người chơi ${lost + 1}! Quay lại nửa ${lost === 0 ? 'trái' : 'phải'} khung hình nhé.`
          : 'Không thấy bạn trong khung hình! Quay lại giữa khung nhé.');
      }
      resumeAt = 0;
    } else if (paused) {
      if (!resumeAt) { resumeAt = now + 1200; toast('Tiếp tục nào…'); }
      if (now >= resumeAt) { paused = false; resumeAt = 0; hideToast(); for (const d of dets) d.softReset(); }
    }
    games.forEach((g, i) => {
      applyDuck(i);
      // Camera: leaning is a held position (lean left = left lane, upright = middle)
      if (input === 'camera' && !paused) setLane(g, dets[i].side);
    });
    if (!paused) {
      for (const g of games) step(g, dt);
      running = true;
    }
  }

  const events = games.map(drainEvents);
  events.forEach((list, i) => {
    for (const e of list) {
      if (e.type === 'jump') audio.sfx('jump');
      else if (e.type === 'duck') audio.sfx('duck');
      else if (e.type === 'lane') audio.sfx('lane');
      else if (e.type === 'save') audio.sfx('save');
      else if (e.type === 'gift') audio.sfx('gift');
      else if (e.type === 'star') { audio.sfx('star'); powerPop(`×${CFG.starMult} ĐIỂM!`, 'star'); }
      else if (e.type === 'starEnd') audio.sfx('starEnd');
      else if (e.type === 'heart') {
        audio.sfx('heart');
        powerPop(e.gained ? '+1 MẠNG' : `+${CFG.giftPoints * multiplier(games[i])} ĐIỂM`, 'heart');
        if (e.gained) { const l = $('hudLives'); l.classList.remove('gain'); void l.offsetWidth; l.classList.add('gain'); }
      }
      else if (e.type === 'hit') { audio.sfx('hit'); flash(i); }
    }
  });
  world.sync(games, dt, { running, events, speeds: games.map(runSpeed) });

  if (mode === 'play' || mode === 'countdown') {
    updateHud();
    ['banner', 'banner2'].forEach((id, i) => {
      const g = games[i];
      const next = g ? nextObstacle(g) : { t: Infinity };
      const show = g && mode === 'play' && !paused && next.t > 0 && next.t < 1.0;
      const el = $(id);
      el.classList.toggle('hidden', !show);
      if (show) {
        const dir = next.free === null ? 0 : Math.sign(next.free - g.player.lane);
        const text = next.high ? 'NGỒI XUỐNG!' : next.tall ? (dir < 0 ? '← ĐỔI LÀN' : 'ĐỔI LÀN →') : 'NHẢY!';
        if (el.textContent !== text) el.textContent = text;
        el.classList.toggle('duck', next.high);
        el.classList.toggle('lane', next.tall);
      }
    });
    if (games.every((g) => g.over)) endRun();
  }
});

// ---------------- input ----------------

const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
const DUCK_KEYS = new Set(['ArrowDown', 'KeyS']);
const duckPlayer = (code) => (players === 1 ? 0 : code === 'KeyS' ? 0 : 1);
const LANE_KEYS = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 };

window.addEventListener('keyup', (e) => {
  if (!DUCK_KEYS.has(e.code)) return;
  duckIn[duckPlayer(e.code)].key = false;
  applyDuck(duckPlayer(e.code));
});
window.addEventListener('blur', () => {
  for (let i = 0; i < 2; i++) { duckIn[i].key = duckIn[i].touch = false; applyDuck(i); }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') { audio.toggleMute(); renderMute(); return; }
  if (e.code === 'Escape' && mode === 'menu') { location.href = HUB_URL; return; }
  if (e.code === 'Escape' && mode !== 'loading') { audio.stopMusic(); setMode('menu'); return; }
  if (mode === 'menu' && (e.code === 'Digit1' || e.code === 'Digit2')) { setPlayers(e.code === 'Digit1' ? 1 : 2); return; }
  if (DUCK_KEYS.has(e.code)) {
    if (mode === 'play') {
      e.preventDefault();
      duckIn[duckPlayer(e.code)].key = true;
      applyDuck(duckPlayer(e.code));
    }
    return;
  }
  if (e.code in LANE_KEYS) {
    if (mode === 'play' && !paused) {
      e.preventDefault();
      const i = players === 1 ? 0 : e.code.startsWith('Key') ? 0 : 1;
      if (!e.repeat) moveLane(games[i], LANE_KEYS[e.code]);
    }
    return;
  }
  if (!JUMP_KEYS.has(e.code)) return;
  // Let Space activate focused buttons normally on menus; only hijack it in play.
  if (mode === 'play') {
    e.preventDefault();
    if (players === 1) doJump(0);
    else if (e.code === 'KeyW') doJump(0);
    else if (e.code === 'ArrowUp') doJump(1);
    return;
  }
  if (e.repeat) return;
  const calibrated = dets.slice(0, players).every((d) => d.calibrated);
  if (mode === 'menu' && document.activeElement === document.body) { e.preventDefault(); startKeyboard(); }
  else if (mode === 'calib' && calibrated) { e.preventDefault(); startCountdown(); }
  else if ((mode === 'over' || mode === 'overVs') && performance.now() - overAt > 600 && document.activeElement === document.body) { e.preventDefault(); startCountdown(); }
});

// Touch / mouse: tap = jump, swipe down and hold = duck (until the finger lifts),
// swipe left / right = change lane.
const pointers = new Map();
const canvas = $('game');
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'play') return;
  const i = players === 2 && e.clientX >= window.innerWidth / 2 ? 1 : 0;
  pointers.set(e.pointerId, { i, x: e.clientX, y: e.clientY, ducked: false, swiped: false });
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || p.ducked || p.swiped) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
    p.swiped = true;
    if (mode === 'play' && !paused) moveLane(games[p.i], Math.sign(dx));
  } else if (dy > 30 && dy > Math.abs(dx)) {
    p.ducked = true;
    duckIn[p.i].touch = true;
    applyDuck(p.i);
  }
});
const endPointer = (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.ducked) {
    duckIn[p.i].touch = [...pointers.values()].some((q) => q.i === p.i && q.ducked);
    applyDuck(p.i);
  } else if (!p.swiped && e.type === 'pointerup') doJump(p.i);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
$('btnP1').addEventListener('click', () => setPlayers(1));
$('btnP2').addEventListener('click', () => setPlayers(2));
$('btnVsAgain').addEventListener('click', () => { if (input === 'camera' && cam) startCalibrationOrRun(); else startCountdown(); });
$('btnVsHome').addEventListener('click', () => setMode('menu'));
$('btnCamera').addEventListener('click', startCamera);
$('btnKeyboard').addEventListener('click', startKeyboard);
$('btnRetry').addEventListener('click', startCamera);
$('btnErrKeyboard').addEventListener('click', startKeyboard);
$('btnCalibSkip').addEventListener('click', startKeyboard);
$('btnAgain').addEventListener('click', () => { if (input === 'camera' && cam) startCalibrationOrRun(); else startCountdown(); });
$('btnHome').addEventListener('click', () => setMode('menu'));
$('muteBtn').addEventListener('click', () => { audio.initAudio(); audio.toggleMute(); renderMute(); });

function startCalibrationOrRun() {
  // Keep the existing calibration if the player is still in view; otherwise redo it.
  const ok = dets.slice(0, players).every((d, i) => d.calibrated && lastDets[i]?.phase !== 'lost');
  if (ok) startCountdown();
  else startCalibration();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play' && !paused) {
    paused = true;
    toast('Tạm dừng');
    resumeAt = 0;
  }
});

renderMute();
setMode('menu');

// Test hook for automated playtests (read-only snapshot + controls)
window.__santa = {
  get mode() { return mode; },
  get game() { return game; },
  get games() { return games; },
  get players() { return players; },
  get detector() { return det; },
  jump: doJump,
  setPlayers,
  startKeyboard,
  lastLandmarks: () => lastLandmarks,
};
