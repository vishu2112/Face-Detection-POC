import express from 'express';
import multer from 'multer';
import { aiClient } from '../services/aiClient.js';
import path from 'path';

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

router.post('/', upload.fields([{ name: 'selfie', maxCount: 1 }, { name: 'idCard', maxCount: 1 }]), async (req, res) => {
  try {
    const selfieFile = req.files['selfie'] ? req.files['selfie'][0] : null;
    const idCardFile = req.files['idCard'] ? req.files['idCard'][0] : null;

    if (!selfieFile || !idCardFile) {
      return res.status(400).json({ error: 'Both selfie and idCard are required.' });
    }

    // Call Python AI Service
    const aiResponse = await aiClient.verifyFaces(selfieFile.path, idCardFile.path);
    console.log("aiResponse", aiResponse);
    res.json({
      success: true,
      data: aiResponse
    });
  } catch (error) {
    console.error('Error in verification route:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

export default router;
