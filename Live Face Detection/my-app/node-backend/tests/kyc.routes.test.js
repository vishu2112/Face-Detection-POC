/**
 * Node.js Gateway Route Tests (Supertest + Jest)
 * Tests: missing files, python service errors, field forwarding
 * Run: cd node-backend && npm test
 */

const request = require('supertest');
const express = require('express');
const cors = require('cors');
const path = require('path');
const kycRoutes = require('../routes/kyc.routes');

// ────────────────────────────────────────────────────────────────
// Mock the Python service so tests don't require a running server
// ────────────────────────────────────────────────────────────────
jest.mock('../services/pythonService', () => ({
  processKyc: jest.fn(),
}));

const { processKyc } = require('../services/pythonService');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api/v1/kyc', kycRoutes);

// ────────────────────────────────────────────────────────────────
// Helper: Create a minimal JPEG-like buffer for testing
// ────────────────────────────────────────────────────────────────
const MOCK_IMAGE = Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64');

// ────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────

describe('POST /api/v1/kyc/verify', () => {

  afterEach(() => jest.clearAllMocks());

  // WF-01: Missing required files
  test('[WF-01] Returns 400 when selfie is missing', async () => {
    const res = await request(app)
      .post('/api/v1/kyc/verify')
      .attach('idDocument', MOCK_IMAGE, 'id.jpg');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/required/i);
  });

  // WF-01: Missing ID document
  test('[WF-01] Returns 400 when idDocument is missing', async () => {
    const res = await request(app)
      .post('/api/v1/kyc/verify')
      .attach('selfie', MOCK_IMAGE, 'selfie.jpg');

    expect(res.status).toBe(400);
  });

  // Happy path — mocked Python returns PASS
  test('[FN-05] Returns verification result on success', async () => {
    processKyc.mockResolvedValueOnce({
      finalDecision: 'PASS',
      faceMatchScore: 0.97,
      livenessResult: 'PASS',
      livenessScore: 0.95,
      headLeftResult: true,
      headRightResult: true,
      ocrData: { name: 'Test User' },
    });

    const res = await request(app)
      .post('/api/v1/kyc/verify')
      .attach('selfie', MOCK_IMAGE, 'selfie.jpg')
      .attach('idDocument', MOCK_IMAGE, 'id.jpg')
      .field('headLeftPassed', 'true')
      .field('headRightPassed', 'true');

    expect(res.status).toBe(200);
    expect(res.body.finalDecision).toBe('PASS');
  });

  // WF-03: Python service unreachable
  test('[WF-03] Returns 500 when Python service is unreachable', async () => {
    processKyc.mockRejectedValueOnce(new Error('Python Service Unreachable'));

    const res = await request(app)
      .post('/api/v1/kyc/verify')
      .attach('selfie', MOCK_IMAGE, 'selfie.jpg')
      .attach('idDocument', MOCK_IMAGE, 'id.jpg');

    expect(res.status).toBe(500);
  });

  // Liveness metadata forwarding
  test('[FN-03/04] Forwards headLeftPassed and headRightPassed to Python service', async () => {
    processKyc.mockResolvedValueOnce({ finalDecision: 'PASS', faceMatchScore: 0.9, livenessResult: 'PASS', livenessScore: 0.9, headLeftResult: true, headRightResult: true, ocrData: {} });

    await request(app)
      .post('/api/v1/kyc/verify')
      .attach('selfie', MOCK_IMAGE, 'selfie.jpg')
      .attach('idDocument', MOCK_IMAGE, 'id.jpg')
      .field('headLeftPassed', 'true')
      .field('headRightPassed', 'true');

    expect(processKyc).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ headLeftPassed: 'true', headRightPassed: 'true' })
    );
  });
});
