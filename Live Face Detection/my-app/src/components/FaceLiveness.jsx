import React, { useEffect, useRef, useState } from "react";
import Webcam from "react-webcam";
import * as faceapi from "face-api.js";
import axios from "axios";

const STEPS = [
  { key: "blink", label: "Blink your eyes 👁️" },
  { key: "left", label: "Turn your head LEFT ⬅️" },
  { key: "right", label: "Turn your head RIGHT ➡️" },
  { key: "smile", label: "Smile 😊" },
];

export default function FaceLiveness() {
  const webcamRef = useRef(null);
  const intervalRef = useRef(null);

  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [status, setStatus] = useState("Initializing...");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);

  const [steps, setSteps] = useState({
    blink: false,
    left: false,
    right: false,
    smile: false,
  });

  // 🌐 CDN + fallback
  const loadModels = async () => {
    let MODEL_URL =
      "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights";

    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
      ]);
    } catch (err) {
      console.warn("CDN failed, loading local models...");
      MODEL_URL = "/models";

      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
      ]);
    }

    setModelsLoaded(true);
    setStatus("Camera Ready ✅");
  };

  useEffect(() => {
    loadModels();
    return () => clearInterval(intervalRef.current);
  }, []);

  // 🎯 Detection loop
  useEffect(() => {
    if (!modelsLoaded) return;

    intervalRef.current = setInterval(async () => {
      const video = webcamRef.current?.video;
      if (!video) return;

      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceExpressions();

      if (!detection) {
        setStatus("No face detected ❌");
        return;
      }

      handleLiveness(detection);
    }, 700);

    return () => clearInterval(intervalRef.current);
  }, [modelsLoaded]);

  // 🧠 Liveness logic
  // const handleLiveness = (detection) => {
  //   const { landmarks, expressions } = detection;
  //   let updated = { ...steps };

  //   // 👁️ Blink
  //   console.log("steps.blink: ", steps.blink);
  //   if (!steps.blink) {
  //     const eye = landmarks.getLeftEye();
  //     const ratio =
  //       Math.abs(eye[1].y - eye[5].y) / Math.abs(eye[0].x - eye[3].x);

  //     if (ratio < 0.2) {
  //       updated.blink = true;
  //       nextStep("Blink detected 👁️");
  //     }
  //   }

  //   // 👈 LEFT
  //   if (!steps.left) {
  //     const nose = landmarks.getNose();
  //     const jaw = landmarks.getJawOutline();

  //     if (nose[0].x < jaw[0].x) {
  //       updated.left = true;
  //       nextStep("Turned LEFT ⬅️");
  //     }
  //   }

  //   // 👉 RIGHT
  //   if (!steps.right) {
  //     const nose = landmarks.getNose();
  //     const jaw = landmarks.getJawOutline();

  //     if (nose[0].x > jaw[16].x) {
  //       updated.right = true;
  //       nextStep("Turned RIGHT ➡️");
  //     }
  //   }

  //   // 😊 Smile
  //   if (!steps.smile && expressions.happy > 0.7) {
  //     updated.smile = true;
  //     nextStep("Smile detected 😊");
  //   }

  //   setSteps(updated);

  //   // ✅ All done
  //   if (Object.values(updated).every(Boolean)) {
  //     completeVerification();
  //   }
  // };

  const handleLiveness = (detection) => {
    const { landmarks, expressions } = detection;

    setSteps((prev) => {
      let updated = { ...prev };

      // 👁️ Blink
      if (!prev.blink) {
        const eye = landmarks.getLeftEye();
        const ratio =
          Math.abs(eye[1].y - eye[5].y) / Math.abs(eye[0].x - eye[3].x);

        if (ratio < 0.2) {
          updated.blink = true;
          nextStep("Blink detected 👁️");
        }
      }

      // 👈 LEFT
      /* if (!prev.left) {
        const nose = landmarks.getNose();
        const jaw = landmarks.getJawOutline();

        if (nose[0].x < jaw[0].x) {
          updated.left = true;
          nextStep("Turned LEFT ⬅️");
        }
      }

      // 👉 RIGHT
      if (!prev.right) {
        const nose = landmarks.getNose();
        const jaw = landmarks.getJawOutline();

        if (nose[0].x > jaw[16].x) {
          updated.right = true;
          nextStep("Turned RIGHT ➡️");
        }
      }

      // 😊 Smile
      if (!prev.smile && expressions.happy > 0.7) {
        updated.smile = true;
        nextStep("Smile detected 😊");
      }

      // ✅ All done
      if (Object.values(updated).every(Boolean)) {
        completeVerification();
      } */

      console.log("updated: ", updated);
      return updated;
    });
  };

  const nextStep = (msg) => {
    setStatus(msg);
    setCurrentStep((prev) => prev + 1);
    setProgress(((currentStep + 1) / STEPS.length) * 100);
  };

  // 📸 Capture + API
  const completeVerification = async () => {
    clearInterval(intervalRef.current);
    setStatus("Verifying...");
    setLoading(true);

    try {
      const image = webcamRef.current.getScreenshot();

      const res = await axios.post("/api/liveness/verify", {
        image,
        headLeftPassed: true,
        headRightPassed: true,
      });

      if (res.data.success) {
        setStatus("Liveness Verified ✅");
      } else {
        throw new Error();
      }
    } catch (err) {
      setStatus("Verification Failed ❌");
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setSteps({
      blink: false,
      left: false,
      right: false,
      smile: false,
    });
    setCurrentStep(0);
    setProgress(0);
    setStatus("Retrying...");
    loadModels();
  };

  return (
    <div style={styles.container}>
      <h2>Liveness Verification</h2>

      {!modelsLoaded ? (
        <p>Loading AI models...</p>
      ) : (
        <>
          <Webcam
            ref={webcamRef}
            screenshotFormat="image/jpeg"
            width={400}
            style={styles.camera}
          />

          <div style={styles.status}>{status}</div>

          {/* 📊 Progress */}
          <div style={styles.progressBar}>
            <div
              style={{
                ...styles.progressFill,
                width: `${progress}%`,
              }}
            />
          </div>

          {/* 📋 Instructions */}
          <div style={styles.instructions}>
            {STEPS[currentStep]?.label || "Completed 🎉"}
          </div>

          {loading && <p>Processing...</p>}

          <button onClick={reset} style={styles.button}>
            Retry
          </button>
        </>
      )}
    </div>
  );
}

// 🎨 Styles
const styles = {
  container: {
    textAlign: "center",
    padding: 20,
  },
  camera: {
    borderRadius: 10,
    border: "2px solid #ccc",
  },
  status: {
    marginTop: 10,
    fontWeight: "bold",
  },
  instructions: {
    marginTop: 15,
    fontSize: 18,
  },
  progressBar: {
    width: "100%",
    height: 10,
    background: "#eee",
    marginTop: 10,
    borderRadius: 5,
  },
  progressFill: {
    height: "100%",
    background: "#4caf50",
    borderRadius: 5,
  },
  button: {
    marginTop: 20,
    padding: "10px 20px",
    cursor: "pointer",
  },
};
