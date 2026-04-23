import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle, AlertCircle } from 'lucide-react';

export default function IDCapture({ onSuccess }) {
  const videoRef   = useRef(null);
  const streamRef  = useRef(null);
  const calledRef  = useRef(false); // prevent double-call to onSuccess

  const [cameraReady, setCameraReady] = useState(false);
  const [countdown,   setCountdown]   = useState(null);
  const [captured,    setCaptured]    = useState(false);
  const [cameraError, setCameraError] = useState(false);

  // ── Start camera ────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const str = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: 1280, height: 720 }
        });
        if (cancelled) { str.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = str;

        if (videoRef.current) {
          videoRef.current.srcObject = str;
          videoRef.current.onloadedmetadata = () => {
            if (!cancelled) {
              setCameraReady(true);
              setTimeout(() => { if (!cancelled) setCountdown(3); }, 1500);
            }
          };
        }
      } catch (err) {
        console.error('Camera access denied:', err);
        if (!cancelled) setCameraError(true);
      }
    })();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // ── Countdown → capture ─────────────────────────────────────────────────────
  useEffect(() => {
    if (countdown === null || countdown < 0) return;

    if (countdown > 0) {
      const t = setTimeout(() => setCountdown(cd => cd - 1), 1000);
      return () => clearTimeout(t);
    }

    // countdown === 0 → capture frame
    if (!calledRef.current) {
      calledRef.current = true;
      setCaptured(true);

      const video = videoRef.current;
      let dataUrl = null;

      if (video && video.videoWidth > 0) {
        const canvas = document.createElement('canvas');
        canvas.width  = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      }

      // Stop tracks right after capture
      streamRef.current?.getTracks().forEach(t => t.stop());

      setTimeout(() => onSuccess(dataUrl), 1200);
    }
  }, [countdown, onSuccess]);

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div className="camera-container" style={{ aspectRatio: '16/9' }}>
        {cameraError ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12, color: 'var(--error-color)' }}>
            <AlertCircle size={40} />
            <p style={{ fontSize: '0.875rem', textAlign: 'center', padding: '0 16px' }}>
              Camera access denied. Please allow camera access and refresh.
            </p>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />

            <div className="camera-overlay">
              <div className={`id-outline ${cameraReady ? 'detected' : ''}`} />

              {captured ? (
                <div className="feedback-badge success animate-fade-in">
                  <CheckCircle size={16} /> ID Captured Successfully
                </div>
              ) : countdown !== null ? (
                <div className="feedback-badge warning animate-pulse">
                  Hold still… {countdown}
                </div>
              ) : cameraReady ? (
                <div className="feedback-badge">
                  Align ID card inside the frame
                </div>
              ) : (
                <div className="feedback-badge">
                  Starting camera…
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {!captured && !cameraError && (
        <p style={{ marginTop: 24, fontSize: '0.875rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
          Place your ID card flat, ensure good lighting and all text is readable.
        </p>
      )}
    </div>
  );
}
