import React, { useEffect, useState } from 'react';
import { ShieldCheck, Database, Fingerprint } from 'lucide-react';

const PHASES = [
  { icon: <Database    size={28} />, text: 'Connecting to secure servers…' },
  { icon: <Fingerprint size={28} />, text: 'Analyzing biometric data…'    },
  { icon: <ShieldCheck size={28} />, text: 'Validating documents…'        },
];

export default function VerificationLoader() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 1500);
    const t2 = setTimeout(() => setPhase(2), 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  return (
    <div
      className="animate-fade-in"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0', gap: 24 }}
    >
      {/* Spinning ring + phase icon */}
      <div style={{ position: 'relative', width: 100, height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* Outer spinning ring */}
        <div
          className="spin"
          style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            border: '4px solid transparent',
            borderTopColor: 'var(--accent-color)',
            borderRightColor: 'var(--accent-color)',
          }}
        />
        {/* Inner icon */}
        <div style={{ color: 'var(--accent-color)', transition: 'all 0.4s ease' }}>
          {PHASES[phase].icon}
        </div>
      </div>

      <div style={{ textAlign: 'center' }}>
        <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 8 }}>Processing</h3>
        <p style={{ color: 'var(--text-secondary)', minHeight: 24, transition: 'opacity 0.3s ease' }}>
          {PHASES[phase].text}
        </p>
      </div>

      {/* Progress dots */}
      <div style={{ display: 'flex', gap: 8 }}>
        {PHASES.map((_, i) => (
          <div
            key={i}
            style={{
              width: 8, height: 8, borderRadius: '50%',
              background: i <= phase ? 'var(--accent-color)' : 'rgba(255,255,255,0.15)',
              transition: 'background 0.3s ease',
            }}
          />
        ))}
      </div>
    </div>
  );
}
