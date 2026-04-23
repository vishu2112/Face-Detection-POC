const axios = require('axios');
const FormData = require('form-data');

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://127.0.0.1:8000';

async function processKyc(selfieFile, idDocumentFile, livenessMetadata = {}) {
  const formData = new FormData();
  
  formData.append('selfie', selfieFile.buffer, {
    filename: selfieFile.originalname,
    contentType: selfieFile.mimetype,
  });
  
  formData.append('idDocument', idDocumentFile.buffer, {
    filename: idDocumentFile.originalname,
    contentType: idDocumentFile.mimetype,
  });

  // Forward metadata
  if (livenessMetadata.headLeftPassed) formData.append('headLeftPassed', livenessMetadata.headLeftPassed);
  if (livenessMetadata.headRightPassed) formData.append('headRightPassed', livenessMetadata.headRightPassed);
  if (livenessMetadata.headUpPassed) formData.append('headUpPassed', livenessMetadata.headUpPassed);
  if (livenessMetadata.headDownPassed) formData.append('headDownPassed', livenessMetadata.headDownPassed);

  try {
    const response = await axios.post(`${PYTHON_API_URL}/internal/process-kyc`, formData, {
      headers: {
        ...formData.getHeaders(),
      },
      timeout: 15000, // Important: Allow time for AI processing
    });
    
    return response.data;
  } catch (error) {
    console.error('Error connecting to Python service:', error.message);
    if (error.response) {
      throw new Error(`Python Service Error: ${JSON.stringify(error.response.data)}`);
    } else {
      throw new Error(`Python Service Unreachable: ${error.message}`);
    }
  }
}

module.exports = {
  processKyc
};
