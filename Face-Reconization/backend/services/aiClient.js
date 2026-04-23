import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

export const aiClient = {
  verifyFaces: async (selfiePath, idCardPath) => {
    const formData = new FormData();
    formData.append('selfie', fs.createReadStream(selfiePath));
    formData.append('idCard', fs.createReadStream(idCardPath));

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
