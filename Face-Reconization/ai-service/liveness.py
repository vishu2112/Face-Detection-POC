import cv2
import math
import hashlib
import numpy as np
import sys
from typing import Dict, List, Optional, Union
from unittest.mock import MagicMock

# Mock sounddevice to prevent hangs on Windows during mediapipe import
sys.modules['sounddevice'] = MagicMock()

# Try direct import which often works even if mp.solutions isn't auto-populated
try:
    import mediapipe.solutions.face_mesh as mp_face_mesh
except ImportError:
    # Fallback for newer mediapipe tasks API if needed
    import mediapipe as mp
    try:
        mp_face_mesh = mp.solutions.face_mesh
    except AttributeError:
        # If both fail, we might need to handle it differently
        mp_face_mesh = None

LEFT_EYE_IDX = {'outer': 33, 'inner': 133, 'top1': 159, 'top2': 158, 'bot1': 145, 'bot2': 153}
RIGHT_EYE_IDX = {'outer': 263, 'inner': 362, 'top1': 386, 'top2': 385, 'bot1': 374, 'bot2': 380}
EAR_CLOSED_THRESHOLD = 0.18

# Landmarks sampled to estimate 3D face flatness. Real faces span ~0.05+ in
# mediapipe's normalized Z across these points; a face on a flat phone screen
# produces a much smaller spread.
DEPTH_LANDMARKS = [10, 152, 234, 454, 4]  # forehead, chin, cheeks, nose tip
FLAT_FACE_Z_RANGE_THRESHOLD = 0.045
SHARPNESS_THRESHOLD = 35.0
MIN_SENSOR_NOISE_LEVEL = 0.15

# Moiré / screen-replay detection. Phone displays produce regular high-frequency
# interference patterns (pixel grid × camera sensor) that show up as bright peaks
# in the mid-frequency band of the FFT magnitude spectrum. Live skin doesn't.
MOIRE_PEAK_RATIO_THRESHOLD = 1.45  # More sensitive to subtle screen grids
MOIRE_LOW_FREQ_RATIO = 0.12        # ignore more inner frequencies (face structure)
MOIRE_HIGH_FREQ_RATIO = 0.48       # ignore outer band (sensor noise)

# Specular-reflection check: screens reflect light uniformly across the face,
# while real skin scatters subsurface-scattering creates patchy highlights.
# We measure how concentrated the brightest pixels are: live faces have many
# small bright patches; screens have a few large uniform ones.
SPECULAR_BRIGHTNESS_PERCENTILE = 98
SPECULAR_MIN_BRIGHT_REGIONS = 2

# Spoof signals are split by reliability. Strong signals are physical
# fingerprints of a flat display (3D depth, FFT grid) and flag a frame on
# their own. Weak signals are texture/lighting cues that fire on real faces
# under everyday conditions, so they only count when they corroborate each
# other (>=2 weak signals on the same frame).
STRONG_SPOOF_REASONS = {"flat_face", "screen_moire"}
MIN_WEAK_SIGNALS_FOR_SPOOF = 2

def _calculate_frame_hash(frame: np.ndarray) -> str:
    """Used to detect identical frames (replays/injections)."""
    small = cv2.resize(frame, (64, 64))
    return hashlib.md5(small.tobytes()).hexdigest()

def _estimate_noise(face_crop: np.ndarray) -> float:
    """Estimates sensor noise level. Digital replays often lose this fine grain."""
    gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    kernel = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]])
    sigma = np.sum(np.abs(cv2.filter2D(gray, -1, kernel)))
    sigma = sigma * np.sqrt(0.5 * np.pi) / (6 * (w - 2) * (h - 2))
    return float(sigma)

def _sharpness_score(face_crop: np.ndarray) -> float:
    """Measures image sharpness using Laplacian variance.
    Screens and video replays often result in a loss of fine texture detail.
    """
    if face_crop is None or face_crop.size == 0:
        return 0.0
    gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
    # Resize to standard size for consistent variance comparison
    gray = cv2.resize(gray, (256, 256))
    return cv2.Laplacian(gray, cv2.CV_64F).var()


