import React from 'react';
import { CheckCircle, XCircle, RotateCcw, ArrowRight } from 'lucide-react';

export default function VerificationResult({ result, onRetry }) {
  if (!result) return null;

  const { success, confidence, message, details } = result;

  return (
    <div
      className="animate-fade-in"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '24px 0', gap: 24 }}
    >
      {/* Icon */}
      <div>
        {success
          ? <CheckCircle size={80} color="var(--success-color)" className="animate-pulse" />
          : <XCircle    size={80} color="var(--error-color)"   />}
      </div>

      {/* Title & message */}
      <div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: 8 }}>
          {success ? 'Verification Successful' : 'Verification Failed'}
        </h2>
        <p style={{ color: 'var(--text-secondary)' }}>{message}</p>
      </div>

      {/* Confidence bar — shown on success */}
      {success && typeof confidence === 'number' && (
        <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 16, width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: '0.875rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Confidence Score</span>
            <span style={{ fontWeight: 700, color: 'var(--success-color)' }}>{confidence}%</span>
          </div>
          <div style={{ width: '100%', height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ width: `${confidence}%`, height: '100%', background: 'var(--success-color)', transition: 'width 0.6s ease' }} />
          </div>
        </div>
      )}

      {/* OCR details — shown when backend returns parsed ID data */}
      {success && details && Object.keys(details).length > 0 && (
        <div style={{ background: 'rgba(255,255,255,0.05)', padding: 16, borderRadius: 16, width: '100%', textAlign: 'left' }}>
          <p style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Extracted ID Details
          </p>
          {Object.entries(details).map(([key, value]) =>
            value ? (
              <div key={key} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                  {key.replace(/_/g, ' ')}
                </span>
                <span style={{ fontWeight: 500 }}>{String(value)}</span>
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Action button */}
      <button className={`btn ${success ? 'btn-secondary' : ''}`} onClick={onRetry}>
        {success ? (
          <><ArrowRight size={18} /> Continue</>
        ) : (
          <><RotateCcw size={18} /> Try Again</>
        )}
      </button>
    </div>
  );
}
