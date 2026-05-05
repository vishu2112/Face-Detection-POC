import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import verificationRoutes from './routes/verification.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*', // In production, restrict to frontend URL
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

// Set up routes
app.use('/api/verify', verificationRoutes);

// In-memory liveness session log (POC; persist to a DB in production)
const livenessLog = [];

app.post('/api/liveness/event', (req, res) => {
  const { sessionId = null, step, status } = req.body || {};
  if (!step || !status) {
    return res.status(400).json({ error: 'step and status are required' });
  }
  const entry = { sessionId, step, status, timestamp: new Date().toISOString() };
  livenessLog.push(entry);
  if (livenessLog.length > 1000) livenessLog.shift();
  console.log('[liveness]', entry);
  res.json({ ok: true });
});

app.get('/api/liveness/log', (req, res) => {
  const { sessionId } = req.query;
  const entries = sessionId
    ? livenessLog.filter(e => e.sessionId === sessionId)
    : livenessLog.slice(-100);
  res.json(entries);
});

// WebSockets for liveness
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // When frontend sends a frame for liveness detection
  socket.on('frame', (data) => {
    // In a real implementation, you might forward this to the Python AI service
    // via a WebSocket connection to the AI service, or process it here.
    // For this POC, we will expect the frontend to connect directly to the Python AI
    // service for WebSockets to reduce latency, OR we proxy it.
    // Since we'll have Python expose a WS endpoint, this Node WS can be used for session events.
    console.log('Received frame from client');
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3005;
server.listen(PORT, () => {
  console.log(`Node backend running on port ${PORT}`);
});
