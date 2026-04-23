import React, { useRef, useState, useEffect, useCallback } from 'react';
import Webcam from 'react-webcam';
import { Camera, CheckCircle2, AlertCircle } from 'lucide-react';

const LivenessCheck = ({ onCapture, onCancel }) => {
  const webcamRef = useRef(null);
  const [livenessState, setLivenessState] = useState('blink'); // 'blink', 'headTurn', 'passed'
  const [feedback, setFeedback] = useState('Please position your face in the oval and blink.');
  const [livenessPassed, setLivenessPassed] = useState(false);
  const wsRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    // Connect to Python AI service WebSocket for liveness
    // Assuming python service runs on ws://localhost:8000/ws/liveness
    const ws = new WebSocket('ws://localhost:8000/ws/liveness');
    
    ws.onopen = () => {
      console.log('WebSocket connected');
      setWsConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const result = JSON.parse(event.data);
        handleLivenessResult(result);
      } catch (e) {
        console.error("Error parsing WS message", e);
      }
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setWsConnected(false);
    };

    wsRef.current = ws;

    return () => {
      if (ws.readyState === 1) { // OPEN
          ws.close();
      }
    };
  }, []);

  const handleLivenessResult = useCallback((result) => {
    if (!result.faceDetected) {
      setFeedback('Face not detected. Please position your face clearly.');
      return;
    }

    setLivenessState((prevState) => {
      if (prevState === 'blink' && result.blinkDetected) {
        setFeedback('Blink detected! Now please turn your head slightly left or right.');
        return 'headTurn';
      } else if (prevState === 'headTurn' && result.headTurnDetected) {
        setFeedback('Liveness confirmed! Capturing selfie...');
        setLivenessPassed(true);
        setTimeout(captureImage, 1500);
        return 'passed';
      }
      return prevState;
    });
  }, []);

  // Frame sending loop
  useEffect(() => {
    let interval;
    if (wsConnected && !livenessPassed) {
      interval = setInterval(() => {
        if (webcamRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const imageSrc = webcamRef.current.getScreenshot();
          if (imageSrc) {
            // Convert base64 to binary to send
            fetch(imageSrc)
              .then(res => res.blob())
              .then(blob => {
                wsRef.current.send(blob);
              });
          }
        }
      }, 200); // 5 FPS for liveness check
    }
    return () => clearInterval(interval);
  }, [wsConnected, livenessPassed]);

  const captureImage = useCallback(() => {
    const imageSrc = webcamRef.current.getScreenshot();
    if (imageSrc) {
      onCapture(imageSrc); // Pass base64 back to parent
    }
  }, [onCapture]);

  return (
    <div className="flex flex-col items-center justify-center p-6 bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-lg">
      <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-4">Liveness Check</h2>
      
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black mb-6">
        <Webcam
          audio={false}
          ref={webcamRef}
          screenshotFormat="image/jpeg"
          videoConstraints={{ facingMode: 'user' }}
          className="w-full h-full object-cover"
        />
        
        {/* Overlay Guide */}
        <div className="absolute inset-0 border-[6px] border-dashed border-indigo-500/50 rounded-[40%] m-8 animate-pulse pointer-events-none"></div>

        {/* Status Indicator */}
        <div className="absolute top-4 right-4 flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-sm">
          <div className={`w-2.5 h-2.5 rounded-full ${wsConnected ? 'bg-green-500' : 'bg-red-500'}`}></div>
          <span className="text-white text-xs font-medium">{wsConnected ? 'Live' : 'Connecting...'}</span>
        </div>
      </div>

      <div className={`flex items-center gap-3 p-4 rounded-xl w-full ${livenessPassed ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400' : 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400'}`}>
        {livenessPassed ? <CheckCircle2 className="w-6 h-6 flex-shrink-0" /> : <AlertCircle className="w-6 h-6 flex-shrink-0 animate-bounce" />}
        <p className="font-medium">{feedback}</p>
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
