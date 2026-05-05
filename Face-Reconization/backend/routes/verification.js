import express from 'express';
import multer from 'multer';
import { aiClient } from '../services/aiClient.js';
import path from 'path';
import fs from 'fs/promises';

const router = express.Router();

// Setup multer for handling multipart/form-data
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname)); // Appending extension
  }
});

const upload = multer({ storage: storage });

router.get('/state', async (req, res) => {
  const clientId = req.query.clientId || req.get('X-Client-Id');
  try {
    const state = await aiClient.getVerificationState(clientId);
    res.json(state);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch verification state', details: error.message });
  }
});

router.post('/', upload.fields([{ name: 'selfie', maxCount: 1 }, { name: 'idCard', maxCount: 1 }]), async (req, res) => {
  const selfieFile = req.files['selfie'] ? req.files['selfie'][0] : null;
  const idCardFile = req.files['idCard'] ? req.files['idCard'][0] : null;

  try {
    if (!selfieFile || !idCardFile) {
      return res.status(400).json({ error: 'Both selfie and idCard are required.' });
    }

    // clientId arrives as a multipart field (preferred) or as the X-Client-Id
    // header (fallback). Forwarded to the AI service so it can apply the
    // 3-retry cap and surface the manual-verification gate.
    const clientId = req.body?.clientId || req.get('X-Client-Id') || null;

    // Call Python AI Service
    const aiResponse = await aiClient.verifyFaces(selfieFile.path, idCardFile.path, clientId);
    console.log("aiResponse", aiResponse);

    // Surface the manual-verification flag at the wrapper level so the
    // frontend can react without digging into nested data.
    res.json({
      success: true,
      data: aiResponse,
      requiresManualVerification: Boolean(aiResponse?.requiresManualVerification),
    });
  } catch (error) {
    console.error('Error in verification route:', error);
    // Pass through 429 (retry cap reached) so the frontend can route to manual.
    if (error.response?.status === 429) {
      return res.status(429).json({
        success: false,
        error: 'retries_exhausted',
        requiresManualVerification: true,
        details: error.response.data?.detail || error.response.data,
      });
    }
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  } finally {
    // Discard the multer-saved uploads regardless of outcome — the AI service
    // has already received the bytes and we don't retain identity images.
    await Promise.all(
      [selfieFile, idCardFile]
        .filter(f => f?.path)
        .map(f => fs.unlink(f.path).catch(err => console.warn('cleanup failed:', f.path, err.message)))
    );
  }
});

export default router;