def _eye_aspect_ratio(landmarks, idx):
    outer = landmarks[idx['outer']]
    inner = landmarks[idx['inner']]
    width = math.hypot(outer.x - inner.x, outer.y - inner.y)
    if width < 1e-6:
        return 0.0
    h1 = math.hypot(landmarks[idx['top1']].x - landmarks[idx['bot1']].x,
                    landmarks[idx['top1']].y - landmarks[idx['bot1']].y)
    h2 = math.hypot(landmarks[idx['top2']].x - landmarks[idx['bot2']].x,
                    landmarks[idx['top2']].y - landmarks[idx['bot2']].y)
    return (h1 + h2) / (2.0 * width)


def _face_z_range(landmarks) -> float:
    """Spread of mediapipe Z across forehead/chin/nose/cheeks. Real 3D face >> flat screen."""
    zs = [landmarks[i].z for i in DEPTH_LANDMARKS]
    return max(zs) - min(zs)


def _crop_to_face(frame: np.ndarray, landmarks, padding: float = 0.15) -> Optional[np.ndarray]:
    """Tight crop around the face bounding box, with a small padding."""
    h, w = frame.shape[:2]
    xs = [lm.x for lm in landmarks]
    ys = [lm.y for lm in landmarks]
    x1 = max(0, int((min(xs) - padding) * w))
    y1 = max(0, int((min(ys) - padding) * h))
    x2 = min(w, int((max(xs) + padding) * w))
    y2 = min(h, int((max(ys) + padding) * h))
    if x2 - x1 < 32 or y2 - y1 < 32:
        return None
    return frame[y1:y2, x1:x2]


def _moire_score(face_crop: np.ndarray) -> float:
    """FFT-based screen-replay heuristic. Returns peak/median ratio in the
    mid-frequency annular band. Phone screens push this far above 1.0."""
    if face_crop is None or face_crop.size == 0:
        return 0.0
    gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
    # Resize to a fixed size so the frequency bands are comparable across captures.
    gray = cv2.resize(gray, (256, 256))
    # Subtract a smoothed version to remove low-freq face structure before FFT —
    # leaves grid/refresh artifacts more visible.
    blur = cv2.GaussianBlur(gray, (0, 0), sigmaX=4)
    high_pass = cv2.subtract(gray, blur)

    f = np.fft.fft2(high_pass.astype(np.float32))
    mag = np.abs(np.fft.fftshift(f))
    mag = np.log(mag + 1.0)

    h, w = mag.shape
    cy, cx = h / 2, w / 2
    yy, xx = np.ogrid[:h, :w]
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    r_max = min(cy, cx)

    inner = MOIRE_LOW_FREQ_RATIO * r_max
    outer = MOIRE_HIGH_FREQ_RATIO * r_max
    band_mask = (r >= inner) & (r <= outer)
    band = mag[band_mask]
    if band.size == 0:
        return 0.0
    median = float(np.median(band))
    peak = float(np.max(band))
    if median < 1e-6:
        return 0.0
    return peak / median


def _specular_uniformity(face_crop: np.ndarray) -> int:
    """Count the number of distinct bright regions in the face. Live skin
    produces many small specular highlights from subsurface scattering;
    a phone screen reflects light uniformly into a few large bright blobs."""
    if face_crop is None or face_crop.size == 0:
        return 0
    gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
    gray = cv2.resize(gray, (256, 256))
    threshold = np.percentile(gray, SPECULAR_BRIGHTNESS_PERCENTILE)
    _, mask = cv2.threshold(gray, int(threshold), 255, cv2.THRESH_BINARY)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    n_labels, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    # Drop tiny noise specks (< 12 pixels).
    significant = sum(1 for i in range(1, n_labels) if stats[i, cv2.CC_STAT_AREA] >= 12)
    return significant

