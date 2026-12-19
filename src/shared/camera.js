// Opens the webcam and the pose model once per page, and explains failures in plain words.
// pose.js (MediaPipe) is imported only when the camera is first used, so pages load fast without it.

export const CAMERA_ERRORS = {
  insecure: 'Camera chỉ hoạt động khi mở game qua https hoặc localhost.',
  denied: 'Bạn đã chặn quyền dùng camera. Bấm vào biểu tượng camera (hoặc ổ khóa) trên thanh địa chỉ để cho phép, rồi bấm “Thử lại”.',
  unsupported: 'Trình duyệt này không mở được camera. Hãy dùng Chrome, Edge hoặc Safari bản mới.',
  unavailable: 'Không tìm thấy camera, hoặc camera đang được ứng dụng khác sử dụng.',
  model: 'Không tải được bộ nhận diện cử động. Hãy kiểm tra kết nối rồi tải lại trang.',
};

export const LOADING_TEXT = {
  camera: 'Đang mở camera…',
  model: 'Đang tải bộ nhận diện cử động…',
};

export const cameraErrorText = (e) => CAMERA_ERRORS[e?.code] ?? CAMERA_ERRORS.unavailable;

let running = null; // { pose, landmarker, stop, onPose }

/**
 * Starts the camera and pose tracking, or reuses them if already running (then only onPose changes).
 * onPose(poses, timeMs) runs once per camera frame. onStep('camera' | 'model') reports progress.
 * Throws an Error whose code is a key of CAMERA_ERRORS.
 */
export async function startPoseCamera({ video, numPoses = 2, onPose, onStep }) {
  if (running) { running.onPose = onPose; return running; }
  if (!window.isSecureContext) throw Object.assign(new Error('insecure context'), { code: 'insecure' });
  onStep?.('camera');
  const pose = await import('./pose.js');
  await pose.openCamera(video);
  onStep?.('model');
  let landmarker;
  try { landmarker = await pose.createLandmarker({ numPoses }); } catch (e) { throw Object.assign(e, { code: 'model' }); }
  running = { pose, landmarker, onPose };
  running.stop = pose.trackPose(video, landmarker, (poses, t) => running.onPose?.(poses, t));
  return running;
}

export const cameraRunning = () => !!running;
