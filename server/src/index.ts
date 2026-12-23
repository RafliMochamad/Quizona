import express from 'express';
import http from 'node:http';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { Server } from 'socket.io';
import { env } from './config/env';
import { errorHandler } from './utils/http';
import { registerSocketHandlers } from './sockets';
import authRoutes from './routes/auth.routes';
import quizRoutes from './routes/quiz.routes';
import uploadRoutes from './routes/upload.routes';
import gameRoutes from './routes/game.routes';
import reportRoutes from './routes/report.routes';
import assignmentRoutes from './routes/assignment.routes';
import dashboardRoutes from './routes/dashboard.routes';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  maxHttpBufferSize: 1e6,
});

app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));

fs.mkdirSync(env.uploadDir, { recursive: true });
app.use('/uploads', express.static(env.uploadDir, { maxAge: '7d' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'Quizora API', time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found' }));

// Serve the built client in production (after `npm run build`).
if (fs.existsSync(path.join(env.clientDist, 'index.html'))) {
  app.use(express.static(env.clientDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(env.clientDist, 'index.html')));
}

app.use(errorHandler);
registerSocketHandlers(io);

server.listen(env.port, env.host, () => {
  console.log(`[server] Quizora API listening on http://${env.host}:${env.port}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
