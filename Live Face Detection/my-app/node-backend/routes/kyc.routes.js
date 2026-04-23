const express = require('express');
const multer = require('multer');
const router = express.Router();
const { processKyc } = require('../services/pythonService');

// Configure multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Endpoint to receive files
router.post('/verify', upload.fields([
  { name: 'selfie', maxCount: 1 },
  { name: 'idDocument', maxCount: 1 }
]), async (req, res, next) => {
  try {
    if (!req.files || !req.files.selfie || !req.files.idDocument) {
      return res.status(400).json({ error: 'Both selfie and idDocument are required.' });
    }

    const selfieFile = req.files.selfie[0];
    const idDocumentFile = req.files.idDocument[0];

    const livenessMetadata = {
      headLeftPassed: req.body.headLeftPassed,
      headRightPassed: req.body.headRightPassed,
      headUpPassed: req.body.headUpPassed,
      headDownPassed: req.body.headDownPassed
    };

    // Forward to Python AI service
    const result = await processKyc(selfieFile, idDocumentFile, livenessMetadata);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
