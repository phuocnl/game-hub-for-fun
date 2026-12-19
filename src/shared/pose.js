// Webcam + MediaPipe Pose Landmarker. Runs entirely in the browser; frames never leave the device.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { asset } from './paths.js';

const WASM_PATH = asset('mediapipe/wasm');
const MODEL_PATH = asset('models/pose_landmarker_lite.task');

// Skeleton edges to draw in the picture-in-picture view
const EDGES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('no-camera-api'), { code: 'unsupported' });
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
  } catch (e) {
    throw Object.assign(e, { code: e.name === 'NotAllowedError' ? 'denied' : 'unavailable' });
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  return stream;
}

export async function createLandmarker({ numPoses = 2 } = {}) {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    numPoses, // up to two players by default; single player keeps the biggest body
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await PoseLandmarker.createFromOptions(fileset, options('GPU'));
  } catch {
    return await PoseLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/** Calls onPose(posesArray, timeMs) once per new camera frame. Returns a stop function. */
export function trackPose(video, landmarker, onPose) {
  let running = true;
  let lastVideoTime = -1;
  let lastTs = 0;
  const hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

  const tick = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const ts = Math.max(performance.now(), lastTs + 1); // MediaPipe needs strictly increasing timestamps
      lastTs = ts;
      try {
        const res = landmarker.detectForVideo(video, ts);
        onPose(res.landmarks ?? [], ts);
      } catch (e) {
        console.warn('pose detection failed', e);
      }
    }
    if (hasRVFC) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

/**
 * Draw skeletons plus each player's calibration baseline and jump threshold lines.
 * items: [{ landmarks, baseline, threshold, color, x0, x1 }] where x0..x1 is the span of the
 * guide lines in raw (unmirrored) image coordinates. midline draws the 2-player divider.
 */
export function drawPoses(canvas, items, { midline = false } = {}) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);

  const line = (y, x0, x1, stroke, dash) => {
    g.save();
    g.strokeStyle = stroke; g.lineWidth = 2; g.setLineDash(dash);
    g.beginPath(); g.moveTo(x0 * w, y * h); g.lineTo(x1 * w, y * h); g.stroke();
    g.restore();
  };
  if (midline) {
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.setLineDash([6, 6]);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    g.restore();
  }
  for (const { landmarks, baseline, threshold, color = '#3DD68C', x0 = 0, x1 = 1 } of items) {
    if (baseline) line(baseline, x0, x1, '#F2C14E', [8, 6]);
    if (threshold) line(threshold, x0, x1, '#E8473F', [3, 6]);
    if (landmarks) drawBody(g, landmarks, w, h, color);
  }
}

/** Single-player shorthand kept for callers that draw one body. */
export function drawSkeleton(canvas, landmarks, opts = {}) {
  drawPoses(canvas, [{ landmarks, ...opts }]);
}

function drawBody(g, landmarks, w, h, color) {
  const lw = Math.max(3, w / 120);
  g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round';
  g.beginPath();
  for (const [a, b] of EDGES) {
    const p = landmarks[a], q = landmarks[b];
    if (p.visibility < 0.4 || q.visibility < 0.4) continue;
    g.moveTo(p.x * w, p.y * h); g.lineTo(q.x * w, q.y * h);
  }
  g.stroke();
  g.fillStyle = '#FFFFFF';
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const p = landmarks[i];
    if (p.visibility < 0.4) continue;
    g.beginPath(); g.arc(p.x * w, p.y * h, lw * 1.1, 0, Math.PI * 2); g.fill();
  }
  const nose = landmarks[0];
  if (nose.visibility > 0.4) {
    const ls = landmarks[11], rs = landmarks[12];
    const r = Math.hypot((ls.x - rs.x) * w, (ls.y - rs.y) * h) * 0.38;
    g.beginPath(); g.arc(nose.x * w, nose.y * h, r, 0, Math.PI * 2); g.stroke();
  }
}
