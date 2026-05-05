import React, { useRef, useState, useEffect, useCallback } from "react";
import Webcam from "react-webcam";
import {
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Eye,
} from "lucide-react";

// Step metadata is keyed by id; the *order* and *which* steps run is decided
// by the server per session (see /liveness/start) so a recorded video can't
// match a known sequence.
const STEP_META = {
  blink:     { label: "Blink your eyes",     icon: Eye },
  lookLeft:  { label: "Turn your head LEFT", icon: ArrowLeft },
  lookRight: { label: "Turn your head RIGHT", icon: ArrowRight },
  lookUp:    { label: "Tilt your head UP",   icon: ArrowUp },
  lookDown:  { label: "Tilt your head DOWN", icon: ArrowDown },
};

const FRAMES_TO_CONFIRM = 2;
const CAPTURE_DELAY_SECONDS = 4;
const AI_SERVICE_URL = "http://localhost:8000";

const LivenessCheck = ({ onCapture, onCancel }) => {
  const webcamRef = useRef(null);
  const wsRef = useRef(null);
  const matchCountRef = useRef(0);
  // Blink state machine: open -> closed -> open. Latched at 'done' so the
  // 2-frame debounce can still confirm it on the following frame.
  const blinkPhaseRef = useRef("need_open");

  // Server-issued session: the challenge order and the token we must echo back
  // on /liveness/complete are decided server-side. We can't fake "passed" anymore.
  const [session, setSession] = useState(null);  // { sessionId, challenges }
  const [stepIndex, setStepIndex] = useState(0);
  const [livenessPassed, setLivenessPassed] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [warning, setWarning] = useState(null);
  const [countdown, setCountdown] = useState(null);
  const [aborted, setAborted] = useState(null);  // string reason or null

  const logEvent = useCallback(async (step, status) => {
    if (!session) return;
    try {
      await fetch("http://localhost:3005/api/liveness/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.sessionId, step, status }),
      });
    } catch {
      // best-effort logging; never block the flow
    }
  }, [session]);

  const captureImage = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) onCapture(imageSrc);
  }, [onCapture]);

  // Bootstrap: ask the server for a fresh challenge sequence + token.
  useEffect(() => {
    let cancelled = false;
    fetch(`${AI_SERVICE_URL}/liveness/start`, { method: "POST" })
      .then((r) => r.json())
      .then((data) => { if (!cancelled) setSession(data); })
      .catch(() => {
        if (!cancelled) setAborted("Could not start liveness session.");
      });
    return () => { cancelled = true; };
  }, []);

  // Notify the server when each step is completed. Server enforces ordering
  // and will reject if it doesn't match the issued sequence.
  const reportStep = useCallback(async (stepId) => {
    if (!session) return false;
    try {
      const r = await fetch(`${AI_SERVICE_URL}/liveness/step`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.sessionId, step: stepId }),
      });
      return r.ok;
    } catch {
      return false;
    }
  }, [session]);

  const finalizeSession = useCallback(async () => {
    if (!session) return false;
    try {
      const r = await fetch(`${AI_SERVICE_URL}/liveness/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.sessionId }),
      });
      const data = await r.json();
      if (!data.verified) {
        setAborted(`Liveness rejected: ${data.reasons?.join(", ") || "unknown"}`);
        return false;
      }
      return true;
    } catch {
      setAborted("Could not verify liveness session.");
      return false;
    }
  }, [session]);

  // Returns true once the user has completed an open->closed->open blink.
  // Latches at 'done' so it stays true on subsequent frames.
  const checkBlink = useCallback((result) => {
    const phase = blinkPhaseRef.current;
    if (phase === "done") return true;
    if (phase === "need_open" && !result.eyesClosed) {
      blinkPhaseRef.current = "need_close";
    } else if (phase === "need_close" && result.eyesClosed) {
      blinkPhaseRef.current = "need_reopen";
    } else if (phase === "need_reopen" && !result.eyesClosed) {
      blinkPhaseRef.current = "done";
      return true;
    }
    return false;
  }, []);

  const matchStep = useCallback(
    (stepId, result) => {
      switch (stepId) {
        case "blink":
          return checkBlink(result);
        case "lookLeft":
          return result.headDirection === "left";
        case "lookRight":
          return result.headDirection === "right";
        case "lookUp":
          return result.headDirection === "up";
        case "lookDown":
          return result.headDirection === "down";
        default:
          return false;
      }
    },
    [checkBlink],
  );

  // Open WebSocket once we have a session — the URL carries the token.
  useEffect(() => {
    if (!session) return;
    const ws = new WebSocket(
      `ws://localhost:8000/ws/liveness?sessionId=${encodeURIComponent(session.sessionId)}`
    );
    ws.onopen = () => setWsConnected(true);
    ws.onclose = (e) => {
      setWsConnected(false);
      // 4401 = server rejected our session token (expired / unknown / consumed)
      if (e.code === 4401) setAborted("Session token rejected by server.");
    };
    wsRef.current = ws;
    return () => {
      if (ws.readyState === 1) ws.close();
    };
  }, [session]);

  // Re-bind onmessage so it always sees the latest step state
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || !session) return;

    ws.onmessage = (event) => {
      let result;
      try {
        result = JSON.parse(event.data);
      } catch {
        return;
      }

      // Server flagged a presentation attack → abort immediately, do NOT
      // proceed to capture. This is the replay-attack defense path.
      if (result.sessionAborted || result.spoofDetected) {
        const reasons = (result.spoofReasons || []).join(", ") || "spoof_detected";
        setAborted(`Spoof detected: ${reasons}`);
        try { ws.close(); } catch { /* ignore */ }
        return;
      }

      if (!result.faceDetected) {
        setWarning("Face not detected. Please position your face clearly.");
        matchCountRef.current = 0;
        return;
      }
      setWarning(null);

      const stepId = session.challenges[stepIndex];
      if (!stepId || livenessPassed) return;

      if (matchStep(stepId, result)) {
        matchCountRef.current += 1;
        if (matchCountRef.current >= FRAMES_TO_CONFIRM) {
          matchCountRef.current = 0;
          // Tell the server this step is done; it enforces ordering. If the
          // server rejects, the final /liveness/complete call will fail.
          reportStep(stepId);
          logEvent(stepId, "passed");
          if (stepIndex + 1 >= session.challenges.length) {
            setLivenessPassed(true);
            setCountdown(CAPTURE_DELAY_SECONDS);
            logEvent("liveness", "completed");
          } else {
            setStepIndex(stepIndex + 1);
          }
        }
      } else {
        matchCountRef.current = 0;
      }
    };
  }, [stepIndex, livenessPassed, logEvent, captureImage, matchStep, reportStep, session]);

  // Countdown -> finalize on the server -> capture only if verified.
  useEffect(() => {
    if (!livenessPassed || countdown === null) return;
    if (countdown <= 0) {
      let cancelled = false;
      const t = setTimeout(() => {
        finalizeSession().then((ok) => { if (!cancelled && ok) captureImage(); });
      }, 0);
      return () => { cancelled = true; clearTimeout(t); };
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [livenessPassed, countdown, captureImage, finalizeSession]);

  // Frame sending loop (5 FPS). Stops once the session is aborted so we don't
  // keep streaming after a spoof flag.
  useEffect(() => {
    if (!wsConnected || livenessPassed || aborted) return;
    const interval = setInterval(() => {
      if (
        webcamRef.current &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN
      ) {
        const imageSrc = webcamRef.current.getScreenshot();
        if (imageSrc) {
          fetch(imageSrc)
            .then((res) => res.blob())
            .then((blob) => wsRef.current.send(blob))
            .catch(() => {});
        }
      }
    }, 200);
    return () => clearInterval(interval);
  }, [wsConnected, livenessPassed, aborted]);

  const challenges = session?.challenges ?? [];
  const currentStepId = challenges[stepIndex];
  const currentStep = currentStepId ? STEP_META[currentStepId] : null;
  const StepIcon = currentStep?.icon ?? Eye;
  const progress = livenessPassed ? challenges.length : stepIndex;

  return (
    <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-lg">
      <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-4">
        Liveness Check
      </h2>

      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black mb-6">
        <Webcam
          audio={false}
          ref={webcamRef}
          mirrored
          screenshotFormat="image/jpeg"
          videoConstraints={{ facingMode: "user" }}
          className="w-full h-full object-cover"
        />

        <div className="absolute inset-0 border-[6px] border-dashed border-indigo-500/50 rounded-[40%] m-8 animate-pulse pointer-events-none"></div>

        <div className="absolute top-4 right-4 flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-sm">
          <div
            className={`w-2.5 h-2.5 rounded-full ${wsConnected ? "bg-green-500" : "bg-red-500"}`}
          ></div>
          <span className="text-white text-xs font-medium">
            {wsConnected ? "Live" : "Connecting..."}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 mb-4 w-full">
        {challenges.map((id, i) => (
          <div
            key={`${id}-${i}`}
            className={`h-1.5 flex-1 rounded-full transition-colors ${
              i < progress
                ? "bg-green-500"
                : i === progress
                  ? "bg-indigo-500"
                  : "bg-gray-200 dark:bg-gray-700"
            }`}
          />
        ))}
      </div>

      <div
        className={`flex items-center gap-3 p-4 rounded-xl w-full ${
          aborted
            ? "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400"
            : livenessPassed
              ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400"
              : warning
                ? "bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400"
                : "bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400"
        }`}
      >
        {aborted ? (
          <AlertCircle className="w-6 h-6 flex-shrink-0" />
        ) : livenessPassed ? (
          <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
        ) : warning ? (
          <AlertCircle className="w-6 h-6 flex-shrink-0" />
        ) : (
          <StepIcon className="w-6 h-6 flex-shrink-0 animate-bounce" />
        )}
        <div className="font-medium">
          {aborted ? (
            <>
              <p>Verification stopped.</p>
              <p className="text-sm mt-1 opacity-80">{aborted}</p>
            </>
          ) : livenessPassed ? (
            <>
              <p>
                Liveness confirmed! Hold still and look directly at the camera.
              </p>
              <p className="text-sm mt-1 opacity-80">
                Capturing your selfie in {countdown ?? CAPTURE_DELAY_SECONDS}
                s...
              </p>
            </>
          ) : warning ? (
            <p>{warning}</p>
          ) : currentStep ? (
            <p>
              Step {stepIndex + 1} of {challenges.length}: {currentStep.label}
            </p>
          ) : (
            <p>Starting liveness session...</p>
          )}
        </div>
      </div>

      <button
        onClick={onCancel}
        className="mt-6 px-6 py-2.5 text-sm font-semibold text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
      >
        Cancel Verification
      </button>
    </div>
  );
};

export default LivenessCheck;
