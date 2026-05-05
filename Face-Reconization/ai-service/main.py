import os
os.environ['PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION'] = 'python'

import io
import random
import re
import secrets
import shutil
import sys
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
import uvicorn

from liveness import LivenessDetector
from face_verification import verify_faces

# Fix for Windows console encoding issues
if sys.stdout.encoding != 'utf-8':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

liveness_detector = LivenessDetector()

# ── Liveness session state ────────────────────────────────────────────────────
# In-memory per-session state. Each session gets a server-issued random
# challenge order + token; the WebSocket only accepts frames bound to a known
# session. Production: move to Redis with TTLs, since this won't survive
# multiple workers or restarts.
LIVENESS_SESSIONS: Dict[str, dict] = {}

# Pool of challenges the user may be asked to perform. The server samples
# CHALLENGE_COUNT of these in random order per session, so a pre-recorded
# video can't satisfy the (unpredictable) sequence.
CHALLENGE_POOL = ["blink", "lookLeft", "lookRight", "lookUp", "lookDown"]
CHALLENGE_COUNT = 3

# Timing bounds. A genuine human moves through this much faster than a panicky
# attacker fishing through a recorded video — but slower than the speed-of-bit
# replay the entire video at once. Outside this window → reject.
MIN_SESSION_SECONDS = 3.5
MAX_SESSION_SECONDS = 60.0
MAX_PER_STEP_SECONDS = 12.0
MIN_FRAMES_PROCESSED = 8

# How many spoof-flagged frames it takes to fail the session. One flagged frame
# could be a transient FFT misfire; a sustained burst is the real signal.
SPOOF_FRAME_LIMIT = 2
SESSION_TTL_SECONDS = 300

# ── Retry tracker ─────────────────────────────────────────────────────────────
# Per-clientId failed-attempt counter. After MAX_RETRIES failures the user is
# locked out of automated verification and must use the manual flow. A success
# resets the counter. The window resets after RETRY_TTL_SECONDS so an honest
# user who comes back later isn't permanently barred.
MAX_RETRIES = 3
RETRY_TTL_SECONDS = 24 * 60 * 60  # 24h
RETRY_TRACKER: Dict[str, dict] = {}


def _gc_sessions() -> None:
    cutoff = time.time() - SESSION_TTL_SECONDS
    stale = [sid for sid, s in LIVENESS_SESSIONS.items() if s["startedAt"] < cutoff]
    for sid in stale:
        LIVENESS_SESSIONS.pop(sid, None)


def _gc_retry_tracker() -> None:
    cutoff = time.time() - RETRY_TTL_SECONDS
    stale = [cid for cid, e in RETRY_TRACKER.items() if e["lastAt"] < cutoff]
    for cid in stale:
        RETRY_TRACKER.pop(cid, None)


def _retry_state(client_id: Optional[str]) -> dict:
    """Snapshot of a client's retry state. Returns zeroed defaults for unknown
    clients so callers don't need to special-case them."""
    if not client_id:
        return {"attempts": 0, "maxAttempts": MAX_RETRIES,
                "remaining": MAX_RETRIES, "requiresManualVerification": False,
                "reason": "No client ID provided."}
    entry = RETRY_TRACKER.get(client_id)
    attempts = entry["count"] if entry else 0
    
    remaining = max(MAX_RETRIES - attempts, 0)
    locked = attempts >= MAX_RETRIES
    
    reason = "Ready for verification."
    if locked:
        reason = "Maximum retry attempts reached. Please contact support for manual verification."
    elif attempts > 0:
        reason = f"Verification failed previously. You have {remaining} attempts left before lockout."

    data = {
        "attempts": attempts,
        "maxAttempts": MAX_RETRIES,
        "remaining": remaining,
        "requiresManualVerification": locked,
        "reason": reason
    }
    return data


def _is_locked(client_id: Optional[str]) -> bool:
    if not client_id:
        return False
    entry = RETRY_TRACKER.get(client_id)
    return bool(entry and entry["count"] >= MAX_RETRIES)


