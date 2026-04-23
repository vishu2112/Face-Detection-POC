/**
 * KYCApp Integration Tests — Vitest + Testing Library
 * Run: npm test
 */

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';

// ── Mock sub-components ──────────────────────────────────────
vi.mock('../components/FaceLivenessEnhanced', () => ({
  default: ({ onSuccess }) =>
    React.createElement('button', {
      'data-testid': 'mock-liveness',
      onClick: () => onSuccess({ selfie: 'data:MOCK', headLeft: 'data:L', headRight: 'data:R' })
    }, 'Complete Liveness')
}));

vi.mock('../components/IDCapture', () => ({
  default: ({ onSuccess }) =>
    React.createElement('button', {
      'data-testid': 'mock-id',
      onClick: () => onSuccess('data:MOCK_ID')
    }, 'Capture ID')
}));

vi.mock('../components/VerificationLoader', () => ({
  default: () => React.createElement('div', null, 'Processing...')
}));

vi.mock('../components/VerificationResult', () => ({
  default: ({ result }) =>
    React.createElement('div', { 'data-testid': 'result-screen' },
      `${result?.success ? 'PASS' : 'FAIL'}: ${result?.message}`)
}));

import KYCFlow from '../components/KYCApp';

// ── Tests ──────────────────────────────────────────────────────
describe('KYCApp', () => {

  beforeEach(() => { global.fetch = vi.fn(); });
  afterEach(() => { vi.clearAllMocks(); });

  test('[WF-04] Shows intro screen on initial render', () => {
    render(React.createElement(KYCFlow));
    expect(screen.getByText(/Start Verification/i)).toBeTruthy();
  });

  test('[FN-01] Navigates to liveness on Start button click', () => {
    render(React.createElement(KYCFlow));
    fireEvent.click(screen.getByText(/Start Verification/i));
    expect(screen.getByTestId('mock-liveness')).toBeTruthy();
  });

  test('[FN-02] After liveness success, shows ID capture', () => {
    render(React.createElement(KYCFlow));
    fireEvent.click(screen.getByText(/Start Verification/i));
    fireEvent.click(screen.getByTestId('mock-liveness'));
    expect(screen.getByTestId('mock-id')).toBeTruthy();
  });

  test('[FN-05] Full happy path returns PASS result', async () => {
    global.fetch.mockResolvedValueOnce({
      json: async () => ({ finalDecision: 'PASS', faceMatchScore: 0.98 }),
    });
    render(React.createElement(KYCFlow));
    fireEvent.click(screen.getByText(/Start Verification/i));
    fireEvent.click(screen.getByTestId('mock-liveness'));
    await act(async () => { fireEvent.click(screen.getByTestId('mock-id')); });
    await waitFor(() => expect(screen.getByTestId('result-screen')).toBeTruthy());
    expect(screen.getByTestId('result-screen').textContent).toContain('PASS');
  });

  test('[WF-03] Network error shows FAIL message', async () => {
    global.fetch.mockRejectedValueOnce(new Error('Network Error'));
    render(React.createElement(KYCFlow));
    fireEvent.click(screen.getByText(/Start Verification/i));
    fireEvent.click(screen.getByTestId('mock-liveness'));
    await act(async () => { fireEvent.click(screen.getByTestId('mock-id')); });
    await waitFor(() => expect(screen.getByTestId('result-screen')).toBeTruthy());
    expect(screen.getByTestId('result-screen').textContent).toContain('FAIL');
  });
});
