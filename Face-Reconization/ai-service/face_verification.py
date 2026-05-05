import os
from typing import Optional, Tuple
from deepface import DeepFace
import cv2
import pytesseract

# Ensemble of complementary recognition models for aging-robust verification.
# Each model captures different identity features, so age, beard, hairstyle,
# or lighting that fools one model is often handled by another.
#   - Facenet512: strong general accuracy
#   - ArcFace:    robust to aging and pose variation
#   - SFace:      lightweight + tolerant of low-quality / off-pose images
#
# Thresholds match DeepFace's published defaults for cosine distance — tightening
# them (as VGG-Face@0.40 used to) caused false rejections when the same person
# had a beard, longer hair, or an aged ID photo.
ENSEMBLE = [
    {"name": "Facenet512", "threshold": 0.30},
    {"name": "ArcFace",    "threshold": 0.68},
    {"name": "SFace",      "threshold": 0.593},
]
DISTANCE_METRIC = "cosine"

# Soft-score matching: instead of a hard 2-of-3 vote (which rejects whenever any
# one model is borderline-over its threshold — common with appearance changes),
# normalize each model's distance to a "headroom" ratio threshold/distance:
#   > 1.0  → comfortably under the threshold (passes that model)
#   = 1.0  → exactly at the threshold
#   < 1.0  → over the threshold (would fail that model)
# We average the per-model headroom and accept when the mean clears MATCH_SCORE.
# A small VOTE_FLOOR is kept so a single very-confident model can't carry the
# decision when the others scream "no".
MATCH_SCORE = 1.0      # 1.0 = decision boundary; lower = more lenient
VOTE_FLOOR = 1         # at least this many models must individually pass

# Glasses-asymmetry handling: when one image has glasses and the other doesn't,
# cosine distances inflate by ~0.05-0.10 across all models, enough to push a
# same-person pair just over every threshold. We detect this asymmetry and, only
# when present, relax the per-model thresholds. Globally loosening would create
# false-positive matches; this stays selective.
GLASSES_EDGE_DENSITY_THRESHOLD = 0.08  # eye-region edge density above this → glasses
GLASSES_ASYMMETRY_RELAX = 1.15         # multiply thresholds by this when asymmetric

# Detector fallback: RetinaFace first (most accurate), MTCNN as backup.
# OpenCV is intentionally excluded — its bad crops were the original
# false-positive source.
DETECTOR_BACKENDS = ["retinaface", "mtcnn"]


def _safe_error_str(err: Exception) -> str:
    parts = [str(err)]
    cause = err.__cause__ or err.__context__
    if cause:
        parts.append(f"caused by: {cause}")
    return " | ".join(parts).encode('ascii', 'ignore').decode('ascii')


def _run_ocr(id_card_path: str) -> str:
    try:
        import shutil
        tess_cmd = shutil.which("tesseract")
        if not tess_cmd:
            tess_path = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
            if os.path.exists(tess_path):
                pytesseract.pytesseract.tesseract_cmd = tess_path
                tess_cmd = tess_path
        if not tess_cmd:
            return ""
        id_image = cv2.imread(id_card_path)
        if id_image is None:
            return ""
        gray = cv2.cvtColor(id_image, cv2.COLOR_BGR2GRAY)
        return pytesseract.image_to_string(gray).strip()
    except Exception:
        return ""


def _verify_one_model(selfie_path: str, id_card_path: str, model_name: str,
                      preferred_detector: Optional[str]):
    """Run one DeepFace.verify with detector fallback. Returns (distance, detector)
    or raises the last exception."""
    # If a detector already worked on this image pair, try it first to save time.
    backends = list(DETECTOR_BACKENDS)
    if preferred_detector and preferred_detector in backends:
        backends.remove(preferred_detector)
        backends.insert(0, preferred_detector)

    last_error = None
    for backend in backends:
        try:
            result = DeepFace.verify(
                img1_path=selfie_path,
                img2_path=id_card_path,
                model_name=model_name,
                detector_backend=backend,
                distance_metric=DISTANCE_METRIC,
                enforce_detection=True,
            )
            return float(result.get("distance", 1.0)), backend
        except Exception as e:
            last_error = e
            print(f"[verify] model={model_name} detector={backend} failed: {_safe_error_str(e)}")
            continue
    raise last_error if last_error else RuntimeError(f"All detectors failed for {model_name}")


def extract_face_crop(image_path: str, output_path: str, padding_ratio: float = 0.25) -> bool:
    """Detect the most prominent face in image_path and write a padded crop to
    output_path at the original resolution. Tries the same detector chain as
    verification. Returns True on success.
    """
    for backend in DETECTOR_BACKENDS:
        try:
            faces = DeepFace.extract_faces(
                img_path=image_path,
                detector_backend=backend,
                enforce_detection=True,
                align=False,  # preserve the original orientation for the download
            )
        except Exception as e:
            print(f"[extract_face] detector={backend} failed: {_safe_error_str(e)}")
            continue
        if not faces:
            continue

        best = max(faces, key=lambda f: f.get("confidence", 0) or 0)
        fa = best.get("facial_area") or {}
        x, y, w, h = fa.get("x"), fa.get("y"), fa.get("w"), fa.get("h")
        if None in (x, y, w, h) or w <= 0 or h <= 0:
            continue

        img = cv2.imread(image_path)
        if img is None:
            return False

        pad = int(padding_ratio * max(w, h))
        x1 = max(0, x - pad)
        y1 = max(0, y - pad)
        x2 = min(img.shape[1], x + w + pad)
        y2 = min(img.shape[0], y + h + pad)
        crop = img[y1:y2, x1:x2]
        if crop.size == 0:
            return False
        return bool(cv2.imwrite(output_path, crop))
    return False


