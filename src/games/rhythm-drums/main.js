import {
  CFG, SONGS, songById, createGame, strike, update, drainEvents, accuracy, rank, multiplier, versusWinner,
  padLayout, PadHitter, beatLength, barLength,
} from './drums.js';
import { arrangement } from './music.js';
import { Renderer } from './render.js';
import * as audio from './audio.js';
import { mainBody, assignPlayers, PresenceWatch, HandTracker } from '../../shared/body.js';
import { startPoseCamera, cameraErrorText, LOADING_TEXT } from '../../shared/camera.js';
import { bindMute, showBanner, fmt, clock } from '../../shared/ui.js';
import { getBest, submitScore } from '../../shared/scores.js';
import { HUB_URL } from '../../shared/paths.js';

const $ = (id) => document.getElementById(id);
const READY_HOLD = 0.6;     // seconds with both hands in the two top pads to start
const OVER_GRACE = 1.5;     // seconds after a song before the camera can start the next one
const SONG_KEY = 'rhythm-drums-song';
const PLAYER = ['Người chơi 1', 'Người chơi 2'];
const scoreId = (song) => `rhythm-drums-${song.id}`;

// keyboard: pads in the same layout as the keys (upper key = upper pad)
const KEYS = {
  1: [{ KeyE: 0, KeyD: 1, KeyI: 2, KeyK: 3 }],
  2: [{ KeyQ: 0, KeyA: 1, KeyW: 2, KeyS: 3 }, { KeyO: 0, KeyL: 1, KeyP: 2, Semicolon: 3 }],
};
const KEY_LABELS = { 1: [['E', 'D', 'I', 'K']], 2: [['Q', 'A', 'W', 'S'], ['O', 'L', 'P', ';']] };

const video = $('video');
const renderer = new Renderer($('stage'));
const player = new audio.SongPlayer();
const presence = new PresenceWatch(1);
const trackers = [new HandTracker(), new HandTracker()];
const hitters = [new PadHitter(), new PadHitter()];
const arrangements = new Map();

let mode = 'menu';          // menu | loading | error | ready | play | paused | over | overVs
let input = 'keys';         // keys | camera
let players = 1;
let song = songById(localStorage.getItem(SONG_KEY));
let games = [];
let camera = null;
let pausedBy = null;
let overAt = 0;
let lastBeat = -1;
let countIn = true;         // show 3-2-1 (fresh start) rather than "Tiếp tục" (after a pause)
const anchors = [null, null];   // smoothed shoulder centre and width per player (camera)
const locked = [null, null];    // pads fixed for the song (camera)
const hands = [[], []];
const readyHold = [0, 0];
let lastPoseT = 0;

const isVersus = () => players === 2;
const laneW = () => renderer.fieldW / players;
const lane = (i) => ({ x0: i * laneW(), x1: (i + 1) * laneW() });
const defaultAnchor = (i) => ({ x: (i + 0.5) * laneW(), y: 420, sw: Math.min(170, laneW() * 0.15) });

function padsFor(i) {
  if (input === 'camera' && locked[i] && (mode === 'play' || mode === 'paused')) return locked[i];
  const { x0, x1 } = lane(i);
  return padLayout(input === 'camera' && anchors[i] ? anchors[i] : defaultAnchor(i), x0, x1);
}

function eventsOf(s) {
  if (!arrangements.has(s.id)) arrangements.set(s.id, arrangement(s));
  return arrangements.get(s.id);
}

// ---------------- screens ----------------

const SCREENS = ['menu', 'loading', 'error', 'ready', 'paused', 'over', 'overVs'];

function setMode(m) {
  mode = m;
  for (const id of SCREENS) $(id).classList.toggle('hidden', id !== m);
  // a focused button on a screen just hidden would swallow Enter; let keys go to the game
  if (document.activeElement?.closest('.hidden')) document.activeElement.blur();
  const inGame = m === 'play' || m === 'paused';
  $('hud').classList.toggle('hidden', !inGame || isVersus());
  $('hudVs').classList.toggle('hidden', !inGame || !isVersus());
  $('exitBtn').classList.toggle('hidden', m === 'menu' || m === 'loading' || m === 'error');
  if (m === 'menu') { player.stop(); renderMenu(); renderer.clearEffects(); }
  if (m === 'ready') setupReady();
}

