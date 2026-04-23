import React, { useState } from 'react';
import { Camera, Shield, FileText, ChevronRight } from 'lucide-react';
import FaceLivenessEnhanced from './FaceLivenessEnhanced';
import IDCapture from './IDCapture';
import VerificationLoader from './VerificationLoader';
import VerificationResult from './VerificationResult';

export default function KYCFlow() {
  const [step, setStep] = useState('intro'); // intro, liveness, id, processing, result
  const [verificationResult, setVerificationResult] = useState(null);
  const [selfieData, setSelfieData] = useState(null);
  const [livenessResults, setLivenessResults] = useState({});

  const steps = [
    { id: 'intro',      label: 'Welcome'   },
    { id: 'liveness',   label: 'Selfie'    },
    { id: 'id',         label: 'ID Card'   },
    { id: 'processing', label: 'Verifying' },
    { id: 'result',     label: 'Result'    },
  ];

  const currentStepIndex = steps.findIndex(s => s.id === step);

  const dataURLtoBlob = (dataurl) => {
    let arr = dataurl.split(','),
        mime = arr[0].match(/:(.*?);/)[1],
        bstr = atob(arr[1]),
        n = bstr.length,
        u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new window.Blob([u8arr], { type: mime });
  };

  const handleLivenessSuccess = (results) => {
    // results is { screenshot, livenessResults: { headLeftPassed, ... } }
    setSelfieData(results.screenshot);
    setLivenessResults(results.livenessResults || {});
    setStep('id');
  };

  const handleIDCaptureSuccess = async (idData) => {
    setStep('processing');
    
    try {
      const formData = new FormData();
      formData.append('selfie', dataURLtoBlob(selfieData), 'selfie.jpg');
      formData.append('idDocument', dataURLtoBlob(idData), 'idDocument.jpg');

      // Append liveness results as metadata
      if (livenessResults) {
        Object.keys(livenessResults).forEach(key => {
          formData.append(key, livenessResults[key].toString());
        });
      }

      const response = await fetch('http://localhost:5000/api/v1/kyc/verify', {
        method: 'POST',
        body: formData
      });

      const result = await response.json();
      const success = result.finalDecision === 'PASS';

      setVerificationResult({
        success,
        confidence: result.faceMatchScore ? Math.floor(result.faceMatchScore * 100) : 0,
        message: success ? 'Identity verified successfully' : `Verification Failed: ${result.reason || 'Data mismatch'}`,
        details: result.ocrData
      });

    } catch (err) {
      console.error('KYC API error:', err);
      setVerificationResult({
        success: false,
        confidence: 0,
        message: err.message?.includes('fetch')
          ? 'Network error — could not reach verification server. Please try again.'
          : 'Could not verify identity. Please try again.'
      });
    }

    setStep('result');
  };

  return (
    <div className="kyc-container glass-panel animate-fade-in">
      <div className="kyc-header">
        <Shield size={32} color="var(--accent-color)" style={{ margin: '0 auto 8px' }} />
        <h1>Identity Verification</h1>
        <p>Complete this quick process to secure your account</p>
      </div>

      {!['intro'].includes(step) && (
        <div className="steps-indicator">
          {steps.filter(s => s.id !== 'intro').map((s, idx) => (
            <div
              key={s.id}
              className={`step-dot ${s.id === step ? 'active' : ''} ${steps.findIndex(x => x.id === step) > steps.findIndex(x => x.id === s.id) ? 'completed' : ''}`}
              title={s.label}
            />
          ))}
        </div>
      )}

      {step === 'intro' && (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center', background: 'rgba(255,255,255,0.05)', padding: '16px', borderRadius: '16px' }}>
            <Camera size={24} color="var(--accent-color)" />
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '4px' }}>Liveness Check</h3>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Multi-directional head movement verification</p>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center', background: 'rgba(255,255,255,0.05)', padding: '16px', borderRadius: '16px' }}>
            <FileText size={24} color="var(--accent-color)" />
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '4px' }}>Identity Document</h3>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Scan a valid government-issued ID card</p>
            </div>
          </div>

          <button className="btn" onClick={() => setStep('liveness')} style={{ marginTop: '8px' }}>
            Start Verification <ChevronRight size={18} />
          </button>
        </div>
      )}

      {step === 'liveness' && <FaceLivenessEnhanced onSuccess={handleLivenessSuccess} />}
      
      {step === 'id' && <IDCapture onSuccess={handleIDCaptureSuccess} />}
      
      {step === 'processing' && <VerificationLoader />}
      
      {step === 'result' && <VerificationResult result={verificationResult} onRetry={() => setStep('intro')} />}
    </div>
  );
}
