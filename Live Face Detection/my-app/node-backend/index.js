require('dotenv').config();
const express = require('express');
const cors = require('cors');
const kycRoutes = require('./routes/kyc.routes');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Routes
app.use('/api/v1/kyc', kycRoutes);

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'kyc-api-gateway' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[Error:', err.message, ']');
  res.status(500).json({ error: 'Internal Server Error', details: err.message });
});

app.listen(PORT, () => {
  console.log(`Node.js API Gateway listening on port ${PORT}`);
});