function renderMenu() {
  $('songSeg').innerHTML = SONGS.map((s) => `<button type="button" data-song="${s.id}" aria-pressed="${s.id === song.id}">${s.level}<small>${s.name} · ${s.bpm} BPM</small></button>`).join('');
  $('btnP1').setAttribute('aria-pressed', String(!isVersus()));
  $('btnP2').setAttribute('aria-pressed', String(isVersus()));
  $('modeNote').textContent = isVersus()
    ? 'Hai người cùng đánh một bài, cùng các nốt, màn hình chia đôi; ai nhiều điểm hơn thắng. Camera: đứng cạnh nhau cách camera khoảng 2 m. Bàn phím: người 1 dùng Q A W S, người 2 dùng O L P ;.'
    : 'Mỗi bài dài khoảng 1 phút, không có mạng: cứ đánh hết bài. Đánh đúng lúc được nhiều điểm, đánh liền tay 10 nốt thì nhân điểm (tới ×4).';
  const best = getBest(scoreId(song));
  $('menuBest').textContent = !isVersus() && best ? `Kỷ lục bài "${song.name}": ${fmt(best)} điểm` : '';
}

$('songSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-song]');
  if (!b) return;
  song = songById(b.dataset.song);
  try { localStorage.setItem(SONG_KEY, song.id); } catch { /* ignore */ }
  renderMenu();
  $('songSeg').querySelector(`[data-song="${song.id}"]`)?.focus();
});

function setPlayers(n) { players = n; presence.setPlayers(n); renderMenu(); }

function setupReady() {
  readyHold.fill(0);
  if (input === 'camera') {
    $('readyTitle').textContent = isVersus()
      ? 'Mỗi người đứng một nửa khung hình, đưa hai tay vào hai trống trên và giữ một chút để báo sẵn sàng!'
      : 'Đưa hai tay vào hai trống trên và giữ một chút để bắt đầu!';
  } else {
    $('readyTitle').textContent = 'Nhấn Enter hoặc chạm vào khoảng trống trên màn hình để bắt đầu';
  }
  updateReadyState();
}

function updateReadyState() {
  if (mode !== 'ready') return;
  if (input !== 'camera') {
    $('readyState').textContent = isVersus()
      ? 'Người 1: Q A W S · Người 2: O L P ; (phím trên = trống trên). Chạm vào trống cũng được. Thử đánh trước đi!'
      : 'Phím E D I K: E trống trên trái, D dưới trái, I trên phải, K dưới phải. Chạm vào trống cũng được. Thử đánh trước đi!';
    return;
  }
  const st = (i) => readyHold[i] >= READY_HOLD ? 'sẵn sàng ✓' : !anchors[i] ? 'chưa thấy' : readyHold[i] > 0 ? 'giữ yên…' : 'đã thấy';
  $('readyState').innerHTML = isVersus()
    ? `<span class="ready-row"><span class="p1">Người chơi 1 (trái): ${st(0)}</span><span class="p2">Người chơi 2 (phải): ${st(1)}</span></span>`
    : !anchors[0] ? 'Chưa thấy bạn. Đứng lùi ra xa để camera thấy đầu, vai và hai tay.' : `Đã thấy bạn: ${st(0)}`;
}

// ---------------- game flow ----------------

function startGame() {
  audio.initAudio();
  games = Array.from({ length: players }, () => createGame(song, { input }));
  for (let i = 0; i < players; i++) { locked[i] = padsFor(i); hitters[i].reset(); }
  renderer.clearEffects();
  presence.setPlayers(players, performance.now() / 1000);
  lastBeat = -1; countIn = true;
  player.play(eventsOf(song), 0, 0.15);
  setMode('play');
  renderHud();
}

function endGame() {
  player.stop();
  audio.sfx('clear');
  overAt = performance.now() / 1000;
  readyHold.fill(0);
  const hint = input === 'camera' ? 'Đưa hai tay vào hai trống trên để chơi lại.' : 'Phím Enter: chơi lại · Esc: về menu';
  if (isVersus()) {
    const w = versusWinner(games);
    $('vsWinner').textContent = w < 0 ? 'Hòa! Hai bên bằng điểm' : `${PLAYER[w]} thắng!`;
    games.forEach((g, i) => {
      $(`vsrScore${i}`).textContent = fmt(g.score);
      $(`vsrAcc${i}`).textContent = `${accuracy(g, { all: true }).toFixed(1)}%`;
      $(`vsrPerfect${i}`).textContent = `${g.perfect} / ${g.notes.length}`;
      $(`vsrCombo${i}`).textContent = fmt(g.maxCombo);
      $(`vsCol${i}`).classList.toggle('win', w === i);
    });
    $('vsHint').textContent = hint;
    setMode('overVs');
    return;
  }
  const g = games[0];
  const acc = accuracy(g, { all: true });
  const r = rank(acc);
  const isBest = g.score > 0 && submitScore(scoreId(song), g.score);
  $('ovRank').textContent = r;
  $('ovRank').className = `rank r-${r}`;
  $('ovRank').setAttribute('aria-label', `Hạng ${r}`);
  $('overTag').textContent = `HẾT BÀI · ${song.level.toUpperCase()}` + (isBest ? ' · KỶ LỤC MỚI!' : '');
  $('overTitle').textContent = isBest ? 'Kỷ lục mới, tuyệt vời!'
    : g.miss === 0 ? 'Không trượt nốt nào!'
      : { S: 'Tay trống cự phách!', A: 'Đánh rất chắc tay!', B: 'Nhịp tốt lắm!', C: 'Khá đấy, thử lại nhé!', D: 'Nghe nhạc và thử lại nào!' }[r];
  $('ovScore').textContent = fmt(g.score);
  $('ovAcc').textContent = `${acc.toFixed(1)}%`;
  $('ovCounts').textContent = `${g.perfect} / ${g.good} / ${g.miss}`;
  $('ovCombo').textContent = fmt(g.maxCombo);
  $('ovBest').textContent = fmt(getBest(scoreId(song)));
  $('overHint').textContent = hint;
  setMode('over');
}

