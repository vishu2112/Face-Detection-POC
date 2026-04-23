import React, { useEffect, useRef, useState, useCallback } from "react";
import Webcam from "react-webcam";
import * as faceapi from "face-api.js";
import { CheckCircle, AlertCircle, Loader2 } from "lucide-react";

const STEPS = [
  { id: "align", label: "Center your face in the oval" },
  { id: "left",  label: "Look to your Left ⬅️" },
  { id: "right", label: "Look to your Right ➡️" },
  { id: "up",    label: "Look Up ⬆️" },
  { id: "down",  label: "Look Down ⬇️" },
  { id: "smile", label: "Give us a big smile 😊" },
  { id: "done",  label: "Excellent! ✅" },
];

const MODEL_URL =
  "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights";

/** 
 * Estimates head yaw (horizontal turn).
 */
function calcHeadYaw(landmarks) {
  const noseTip = landmarks.getNose()[6];      // nose tip
  const leftEye = landmarks.getLeftEye()[0];   // left eye outer
  const rightEye = landmarks.getRightEye()[3]; // right eye outer
  const distLeft = Math.abs(noseTip.x - leftEye.x);
  const distRight = Math.abs(noseTip.x - rightEye.x);
  return distLeft / distRight;
}

/** 
 * Estimates head pitch (up/down).
 */
function calcHeadPitch(landmarks) {
  const noseTip = landmarks.getNose()[6];
  const eyeCenterY = (landmarks.getLeftEye()[0].y + landmarks.getRightEye()[3].y) / 2;
  const jawBottom = landmarks.getJawOutline()[8];
  
  const noseToEyes = noseTip.y - eyeCenterY;
  const noseToChin = jawBottom.y - noseTip.y;
  return noseToEyes / (noseToChin || 1);
}

