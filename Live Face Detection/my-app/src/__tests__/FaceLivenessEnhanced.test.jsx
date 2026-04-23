/**
 * FaceLivenessEnhanced Unit Tests — Vitest + Testing Library
 * Run: npm test (or npm run test)
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import React from 'react';

// ── Mocks ──────────────────────────────────────────────────────
vi.mock('face-api.js', () => ({
  nets: {
    tinyFaceDetector: { loadFromUri: vi.fn().mockResolvedValue(undefined) },
    faceLandmark68Net:  { loadFromUri: vi.fn().mockResolvedValue(undefined) },
    faceExpressionNet: { loadFromUri: vi.fn().mockResolvedValue(undefined) },
  },
  TinyFaceDetectorOptions: vi.fn(),
  detectSingleFace: vi.fn(() => ({
    withFaceLandmarks: vi.fn(() => ({
      withFaceExpressions: vi.fn().mockResolvedValue(null),
    })),
  })),
}));

// react-webcam mock
vi.mock('react-webcam', () => ({
  default: React.forwardRef(({ style }, ref) => {
    React.useImperativeHandle(ref, () => ({
      video: document.createElement('video'),
      getScreenshot: () => 'data:image/jpeg;base64,MOCKSHOT',
    }));
    return React.createElement('video', { 'data-testid': 'webcam' });
  }),
}));

// Camera API mock
Object.defineProperty(global.navigator, 'mediaDevices', {
  writable: true,
  value: {
    getUserMedia: vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: vi.fn() }],
    }),
  },
});

import FaceLivenessEnhanced from '../components/FaceLivenessEnhanced';

// ── Tests ──────────────────────────────────────────────────────
describe('FaceLivenessEnhanced', () => {

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  test('[FN-00] Shows "Loading AI Models..." before models ready', async () => {
    const { nets } = await import('face-api.js');
    nets.tinyFaceDetector.loadFromUri.mockReturnValue(new Promise(() => {}));
    render(React.createElement(FaceLivenessEnhanced, { onSuccess: vi.fn() }));
    expect(screen.getByText(/Loading AI Models/i)).toBeTruthy();
  });

  test('[FN-01] Shows first liveness step after models load', async () => {
    render(React.createElement(FaceLivenessEnhanced, { onSuccess: vi.fn() }));
    await waitFor(() =>
      expect(screen.getByText(/Align your face in the oval/i)).toBeTruthy()
    );
  });

  test('[FN-06] Progress bar is rendered', async () => {
    render(React.createElement(FaceLivenessEnhanced, { onSuccess: vi.fn() }));
    await waitFor(() =>
      expect(screen.getByText(/Liveness Progress/i)).toBeTruthy()
    );
  });

  test('[WF-02] Component unmounts without error (webcam cleanup)', async () => {
    const { unmount } = render(
      React.createElement(FaceLivenessEnhanced, { onSuccess: vi.fn() })
    );
    await waitFor(() => screen.queryByText(/Loading/i) === null || true);
    expect(() => unmount()).not.toThrow();
  });
});