const banner = (text) => showBanner($('banner'), text);
const quitToMenu = () => setMode('menu');

function renderHud() {
  if (!games.length) return;
  if (isVersus()) {
    games.forEach((g, i) => { $(`vsScore${i}`).textContent = fmt(g.score); });
    const w = versusWinner(games);
    $('hudVs').querySelectorAll('.vs-chip').forEach((el, i) => el.classList.toggle('lead', w === i));
    $('vsSong').textContent = `${song.name} · ${clock(Math.ceil(Math.max(0, games[0].length - player.songTime())))}`;
    return;
  }
  const g = games[0];
  $('hudScore').textContent = fmt(g.score);
  $('hudCombo').textContent = fmt(g.combo);
  $('hudMult').textContent = `×${multiplier(g.combo)}`;
  $('hudAcc').textContent = `${Math.round(accuracy(g))}%`;
}

function handleEvents(i) {
  const pads = padsFor(i);
  for (const e of drainEvents(games[i])) {
    if (e.type === 'hit') {
      renderer.flash(i, e.pad, e.kind);
      renderer.judge(pads[e.pad], e.kind, e.mult > 1 ? ` ×${e.mult}` : '');
    } else if (e.type === 'ghost') {
      renderer.flash(i, e.pad, 'ghost');
    } else if (e.type === 'miss') {
      renderer.flash(i, e.pad, 'miss');
      renderer.judge(pads[e.pad], 'miss');
      audio.sfx('miss');
    } else if (e.type === 'break' && e.combo >= 10 && !isVersus()) {
      banner(`Mất combo ${e.combo}`);
    }
  }
}

/** A strike on a pad from any input. t: song time of the strike. */
function hitPad(i, pad, t) {
  audio.initAudio();
  if (mode === 'play') {
    const kind = strike(games[i], pad, t);
    audio.drum(pad, { soft: !kind });
    handleEvents(i);
    renderHud();
  } else if (mode === 'ready' || mode === 'over' || mode === 'overVs') {
    audio.drum(pad); // free play while waiting
    renderer.flash(i, pad, 'good');
  }
}

// ---------------- keyboard and touch ----------------

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') return; // handled by bindMute
  if (mode === 'paused' && pausedBy === 'hidden') { resume(); return; }
  if (e.code === 'Escape') {
    if (mode === 'menu') location.href = HUB_URL;
    else if (mode !== 'loading') quitToMenu();
    return;
  }
  if (mode === 'menu') {
    if (e.code === 'Digit1' || e.code === 'Digit2') setPlayers(e.code === 'Digit1' ? 1 : 2);
    return;
  }
  if (input === 'keys') {
    const maps = KEYS[players];
    for (let i = 0; i < maps.length; i++) {
      const pad = maps[i][e.code];
      if (pad === undefined) continue;
      e.preventDefault();
      if (!e.repeat) hitPad(i, pad, player.songTime());
      return;
    }
  }
  if ((e.code === 'Enter' || e.code === 'Space') && ['ready', 'over', 'overVs'].includes(mode) && !e.target.closest('button, a')) {
    e.preventDefault();
    startGame();
  }
});