export default function FaceLivenessEnhanced({ onSuccess }) {
  const webcamRef   = useRef(null);
  const intervalRef = useRef(null);
  const doneRef     = useRef(false); // prevents duplicate onSuccess calls

  const [modelsLoaded,   setModelsLoaded]   = useState(false);
  const [modelError,     setModelError]     = useState(false);
  const [isFaceDetected, setIsFaceDetected] = useState(false);
  const [stepIndex,      setStepIndex]      = useState(0);
  const [status,         setStatus]         = useState("Loading AI models…");

  // ─── Load models ────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
        ]);
        if (!cancelled) {
          setModelsLoaded(true);
          setStatus(STEPS[0].label);
        }
      } catch (err) {
        console.error("Failed to load face-api models:", err);
        if (!cancelled) {
          setModelError(true);
          setStatus("Failed to load AI models. Please refresh.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ─── Detection loop ─────────────────────────────────────────────────────────
  // We use a ref for stepIndex inside the interval to avoid stale closures.
  const stepIndexRef = useRef(stepIndex);
  useEffect(() => { stepIndexRef.current = stepIndex; }, [stepIndex]);

  const advanceStep = useCallback((nextIdx) => {
    setStepIndex(nextIdx);
    setStatus(STEPS[nextIdx]?.label ?? "Done");
  }, []);

  useEffect(() => {
    if (!modelsLoaded) return;

    intervalRef.current = setInterval(async () => {
      const video = webcamRef.current?.video;
      if (!video || video.readyState < 2) return;

      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceExpressions();

      if (!detection) {
        setIsFaceDetected(false);
        setStatus("No face detected — please move closer");
        return;
      }

      setIsFaceDetected(true);
      const current = stepIndexRef.current;
      const { landmarks, expressions } = detection;

      // ── Step 0: align — just wait for a stable face detection ──────────────
      if (current === 0) {
        advanceStep(1);
        return;
      }

      // ── Step 1: Look Left ──────────────────────────────────────────────────
      if (current === 1) {
        const yaw = calcHeadYaw(landmarks);
        if (yaw > 1.7) { // Specifically looking Left (ratio high)
          advanceStep(2);
        }
        return;
      }

      // ── Step 2: Look Right ─────────────────────────────────────────────────
      if (current === 2) {
        const yaw = calcHeadYaw(landmarks);
        if (yaw < 0.6) { // Specifically looking Right (ratio low)
          advanceStep(3);
        }
        return;
      }

      // ── Step 3: Look Up ────────────────────────────────────────────────────
      if (current === 3) {
        const pitch = calcHeadPitch(landmarks);
        if (pitch < 0.35) { // Nose closer to eyes = looking up
          advanceStep(4);
        }
        return;
      }

      // ── Step 4: Look Down ──────────────────────────────────────────────────
      if (current === 4) {
        const pitch = calcHeadPitch(landmarks);
        if (pitch > 0.85) { // Nose closer to chin = looking down
          advanceStep(5);
        }
        return;
      }

      // ── Step 5: smile ──────────────────────────────────────────────────────
      if (current === 5) {
        if ((expressions.happy ?? 0) > 0.75) {
          advanceStep(6);
          setStatus(STEPS[6].label);

          if (!doneRef.current) {
            doneRef.current = true;
            clearInterval(intervalRef.current);
            setTimeout(() => {
              const screenshot = webcamRef.current?.getScreenshot?.();
              onSuccess({
                screenshot: screenshot ?? null,
                livenessResults: {
                  headLeftPassed: true,
                  headRightPassed: true,
                  headUpPassed: true,
                  headDownPassed: true
                }
              });
            }, 1200);
          }
        }
        return;
      }
    }, 200);

    return () => clearInterval(intervalRef.current);
  }, [modelsLoaded, advanceStep, onSuccess]);

  const progressPct = Math.min(100, Math.round((stepIndex / (STEPS.length - 1)) * 100));
  const isLastStep = stepIndex === STEPS.length - 1;

  return (
    <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      {/* ── Loading / Error state ── */}
      {!modelsLoaded && !modelError && (
        <div style={{ padding: "40px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 16, color: "var(--text-secondary)" }}>
          <Loader2 size={48} className="spin" color="var(--accent-color)" />
          <span>Loading AI models…</span>
        </div>
      )}

      {modelError && (
        <div style={{ padding: "40px 0", color: "var(--error-color)", textAlign: "center" }}>
          ⚠️ Failed to load AI models. Check your internet connection and refresh.
        </div>
      )}

      {/* ── Camera + overlay ── */}
      {modelsLoaded && (
        <>
          <div className="camera-container" style={{ aspectRatio: "3/4" }}>
            <Webcam
              ref={webcamRef}
              screenshotFormat="image/jpeg"
              videoConstraints={{ facingMode: "user", width: 480, height: 640 }}
              style={{ objectFit: "cover", width: "100%", height: "100%" }}
              mirrored
            />

            <div className="camera-overlay">
              <div className={`face-outline ${isFaceDetected ? "detected" : ""}`} />

              <div className={`feedback-badge ${isFaceDetected ? (isLastStep ? "success" : "warning") : ""} animate-fade-in`}>
                {isLastStep
                  ? <CheckCircle size={16} />
                  : isFaceDetected
                    ? <CheckCircle size={16} />
                    : <AlertCircle size={16} />}
                {status}
              </div>
            </div>
          </div>

          {/* ── Progress bar ── */}
          <div style={{ marginTop: 24, width: "100%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, fontSize: "0.875rem" }}>
              <span style={{ color: "var(--text-secondary)" }}>
                Step {Math.min(stepIndex + 1, STEPS.length)} of {STEPS.length}
              </span>
              <span>{progressPct}%</span>
            </div>
            <div style={{ width: "100%", height: 6, background: "rgba(255,255,255,0.1)", borderRadius: 3, overflow: "hidden" }}>
              <div
                style={{
                  width: `${progressPct}%`,
                  height: "100%",
                  background: isLastStep ? "var(--success-color)" : "var(--accent-color)",
                  transition: "width 0.4s ease",
                }}
              />
            </div>

            {/* Step labels */}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
              {STEPS.filter(s => s.id !== "done").map((s, i) => (
                <div
                  key={s.id}
                  style={{
                    fontSize: "0.6rem",
                    color: i < stepIndex ? "var(--success-color)" : i === stepIndex ? "var(--accent-color)" : "var(--text-secondary)",
                    fontWeight: i === stepIndex ? 700 : 400,
                    textAlign: "center",
                    flex: 1,
                    transition: "color 0.3s",
                    padding: "0 2px",
                  }}
                >
                  {i < stepIndex ? "✓" : i + 1}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
