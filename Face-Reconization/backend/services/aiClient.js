import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';

// Use 127.0.0.1 explicitly: Node 17+ resolves `localhost` to ::1 (IPv6) first
// on Windows, but uvicorn binds to 0.0.0.0 (IPv4 only) → ECONNREFUSED ::1:8000.
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

export const aiClient = {
  getVerificationState: async (clientId) => {
    try {
      const response = await axios.get(`${AI_SERVICE_URL}/verification/state`, {
        params: { clientId }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching verification state:', error.message);
      throw error;
    }
  },

  verifyFaces: async (selfiePath, idCardPath, clientId) => {
    const formData = new FormData();
    formData.append('selfie', fs.createReadStream(selfiePath));
    formData.append('idCard', fs.createReadStream(idCardPath));
    if (clientId) {
      // The AI service uses this to track retries and lock the user out
      // after MAX_RETRIES failures, routing them to the manual flow.
      formData.append('clientId', clientId);
    }

    try {
      const response = await axios.post(`${AI_SERVICE_URL}/analyze`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
      });
      return response.data;
    } catch (error) {
      console.error('Error calling AI Service:', error.message);
      throw error;
    }
  }
};