$('stage').addEventListener('pointerdown', (e) => {
  if (input !== 'keys' || !['ready', 'play'].includes(mode)) return;
  const k = 1000 / innerHeight;
  const x = e.clientX * k, y = e.clientY * k;
  for (let i = 0; i < players; i++) {
    const p = padsFor(i).find((q) => Math.hypot(q.x - x, q.y - y) <= q.r * 1.1);
    if (p) { hitPad(i, p.id, player.songTime()); return; }
  }
  if (mode === 'ready') startGame();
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
  // the strike happened a little before this frame reached us
  const strikeT = player.songTime() - CFG.cameraLatency;

  found.forEach((lm, i) => {
    const a = lm ? renderer.bodyAnchor(lm, aspect) : null;
    if (a) {
      const p = anchors[i];
      const k = p ? 0.15 : 1; // pads follow the body slowly, so they do not wobble
      anchors[i] = p ? { x: p.x + (a.x - p.x) * k, y: p.y + (a.y - p.y) * k, sw: p.sw + (a.sw - p.sw) * k } : a;
    } else anchors[i] = null;
    trackers[i].update(lm, t, aspect, renderer.fieldW, 1000);
    hands[i] = trackers[i].points();
    for (const pad of hitters[i].update(hands[i], padsFor(i))) hitPad(i, pad, strikeT);

    // both hands in the two top pads: ready (start screen) or rematch (result screen)
    const canReady = mode === 'ready' || ((mode === 'over' || mode === 'overVs') && performance.now() / 1000 - overAt > OVER_GRACE);
    const occ = hitters[i].occupied();
    if (canReady && occ.has(0) && occ.has(2)) readyHold[i] = Math.min(READY_HOLD, readyHold[i] + dt);
    else if (readyHold[i] < READY_HOLD || mode !== 'ready') readyHold[i] = 0;
  });
  for (let i = found.length; i < 2; i++) { anchors[i] = null; hands[i] = []; }
  updateReadyState();

  if (['ready', 'over', 'overVs'].includes(mode) && readyHold.slice(0, found.length).every((h) => h >= READY_HOLD)) {
    readyHold.fill(0);
    audio.sfx('ready');
    startGame();
  }

  const missing = presence.missing(t);
  if (mode === 'play' && missing >= 0) pause('camera', missing);
  else if (mode === 'paused' && pausedBy === 'camera' && presence.allBack(t)) resume();
}

function pause(by, who = 0) {
  if (mode !== 'play') return;
  pausedBy = by;
  player.pause();
  $('pausedText').textContent = by === 'camera'
    ? (isVersus() ? `Không thấy ${PLAYER[who].toLowerCase()}. Hãy quay lại nửa ${who === 0 ? 'trái' : 'phải'} khung hình, bài nhạc sẽ tự chạy tiếp.` : 'Không thấy bạn. Hãy quay lại trước camera, bài nhạc sẽ tự chạy tiếp.')
    : 'Bấm vào màn hình hoặc nhấn phím bất kỳ để chơi tiếp.';
  setMode('paused');
}

function resume() {
  if (mode !== 'paused') return;
  pausedBy = null;
  // go back one bar so the player can find the beat again; notes already judged stay judged
  const from = Math.max(0, player.songTime() - barLength(song));
  countIn = false;
  lastBeat = Math.floor(from / beatLength(song));
  player.play(eventsOf(song), from, 0.3);
  banner('Tiếp tục!');
  setMode('play');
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

const COUNT = ['3', '2', '1', 'Đánh!'];

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  renderer.resize();
  const beat = beatLength(song);
  const t = player.songTime();

  if (mode === 'play') {
    player.pump();
    const b = Math.floor(t / beat);
    if (b !== lastBeat && t >= 0) {
      lastBeat = b;
      const countBeat = b - (CFG.introBars - 1) * 4;
      if (countIn && countBeat >= 0 && countBeat < 4) banner(COUNT[countBeat]);
    }
    games.forEach((g, i) => { update(g, t); handleEvents(i); });
    renderHud();
    if (games.every((g) => g.over)) endGame();
  }
  renderer.update(dt);

  const playing = mode === 'play' || mode === 'paused';
  const lanes = Array.from({ length: players }, (_, i) => {
    const g = games[i];
    const pads = padsFor(i);
    const notes = [];
    if (playing && g) {
      for (let k = g.sweep; k < g.notes.length; k++) {
        const n = g.notes[k];
        const ahead = n.t - t;
        if (ahead > song.chart.approach) break;
        if (!n.result) notes.push({ pad: n.pad, dt: ahead });
      }
    }
    const glow = new Set();
    if (input === 'camera' && ['ready', 'over', 'overVs'].includes(mode)) { glow.add(0); glow.add(2); }
    return {
      index: i, ...lane(i), pads, notes, approach: song.chart.approach,
      hands: input === 'camera' && mode !== 'menu' ? hands[i] : [],
      keys: input === 'keys' ? KEY_LABELS[players][i] : null,
      glow, progress: playing && g ? t / g.length : null,
      combo: g?.combo ?? 0, showCombo: playing && input === 'keys',
    };
  });
  const showVideo = input === 'camera' && camera && mode !== 'menu';
  const beatPhase = playing && t >= 0 ? (t / beat) % 1 : 1;
  renderer.draw({ video: showVideo ? video : null, lanes: mode === 'menu' ? [] : lanes, divider: isVersus() && mode !== 'menu', dim: 0.5, beat: beatPhase });
  requestAnimationFrame(frame);
}

setMode('menu');
requestAnimationFrame(frame);

/** Read-only view of the running game, for automated playtests. */
export const debug = { get games() { return games; }, songTime: () => player.songTime(), get mode() { return mode; } };
