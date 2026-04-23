import React, { useState } from 'react';
import LivenessCheck from './components/LivenessCheck';
import IDUpload from './components/IDUpload';
import { ShieldCheck, Loader2, UserCheck, XCircle, AlertCircle } from 'lucide-react';

function App() {
  const [step, setStep] = useState('start'); // start, liveness, id_upload, verifying, result
  const [selfieImage, setSelfieImage] = useState(null);
  const [idFile, setIdFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const startVerification = () => setStep('liveness');
  const cancelVerification = () => setStep('start');

  const handleSelfieCapture = (imageSrc) => {
    setSelfieImage(imageSrc);
    setStep('id_upload');
  };

  const handleIdUpload = (file) => {
    setIdFile(file);
    submitVerification(selfieImage, file);
  };

  const submitVerification = async (selfieBase64, idFileBlob) => {
    setStep('verifying');
    setError(null);
    try {
      const res = await fetch(selfieBase64);
      const selfieBlob = await res.blob();

      const formData = new FormData();
      formData.append('selfie', selfieBlob, 'selfie.jpg');
      formData.append('idCard', idFileBlob, idFileBlob.name);

      const response = await fetch('http://localhost:3007/api/verify', {
        method: 'POST',
        body: formData,
      });
      console.log(response);

      const data = await response.json();
      
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Verification failed');
      }

      setResult(data.data);
      setStep('result');
    } catch (err) {
      console.error(err);
      setError(err.message || 'An error occurred during verification');
      setStep('result');
    }
  };

  const resetFlow = () => {
    setSelfieImage(null);
    setIdFile(null);
    setResult(null);
    setError(null);
    setStep('start');
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4 transition-colors">
      
      {step === 'start' && (
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-3xl shadow-2xl p-8 text-center border border-gray-100 dark:border-gray-700">
          <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-900/30 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <ShieldCheck className="w-10 h-10 text-indigo-600 dark:text-indigo-400" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">Identity Verification</h1>
          <p className="text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
            We need to verify your identity to keep your account secure. You'll need to show your face and upload a valid ID card.
          </p>
          <button
            onClick={startVerification}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3.5 px-6 rounded-xl transition-all shadow-lg shadow-indigo-600/20 active:scale-[0.98]"
          >
            Start Verification
          </button>
        </div>
      )}

      {step === 'liveness' && (
        <LivenessCheck onCapture={handleSelfieCapture} onCancel={cancelVerification} />
      )}

      {step === 'id_upload' && (
        <IDUpload onUpload={handleIdUpload} onBack={() => setStep('liveness')} />
      )}

      {step === 'verifying' && (
        <div className="flex flex-col items-center justify-center bg-white dark:bg-gray-800 rounded-3xl shadow-2xl p-10 max-w-sm w-full text-center">
          <Loader2 className="w-16 h-16 text-indigo-600 animate-spin mb-6" />
          <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-2">Verifying Identity</h2>
          <p className="text-gray-500 dark:text-gray-400 text-sm">Our AI is analyzing your selfie and ID card. This may take a few seconds...</p>
        </div>
      )}

      {step === 'result' && (
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-3xl shadow-2xl p-8 text-center border border-gray-100 dark:border-gray-700">
          {error ? (
            <>
              <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                <XCircle className="w-10 h-10 text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Verification Failed</h2>
              <p className="text-red-500 dark:text-red-400 mb-8">{error}</p>
            </>
          ) : result?.match ? (
             <>
              <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                <UserCheck className="w-10 h-10 text-green-600 dark:text-green-400" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Verification Successful</h2>
              <p className="text-gray-500 dark:text-gray-400 mb-6">Your identity has been confirmed securely.</p>
              
              <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4 mb-8 text-left text-sm text-gray-600 dark:text-gray-300">
                <div className="flex justify-between mb-2"><span>Confidence Score:</span> <span className="font-semibold text-gray-900 dark:text-white">{((1 - result.distance) * 100).toFixed(1)}%</span></div>
                {result.ocr_text && <div className="border-t border-gray-200 dark:border-gray-600 pt-2 mt-2"><span className="block text-xs text-gray-400 mb-1">Extracted Text:</span><span className="line-clamp-2 text-xs">{result.ocr_text}</span></div>}
              </div>
            </>
          ) : (
            <>
              <div className="w-20 h-20 bg-orange-100 dark:bg-orange-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertCircle className="w-10 h-10 text-orange-600 dark:text-orange-400" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Identity Mismatch</h2>
              <p className="text-gray-500 dark:text-gray-400 mb-8">The selfie does not match the provided ID card. Please try again.</p>
            </>
          )}

          <button
            onClick={resetFlow}
            className="w-full bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-white font-medium py-3 px-6 rounded-xl transition-colors"
          >
            {result?.match ? 'Done' : 'Try Again'}
          </button>
        </div>
      )}

    </div>
  );
}

export default App;