def _consume_attempt(session: dict) -> None:
    """Charge one failed attempt against the session's bound clientId — but only
    once per session, regardless of how many failure paths fire (WS abort +
    /liveness/complete + /analyze can all touch the same session). Without
    this guard a single failure could cost the user multiple retries."""
    if session.get("attemptCounted"):
        return
    client_id = session.get("clientId")
    if not client_id:
        session["attemptCounted"] = True
        return
    entry = RETRY_TRACKER.setdefault(
        client_id, {"count": 0, "firstAt": time.time(), "lastAt": time.time()}
    )
    entry["count"] += 1
    entry["lastAt"] = time.time()
    session["attemptCounted"] = True


def _reset_attempts(client_id: Optional[str]) -> None:
    if client_id:
        RETRY_TRACKER.pop(client_id, None)


class StepCompletePayload(BaseModel):
    sessionId: str
    step: str


class CompletePayload(BaseModel):
    sessionId: str


class StartPayload(BaseModel):
    clientId: Optional[str] = None

# Persistent storage for verification artifacts. Each /analyze call gets its
# own subdirectory keyed by verification id, so files don't collide and can
# be downloaded later.
VERIFICATIONS_DIR = Path("verifications")
VERIFICATIONS_DIR.mkdir(exist_ok=True)

# Used to construct absolute download URLs returned to the client. Override
# via env var if the service is reachable on a different host/port.
PUBLIC_BASE_URL = os.getenv("AI_SERVICE_PUBLIC_URL", "http://localhost:8000")

# Reject anything that isn't a flat alphanum/dash/underscore/dot path segment.
SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9_.-]+$")


def _safe_extension(filename: Optional[str], default: str) -> str:
    if not filename:
        return default
    ext = Path(filename).suffix.lower()
    return ext if ext in {".jpg", ".jpeg", ".png", ".webp"} else default


@app.get("/")
async def root():
    return {"status": "ai-service running", "version": "1.0.0"}


@app.get("/verification/state")
async def verification_state(clientId: Optional[str] = None):
    """Lets the client hydrate retry state on mount so it can show the manual-
    verification gate immediately instead of starting a session that will fail."""
    _gc_retry_tracker()
    return _retry_state(clientId)


@app.post("/liveness/start")
async def start_liveness_session(payload: Optional[StartPayload] = None):
    """Issue a new liveness session: server-picked random challenge order and
    a one-time session token. The client must use this token on the WebSocket
    and on /liveness/complete — without it the session can't be verified.

    Bound to a clientId for retry accounting: if the client has already burned
    MAX_RETRIES attempts, we refuse to start a new session and signal that they
    must fall back to manual verification."""
    _gc_sessions()
    _gc_retry_tracker()
    client_id = payload.clientId if payload else None
    if _is_locked(client_id):
        # 429 = too many attempts. Body carries the manual-verification flag
        # so the frontend can route the user without parsing error strings.
        raise HTTPException(
            status_code=429,
            detail={
                "error": "retries_exhausted",
                **_retry_state(client_id),
            },
        )

    session_id = secrets.token_urlsafe(16)
    challenges = random.sample(CHALLENGE_POOL, CHALLENGE_COUNT)
    LIVENESS_SESSIONS[session_id] = {
        "challenges": challenges,
        "completedSteps": [],
        "startedAt": time.time(),
        "lastStepAt": time.time(),
        "framesProcessed": 0,
        "spoofFrames": 0,
        "spoofReasons": set(),
        "consumed": False,
        "lastFrameHash": None,
        "lastLandmarks": None,
        "lastFrameTime": 0,
        "clientId": client_id,
        "attemptCounted": False,
    }
    return {
        "sessionId": session_id,
        "challenges": challenges,
        "minSeconds": MIN_SESSION_SECONDS,
        "maxSeconds": MAX_SESSION_SECONDS,
        "maxPerStepSeconds": MAX_PER_STEP_SECONDS,
        **_retry_state(client_id),
    }