class LivenessDetector:
    def __init__(self):
        if mp_face_mesh is None:
            raise RuntimeError("Mediapipe face_mesh solutions not found. Please check your mediapipe installation.")
        self.face_mesh = mp_face_mesh.FaceMesh(
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )

    def process_frame(self, image_bytes: bytes) -> dict:
        nparr = np.frombuffer(image_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if frame is None:
            return {"error": "Invalid frame data"}

        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = self.face_mesh.process(rgb_frame)

        eyes_closed = False
        ear = 0.0
        head_direction = "center"
        face_detected = False
        spoof_signals: Dict[str, Union[float, int, bool]] = {}
        spoof_reasons: List[str] = []

        if results.multi_face_landmarks:
            face_detected = True
            landmarks = results.multi_face_landmarks[0].landmark

            # Eye Aspect Ratio averaged over both eyes (Soukupova & Cech 2016).
            # Normalized by eye width, so it is robust to face distance/size.
            ear_left = _eye_aspect_ratio(landmarks, LEFT_EYE_IDX)
            ear_right = _eye_aspect_ratio(landmarks, RIGHT_EYE_IDX)
            ear = (ear_left + ear_right) / 2.0
            eyes_closed = ear < EAR_CLOSED_THRESHOLD

            nose = landmarks[1]
            forehead = landmarks[10]
            chin = landmarks[152]
            left_cheek = landmarks[234]
            right_cheek = landmarks[454]

            # Yaw: nose horizontal position between cheeks. Frontend renders the
            # webcam mirrored, so image-x already maps to user perspective.
            cheek_span = right_cheek.x - left_cheek.x
            yaw_offset = 0.0
            if abs(cheek_span) > 1e-4:
                yaw_offset = ((nose.x - left_cheek.x) / cheek_span) - 0.5

            # Pitch: depth difference between forehead and chin (mediapipe z;
            # smaller = closer to camera). Chin closer => looking up.
            pitch_z = chin.z - forehead.z

            YAW_THRESHOLD = 0.15
            PITCH_THRESHOLD = 0.05

            if abs(yaw_offset) > YAW_THRESHOLD:
                head_direction = "left" if yaw_offset < 0 else "right"
            elif abs(pitch_z) > PITCH_THRESHOLD:
                head_direction = "up" if pitch_z < 0 else "down"

            # ── Anti-spoofing checks ──────────────────────────────────────────
            # 1. 3D depth: real faces have visible Z spread; flat screens don't.
            z_range = _face_z_range(landmarks)
            spoof_signals["zRange"] = round(z_range, 4)
            if z_range < FLAT_FACE_Z_RANGE_THRESHOLD:
                spoof_reasons.append("flat_face")

            # 2. Moiré / display artifacts: phone screens leave a frequency-domain
            # fingerprint on the captured image.
            face_crop = _crop_to_face(frame, landmarks)
            moire = _moire_score(face_crop)
            spoof_signals["moireRatio"] = round(moire, 3)
            if moire > MOIRE_PEAK_RATIO_THRESHOLD:
                spoof_reasons.append("screen_moire")

            # 3. Specular reflection structure: live skin has many small specular
            # highlights; flat screens have a few large uniform bright regions.
            bright_regions = _specular_uniformity(face_crop)
            spoof_signals["brightRegions"] = bright_regions
            if 0 < bright_regions < SPECULAR_MIN_BRIGHT_REGIONS:
                spoof_reasons.append("uniform_reflection")

            # 4. Sharpness Check: screens often appear blurry or lose skin pore detail
            # sharpness = _sharpness_score(face_crop)
            # spoof_signals["sharpness"] = round(sharpness, 2)
            # if sharpness < SHARPNESS_THRESHOLD:
            #     spoof_reasons.append("low_texture_detail")

            # # 5. Noise Analysis: check for digital smoothness typical of replayed video
            # noise = _estimate_noise(face_crop)
            # spoof_signals["noiseLevel"] = round(noise, 3)
            # if noise < MIN_SENSOR_NOISE_LEVEL:
            #     spoof_reasons.append("unnatural_smoothness")

        strong_hits = [r for r in spoof_reasons if r in STRONG_SPOOF_REASONS]
        weak_hits = [r for r in spoof_reasons if r not in STRONG_SPOOF_REASONS]
        spoof_detected = bool(strong_hits) or len(weak_hits) >= MIN_WEAK_SIGNALS_FOR_SPOOF
        return {
            "eyesClosed": eyes_closed,
            "eyeAspectRatio": round(ear, 3),
            "headDirection": head_direction,
            "faceDetected": face_detected,
            "spoofDetected": spoof_detected,
            "spoofReasons": spoof_reasons if spoof_detected else [],
            "spoofSignals": spoof_signals,
            "spoofDiagnostics": spoof_reasons,
            "frameHash": _calculate_frame_hash(frame) if face_detected else None,
            "landmarks": [[lm.x, lm.y, lm.z] for lm in landmarks] if results.multi_face_landmarks else None
        }
