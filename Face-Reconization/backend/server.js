import 'dotenv/config';

import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { WebSocketServer } from 'ws';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

import verificationRoutes from './routes/verification.js';
import livenessRoutes from './routes/liveness.js';
import { attachLivenessWebSocket } from './lib/livenessSocket.js';
import { checkAwsCredentialsAtStartup } from './lib/awsClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

// Existing socket.io listener kept for backwards compatibility with any
// frontend code that still expects it. The liveness frame loop runs on a
// separate raw WebSocket at /ws/liveness — see attachLivenessWebSocket below.
const io = new SocketIOServer(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Ensure uploads directory exists (multer expects it to be writable).
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

app.get('/', (_req, res) => {
  res.json({ status: 'backend running', version: '2.0.0' });
});

// HTTP routes
app.use('/api/verify', verificationRoutes);
app.use('/api', verificationRoutes); // exposes /api/verifications and /api/verifications/:id/:file
app.use('/api/liveness', livenessRoutes);

// ── Liveness WebSocket ──────────────────────────────────────────────────────
// Raw `ws` server (NOT socket.io) at path /ws/liveness because the frontend
// uses the browser's native WebSocket and exchanges binary JPEG frames.
// noServer:true lets us bind selectively to the upgrade path so socket.io
// can keep handling its own upgrades.
const livenessWss = new WebSocketServer({ noServer: true });
attachLivenessWebSocket(livenessWss);

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (url.pathname === '/ws/liveness') {
    livenessWss.handleUpgrade(request, socket, head, (ws) => {
      livenessWss.emit('connection', ws, request);
    });
  }
  // socket.io has its own handler attached during construction; if neither
  // path matches, leave the socket alone — socket.io will close it.
});

// Legacy socket.io connection — left as a no-op listener so existing client
// code doesn't error if it dials in.
io.on('connection', (socket) => {
  console.log(`Client connected (socket.io): ${socket.id}`);
  socket.on('disconnect', () => {
    console.log(`Client disconnected (socket.io): ${socket.id}`);
  });
});

const PORT = Number(process.env.PORT) || 3005;

// Surface missing AWS creds loudly at startup so the operator notices
// immediately instead of after every frame returns "Face not detected".
checkAwsCredentialsAtStartup();

server.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
});