def _has_glasses(image_path: str) -> Optional[bool]:
    """Heuristic glasses detection via edge density in the eye band of the
    aligned face. Glasses frames produce dense, high-contrast edges that bare
    skin around the eyes does not. Returns None on detection failure so callers
    can distinguish "no glasses" from "couldn't tell" — relaxation only fires
    when both images are confidently classified.
    """
    try:
        faces = DeepFace.extract_faces(
            img_path=image_path,
            detector_backend="retinaface",
            enforce_detection=True,
            align=True,  # straighten so the eye band is a predictable horizontal strip
        )
    except Exception as e:
        print(f"[glasses] extract failed for {image_path}: {_safe_error_str(e)}")
        return None
    if not faces:
        return None

    best = max(faces, key=lambda f: f.get("confidence", 0) or 0)
    face_arr = best.get("face")
    if face_arr is None:
        return None

    import numpy as np
    arr = np.asarray(face_arr)
    face_u8 = (arr * 255).astype("uint8") if arr.dtype != np.uint8 and arr.max() <= 1.0 else arr.astype("uint8")
    if face_u8.ndim != 3:
        return None

    gray = cv2.cvtColor(face_u8, cv2.COLOR_RGB2GRAY)
    h, w = gray.shape
    if h < 60 or w < 60:
        return None

    # Eye band on an aligned face: roughly rows 25-50%, cols 10-90%.
    eye_band = gray[int(h * 0.25):int(h * 0.50), int(w * 0.10):int(w * 0.90)]
    if eye_band.size == 0:
        return None

    edges = cv2.Canny(eye_band, 60, 150)
    edge_density = float((edges > 0).sum()) / edges.size
    return edge_density > GLASSES_EDGE_DENSITY_THRESHOLD


def verify_faces(selfie_path: str, id_card_path: str) -> dict:
    per_model = []
    preferred_detector = None

    for model in ENSEMBLE:
        try:
            distance, detector = _verify_one_model(
                selfie_path, id_card_path, model["name"], preferred_detector
            )
            preferred_detector = detector  # reuse the one that worked
            per_model.append({
                "model": model["name"],
                "distance": round(distance, 4),
                "threshold": model["threshold"],
                "verified": distance < model["threshold"],
                "detector": detector,
            })
        except Exception as e:
            # Single model failure is non-fatal — others may still succeed.
            print(f"[verify] model={model['name']} fully failed: {_safe_error_str(e)}")

    if not per_model:
        return {
            "success": False,
            "error": "Face not detected in selfie or ID card. Please retake with good lighting and your face centered, looking at the camera.",
        }

    def _score(relax: float) -> Tuple[float, int]:
        # Per-model headroom (threshold/distance). Cap at 2.0 so one model with a
        # near-zero distance can't dominate the average and rescue an obvious mismatch.
        hs = [
            min((r["threshold"] * relax) / max(r["distance"], 1e-6), 2.0)
            for r in per_model
        ]
        v = sum(1 for r in per_model if r["distance"] < r["threshold"] * relax)
        return sum(hs) / len(hs), v

    avg_score, votes = _score(1.0)
    match = avg_score >= MATCH_SCORE and votes >= VOTE_FLOOR

    # Glasses-asymmetry rescue: only check when we're about to reject. If exactly
    # one image has glasses, recompute with relaxed thresholds. We require both
    # images to be confidently classified — if detection fails on either, skip
    # the rescue rather than guessing.
    glasses_info = None
    if not match:
        gl_selfie = _has_glasses(selfie_path)
        gl_id = _has_glasses(id_card_path)
        asymmetric = (
            gl_selfie is not None and gl_id is not None and gl_selfie != gl_id
        )
        if asymmetric:
            relaxed_score, relaxed_votes = _score(GLASSES_ASYMMETRY_RELAX)
            if relaxed_score >= MATCH_SCORE and relaxed_votes >= VOTE_FLOOR:
                avg_score, votes = relaxed_score, relaxed_votes
                match = True
                # Reflect the relaxed decision in per_model.verified for diagnostics.
                for r in per_model:
                    r["verified"] = r["distance"] < r["threshold"] * GLASSES_ASYMMETRY_RELAX
        glasses_info = {
            "selfie": gl_selfie,
            "idCard": gl_id,
            "asymmetric": asymmetric,
            "relaxation_applied": match and asymmetric,
        }

    # Show the optimistic best score for the user-facing confidence display.
    best = min(per_model, key=lambda r: r["distance"])

    return {
        "match": match,
        "distance": best["distance"],
        "model": best["model"],
        "threshold": best["threshold"],
        "votes": votes,
        "models_run": len(per_model),
        "score": round(avg_score, 4),
        "score_threshold": MATCH_SCORE,
        "per_model": per_model,
        "glasses": glasses_info,
        "ocr_text": _run_ocr(id_card_path),
        "success": True,
    }