@app.post("/liveness/step")
async def record_liveness_step(payload: StepCompletePayload):
    """Client reports a completed step. Server enforces the expected order."""
    session = LIVENESS_SESSIONS.get(payload.sessionId)
    if session is None:
        raise HTTPException(status_code=404, detail="unknown_session")
    if session["consumed"]:
        raise HTTPException(status_code=410, detail="session_consumed")

    expected_idx = len(session["completedSteps"])
    if expected_idx >= len(session["challenges"]):
        raise HTTPException(status_code=400, detail="no_more_steps")
    expected = session["challenges"][expected_idx]
    if payload.step != expected:
        # Out-of-order step = either a UI bug or someone replaying a captured flow
        # against a freshly issued sequence. Either way: kill the session.
        session["spoofReasons"].add("out_of_order_step")
        raise HTTPException(status_code=400, detail="wrong_step")

    now = time.time()
    if now - session["lastStepAt"] > MAX_PER_STEP_SECONDS:
        session["spoofReasons"].add("step_timeout")
        raise HTTPException(status_code=408, detail="step_timeout")

    session["completedSteps"].append(payload.step)
    session["lastStepAt"] = now
    return {"ok": True, "completed": len(session["completedSteps"]),
            "total": len(session["challenges"])}


@app.post("/liveness/complete")
async def complete_liveness_session(payload: CompletePayload):
    """Final gate. Validates timing, completeness, and spoof state. Single-use:
    the session is consumed regardless of outcome so a captured response can't
    be replayed."""
    session = LIVENESS_SESSIONS.get(payload.sessionId)
    if session is None:
        raise HTTPException(status_code=404, detail="unknown_session")
    if session["consumed"]:
        raise HTTPException(status_code=410, detail="session_consumed")
    session["consumed"] = True

    elapsed = time.time() - session["startedAt"]
    reasons: List[str] = []

    if elapsed < MIN_SESSION_SECONDS:
        reasons.append("session_too_fast")
    if elapsed > MAX_SESSION_SECONDS:
        reasons.append("session_too_slow")
    if session["framesProcessed"] < MIN_FRAMES_PROCESSED:
        reasons.append("insufficient_frames")
    if session["completedSteps"] != session["challenges"]:
        reasons.append("incomplete_challenges")
    if session["spoofFrames"] >= SPOOF_FRAME_LIMIT:
        reasons.append("spoof_detected")
    reasons.extend(sorted(session["spoofReasons"]))

    verified = not reasons
    if not verified:
        # Liveness gate failed → charge an attempt against this clientId. The
        # WS handler may have already done this for spoof aborts; the
        # _consume_attempt guard makes that safe.
        _consume_attempt(session)
    return {
        "verified": verified,
        "reasons": reasons,
        "elapsedSeconds": round(elapsed, 2),
        "framesProcessed": session["framesProcessed"],
        "spoofFrames": session["spoofFrames"],
        **_retry_state(session.get("clientId")),
    }


@app.websocket("/ws/liveness")
async def websocket_endpoint(websocket: WebSocket):
    """Frame-by-frame liveness analysis bound to a server-issued session.
    Without a valid session token the connection is closed immediately."""
    session_id = websocket.query_params.get("sessionId")
    session = LIVENESS_SESSIONS.get(session_id) if session_id else None
    if session is None or session["consumed"]:
        await websocket.close(code=4401)  # 4xxx = application close codes
        return

    await websocket.accept()
    print(f"Client connected to liveness WebSocket [session {session_id}]")
    try:
        while True:
            data = await websocket.receive_bytes()
            now = time.time()
            
            # Rate limiting: detect frame injection (bursts > 30fps)
            if session["lastFrameTime"] > 0 and (now - session["lastFrameTime"]) < 0.03:
                continue 

            # Hard cap: stop processing once max session duration elapses.
            if now - session["startedAt"] > MAX_SESSION_SECONDS:
                session["spoofReasons"].add("session_too_slow")
                _consume_attempt(session)
                await websocket.send_json({
                    "spoofDetected": True,
                    "spoofReasons": ["session_too_slow"],
                    "sessionExpired": True,
                })
                break

            result = liveness_detector.process_frame(data)
            
            # ── Frame-to-frame uniqueness ──
            current_hash = result.get("frameHash")
            if current_hash and current_hash == session["lastFrameHash"]:
                result["spoofDetected"] = True
                result["spoofReasons"] = result.get("spoofReasons", []) + ["duplicate_frame"]
            
            session["lastFrameHash"] = current_hash
            session["lastFrameTime"] = now

            session["framesProcessed"] += 1
            if result.get("spoofDetected"):
                session["spoofFrames"] += 1
                for r in result.get("spoofReasons", []):
                    session["spoofReasons"].add(r)
                # Charge the attempt on the first per-frame spoof flag. The
                # frontend treats any spoofDetected frame as fatal and closes
                # the WebSocket immediately, so if we wait for SPOOF_FRAME_LIMIT
                # the disconnect arrives first and we never count the failure.
                # _consume_attempt is dedup'd by `attemptCounted`, so multiple
                # spoof frames in the same session won't double-charge.
                _consume_attempt(session)
            # Always tell the client the *cumulative* spoof state so the UI can
            # abort early instead of waiting for /liveness/complete to fail.
            result["sessionSpoofFrames"] = session["spoofFrames"]
            result["sessionAborted"] = session["spoofFrames"] >= SPOOF_FRAME_LIMIT
            await websocket.send_json(result)

            if session["spoofFrames"] >= SPOOF_FRAME_LIMIT:
                # Already charged above on first spoof; just break out.
                break
    except WebSocketDisconnect:
        print(f"Client disconnected [session {session_id}]")


