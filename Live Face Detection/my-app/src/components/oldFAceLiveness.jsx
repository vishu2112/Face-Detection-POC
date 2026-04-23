import React, { useEffect, useRef, useState } from "react";
import Webcam from "react-webcam";
import * as faceapi from "face-api.js";
import axios from "axios";

const instructions = [
  "Blink your eyes",
  "Turn your head LEFT",
  "Turn your head RIGHT",
  "Smile 😊",
];

export default function FaceLiveness() {
  const webcamRef = useRef(null);
  console.log("webcamRef: ", webcamRef);

  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [status, setStatus] = useState("Initializing...");
  const [steps, setSteps] = useState({
    blink: false,
    left: false,
    right: false,
    smile: false,
  });

  // Load Models
  useEffect(() => {
    const loadModels = async () => {
      try {
        setStatus("Initializing AI...");

        // Using a relative path is more standard for the public folder
        const MODEL_URL = "/models";

        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
        ]);

        setModelsLoaded(true);
        setStatus("Camera Ready");
      } catch (err) {
        console.error("Face-api.js failed to load:", err);
        setStatus("Error: Could not load AI models.");
      }
    };

    loadModels();
  }, []);

  // Detection Loop
  useEffect(() => {
    if (!modelsLoaded) return;

    const interval = setInterval(async () => {
      const video = webcamRef.current?.video;
      if (!video || video.readyState !== 4) return;

      const detection = await faceapi
        .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceExpressions();

      if (!detection) {
        setStatus("No face detected");
        return;
      }

      const { landmarks, expressions } = detection;

      handleLiveness(landmarks, expressions);
    }, 500);

    return () => clearInterval(interval);
  }, [modelsLoaded, currentStep]); // Removed 'steps' to prevent loop restarts

  // Liveness Logic
  const handleLiveness = (landmarks, expressions) => {
    const newSteps = { ...steps };

    // 👁️ Blink detection
    const leftEye = landmarks.getLeftEye();
    const eyeHeight = Math.abs(leftEye[1].y - leftEye[5].y);
    const eyeWidth = Math.abs(leftEye[0].x - leftEye[3].x);
    const eyeRatio = eyeHeight / eyeWidth;

    if (currentStep === 0 && eyeRatio < 0.23 && !steps.blink) {
      newSteps.blink = true;
      nextStep("Blink detected");
    }

    // 👈👉 Head turn (Logic adjusted for Mirrored Webcam)
    const nose = landmarks.getNose();
    const jaw = landmarks.getJawOutline();
    const noseX = nose[0].x;
    const leftJawX = jaw[0].x;
    const rightJawX = jaw[16].x;
    const faceWidth = rightJawX - leftJawX;

    // Turn LEFT (Nose moves toward the right side of the video frame in mirrored mode)
    const isLookingLeft = rightJawX - noseX < faceWidth * 0.25;
    const isLookingRight = noseX - leftJawX < faceWidth * 0.25;

    if (currentStep === 1 && isLookingLeft && !steps.left) {
      newSteps.left = true;
      nextStep("Turned LEFT");
    }

    if (currentStep === 2 && isLookingRight && !steps.right) {
      newSteps.right = true;
      nextStep("Turned RIGHT");
    }

    // 😊 Smile
    if (currentStep === 3 && expressions.happy > 0.7 && !steps.smile) {
      newSteps.smile = true;
      nextStep("Smile detected");
    }

    // ✅ Completed
    if (Object.values(newSteps).every(Boolean)) {
      setStatus("Liveness Verified ✅");
      // captureAndSend();
    }

    setSteps(newSteps);
  };

  const nextStep = (msg) => {
    setStatus(msg);
    setCurrentStep((prev) => prev + 1);
  };

  // 📸 Capture Frame
  const captureAndSend = async () => {
    const imageSrc = webcamRef.current.getScreenshot();

    try {
      await axios.post("/api/liveness/verify", {
        image: imageSrc,
      });
    } catch (error) {
      console.error("Liveness verification API error:", error);
    }
  };

  return (
    <div style={{ textAlign: "center" }}>
      <h2>Liveness Verification</h2>

      <Webcam ref={webcamRef} screenshotFormat="image/jpeg" width={400} />

      <h3>{status}</h3>

      <div style={{ marginTop: 20 }}>
        <strong>Instruction:</strong>
        <p>{instructions[currentStep] || "Completed 🎉"}</p>
      </div>
    </div>
  );
}



// Try 2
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
  }, [modelsLoaded, steps]);

  // 🧠 Liveness logic
  /* const handleLiveness = (detection) => {
    console.log("inside handleLiveness");
    const { landmarks, expressions } = detection;
    let updated = { ...steps };

    // 👁️ Blink
    if (!steps.blink) {
      const eye = landmarks.getLeftEye();
      const ratio =
        Math.abs(eye[1].y - eye[5].y) / Math.abs(eye[0].x - eye[3].x);
      console.log("ratio: ", ratio);

      if (ratio < 0.2) {
        console.log("Inside blink condition");
        updated.blink = true;
        nextStep("Blink detected 👁️");
      }
    }

    // 👈 LEFT
    if (!steps.left) {
      const nose = landmarks.getNose();
      const jaw = landmarks.getJawOutline();

      // console.log("nose[0].x: ", nose[0].x);
      // console.log(" jaw[0].x: ", jaw[0].x);
      if (nose[0].x < jaw[0].x) {
        console.log("Inside left condition");
        updated.left = true;
        nextStep("Turned LEFT ⬅️");
      }
    }

    // 👉 RIGHT
    if (!steps.right) {
      const nose = landmarks.getNose();
      const jaw = landmarks.getJawOutline();

      // console.log("nose[0].x: ", nose[0].x);
      // console.log(" jaw[16].x: ", jaw[16].x);
      if (nose[0].x > jaw[16].x) {
        console.log("Inside right condition");
        updated.right = true;
        nextStep("Turned RIGHT ➡️");
      }
    }

    // 😊 Smile
    // console.log("expressions: ", expressions);
    if (!steps.smile && expressions.happy > 0.7) {
      updated.smile = true;
      nextStep("Smile detected 😊");
    }

    console.log("updated: ", updated);
    // setSteps(updated);

    // ✅ All done
    // if (Object.values(updated).every(Boolean)) {
    //   completeVerification();
    // }
  }; */

  const handleLiveness = (detection) => {
    const { landmarks, expressions } = detection;

    setSteps((prevSteps) => {
      let updated = { ...prevSteps };

      // 👁️ Blink
      if (!prevSteps.blink) {
        const eye = landmarks.getLeftEye();
        const ratio =
          Math.abs(eye[1].y - eye[5].y) / Math.abs(eye[0].x - eye[3].x);

        console.log("ratio:", ratio);

        if (ratio < 0.2) {
          console.log("Blink detected");
          updated.blink = true;
          nextStep("Blink detected 👁️");
        }
      }

      console.log("updated:", updated);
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
