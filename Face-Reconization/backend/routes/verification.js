import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import fsSync from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { verifyFaces } from '../lib/faceVerification.js';
import {
  chargeRetry,
  gcAll,
  isLocked,
  resetAttempts,
  retryState,
} from '../lib/sessionStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Persistent storage for verification artifacts. Each /api/verify call gets
// its own subdirectory keyed by verification id, so files don't collide and
// can be downloaded later via GET /api/verifications/:id/:filename.
const VERIFICATIONS_DIR = path.resolve(__dirname, '..', 'verifications');
if (!fsSync.existsSync(VERIFICATIONS_DIR)) fsSync.mkdirSync(VERIFICATIONS_DIR, { recursive: true });

const PUBLIC_BASE_URL = process.env.BACKEND_PUBLIC_URL || 'http://localhost:3005';

// Reject anything that isn't a flat alphanum/dash/underscore/dot path segment.
const SAFE_NAME_RE = /^[A-Za-z0-9_.-]+$/;

const SAFE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
function safeExtension(filename, fallback) {
  if (!filename) return fallback;
  const ext = path.extname(filename).toLowerCase();
  return SAFE_EXTENSIONS.has(ext) ? ext : fallback;
}

// Multer keeps the upload in a transient `uploads/` dir; we move the bytes
// into the per-verification dir below and delete the originals afterwards.
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, 'uploads/'),
    filename: (_req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
  }),
});

// GET /api/verify/state?clientId=... → retry/lockout state
router.get('/state', (req, res) => {
  gcAll();
  const clientId = req.query.clientId || req.get('X-Client-Id') || null;
  res.json(retryState(clientId));
});

// POST /api/verify  (multipart: selfie, idCard, optional clientId)
router.post(
  '/',
  upload.fields([
    { name: 'selfie', maxCount: 1 },
    { name: 'idCard', maxCount: 1 },
  ]),
  async (req, res) => {
    const selfieFile = req.files?.selfie?.[0] || null;
    const idCardFile = req.files?.idCard?.[0] || null;
    const clientId = req.body?.clientId || req.get('X-Client-Id') || null;

    try {
      if (!selfieFile || !idCardFile) {
        return res.status(400).json({ error: 'Both selfie and idCard are required.' });
      }

      gcAll();
      if (isLocked(clientId)) {
        return res.status(429).json({
          success: false,
          error: 'retries_exhausted',
          requiresManualVerification: true,
          ...retryState(clientId),
        });
      }

      // Stage the artifacts into a per-verification directory so that if
      // someone wants to inspect a specific run later, the files are
      // grouped together. We also delete them right after — see finally.
      const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
      const verificationId = `${ts}_${crypto.randomBytes(4).toString('hex')}`;
      const sessionDir = path.join(VERIFICATIONS_DIR, verificationId);
      await fs.mkdir(sessionDir, { recursive: true });

      const selfieName = `selfie${safeExtension(selfieFile.originalname, '.jpg')}`;
      const idCardName = `idcard${safeExtension(idCardFile.originalname, '.jpg')}`;
      const selfiePath = path.join(sessionDir, selfieName);
      const idCardPath = path.join(sessionDir, idCardName);

      await fs.copyFile(selfieFile.path, selfiePath);
      await fs.copyFile(idCardFile.path, idCardPath);

      let result;
      try {
        result = await verifyFaces(selfiePath, idCardPath);
      } finally {
        // Identity images are not retained. The session dir was only a
        // working area — wipe it once verifyFaces is done with it.
        await fs.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
      }

      result.verificationId = verificationId;

      // Update retry state based on outcome.
      if (clientId) {
        if (result.match) resetAttempts(clientId);
        else chargeRetry(clientId);
      }
      Object.assign(result, retryState(clientId));

      res.json({
        success: true,
        data: result,
        requiresManualVerification: Boolean(result.requiresManualVerification),
      });
    } catch (err) {
      console.error('Error in verification route:', err);
      res.status(500).json({ error: 'Internal Server Error', details: err.message });
    } finally {
      // Discard the multer-saved uploads regardless of outcome.
      await Promise.all(
        [selfieFile, idCardFile]
          .filter((f) => f?.path)
          .map((f) =>
            fs.unlink(f.path).catch((err) =>
              console.warn('cleanup failed:', f.path, err.message),
            ),
          ),
      );
    }
  },
);

// GET /api/verifications  → list all stored verification artifacts.
// Currently identity images are deleted right after analysis, so this
// usually returns []. Endpoint kept for backwards compatibility — switch
// to retaining the session dir in /api/verify if you want it populated.
router.get('/verifications', async (_req, res) => {
  try {
    const dirs = await fs.readdir(VERIFICATIONS_DIR, { withFileTypes: true });
    const sessions = [];
    for (const dirent of dirs) {
      if (!dirent.isDirectory()) continue;
      const dir = path.join(VERIFICATIONS_DIR, dirent.name);
      const files = (await fs.readdir(dir)).sort();
      const selfie = files.find((f) => f.startsWith('selfie'));
      const idFace = files.find((f) => f.startsWith('idcard_face'));
      const idFull = files.find((f) => f.startsWith('idcard') && !f.startsWith('idcard_face'));
      const images = {};
      if (selfie) images.selfie = `${PUBLIC_BASE_URL}/api/verifications/${dirent.name}/${selfie}`;
      if (idFace || idFull) {
        images.idCard = `${PUBLIC_BASE_URL}/api/verifications/${dirent.name}/${idFace || idFull}`;
      }
      sessions.push({ verificationId: dirent.name, files, images });
    }
    sessions.sort((a, b) => b.verificationId.localeCompare(a.verificationId));
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: 'list failed', details: err.message });
  }
});

// GET /api/verifications/:id/:filename  → download a stored artifact.
router.get('/verifications/:verificationId/:filename', (req, res) => {
  const { verificationId, filename } = req.params;
  if (!SAFE_NAME_RE.test(verificationId) || !SAFE_NAME_RE.test(filename)) {
    return res.status(400).json({ error: 'Invalid path' });
  }
  const filePath = path.join(VERIFICATIONS_DIR, verificationId, filename);
  if (!fsSync.existsSync(filePath) || !fsSync.statSync(filePath).isFile()) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.sendFile(filePath);
});

export default router;