@app.post("/analyze")
async def analyze_faces(
    selfie: UploadFile = File(...),
    idCard: UploadFile = File(...),
    clientId: Optional[str] = Form(None),
):
    _gc_retry_tracker()
    # Clients that have already exhausted their retries are blocked from
    # spending more compute on /analyze. They must take the manual path.
    if _is_locked(clientId):
        raise HTTPException(
            status_code=429,
            detail={"error": "retries_exhausted", **_retry_state(clientId)},
        )

    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    verification_id = f"{timestamp}_{uuid.uuid4().hex[:8]}"
    session_dir = VERIFICATIONS_DIR / verification_id
    session_dir.mkdir(parents=True, exist_ok=True)

    selfie_name = f"selfie{_safe_extension(selfie.filename, '.jpg')}"
    id_card_name = f"idcard{_safe_extension(idCard.filename, '.jpg')}"
    selfie_path = session_dir / selfie_name
    id_card_path = session_dir / id_card_name

    with open(selfie_path, "wb") as buffer:
        shutil.copyfileobj(selfie.file, buffer)
    with open(id_card_path, "wb") as buffer:
        shutil.copyfileobj(idCard.file, buffer)

    try:
        result = verify_faces(str(selfie_path), str(id_card_path))
    finally:
        # Identity images are not retained. The session dir exists only as a
        # working area for DeepFace + OCR, which need filesystem paths.
        shutil.rmtree(session_dir, ignore_errors=True)

    result["verificationId"] = verification_id

    # Update retry state based on outcome. Match → success → reset the
    # counter so the user is back to a clean slate. No match → another
    # failed attempt counts toward the retry cap. The /analyze call has no
    # session to dedupe against, so we charge directly.
    if clientId:
        if result.get("match"):
            _reset_attempts(clientId)
        else:
            entry = RETRY_TRACKER.setdefault(
                clientId, {"count": 0, "firstAt": time.time(), "lastAt": time.time()}
            )
            entry["count"] += 1
            entry["lastAt"] = time.time()
    result.update(_retry_state(clientId))
    return result


@app.get("/verifications/{verification_id}/{filename}")
async def download_verification_image(verification_id: str, filename: str):
    if not SAFE_NAME_RE.match(verification_id) or not SAFE_NAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid path")
    file_path = VERIFICATIONS_DIR / verification_id / filename
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(file_path, filename=filename)


@app.get("/verifications")
async def list_verifications():
    if not VERIFICATIONS_DIR.exists():
        return []
    sessions = []
    for d in sorted(VERIFICATIONS_DIR.iterdir(), reverse=True):
        if not d.is_dir():
            continue
        files = sorted(f.name for f in d.iterdir() if f.is_file())
        # Prefer the cropped ID face when present; fall back to the full ID.
        id_face = next((f for f in files if f.startswith("idcard_face")), None)
        id_full = next((f for f in files if f.startswith("idcard") and not f.startswith("idcard_face")), None)
        sessions.append({
            "verificationId": d.name,
            "files": files,
            "images": {
                kind: f"{PUBLIC_BASE_URL}/verifications/{d.name}/{name}"
                for kind, name in (
                    ("selfie", next((f for f in files if f.startswith("selfie")), None)),
                    ("idCard", id_face or id_full),
                ) if name
            },
        })
    return sessions


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
