import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createDatabase } from './db/index.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createRoomsRouter } from './routes/rooms.js';
import { createYouTubeRouter } from './routes/youtube.js';
import { createRecommendationService } from './services/recommendations.js';
import { createRoomService } from './services/roomService.js';
import { createYouTubeService } from './services/youtubeService.js';
import { attachSocketHandlers } from './socket/handlers.js';
import { AppError } from './utils/validation.js';

export async function createAppServer(config, options = {}) {
  const db = options.db || (await createDatabase(config));
  // Only reset online participants on a true standalone server restart,
  // NEVER on serverless cold starts (which would mark active users as reconnecting).
  if (!process.env.VERCEL && !options.skipMarkReconnecting) {
    await db.markAllParticipantsReconnecting(Date.now());
  }

  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);

  const corsOriginFn = (origin, callback) => {
    if (!origin) return callback(null, true);
    if (!config.corsOrigins.length || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')) {
      return callback(null, true);
    }
    return callback(null, false);
  };

  app.use(
    cors({
      origin: corsOriginFn,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Participant-Token', 'X-Client-Id']
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const io = new SocketIOServer(server, {
    cors: {
      origin: corsOriginFn,
      methods: ['GET', 'POST'],
      credentials: false
    },
    pingInterval: 20000,
    pingTimeout: 20000
  });

  const roomService = createRoomService({ db, config });
  const youtubeService =
    options.youtubeService ||
    createYouTubeService({
      apiKey: config.youtubeApiKey,
      db,
      cacheTtlMs: config.youtubeCacheTtlMs,
      maxPlaylistItems: config.maxPlaylistImportItems,
      fetchImpl: options.fetchImpl || fetch
    });
  const recommendationService = createRecommendationService({
    youtubeService,
    db,
    cacheTtlMs: config.youtubeCacheTtlMs
  });
  const auth = createAuthMiddleware(roomService);

  attachSocketHandlers({ io, roomService, recommendationService });

  // REST API routes
  app.use('/api', createHealthRouter({ config, db }));
  app.use('/api/rooms', createRoomsRouter({ roomService, auth, io }));
  app.use(
    '/api/rooms/:inviteToken/youtube',
    createYouTubeRouter({ youtubeService, recommendationService, roomService, auth })
  );

  // Unknown API route handler
  app.use('/api/*', (_req, _res, next) => {
    next(new AppError(404, 'API_NOT_FOUND', 'API endpoint not found.'));
  });

  // Serve built frontend in production when client/dist exists
  if (fs.existsSync(config.clientDistPath)) {
    app.use(express.static(config.clientDistPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        return next();
      }
      return res.sendFile(path.join(config.clientDistPath, 'index.html'));
    });
  }

  // Central error handler
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details
        }
      });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Invalid JSON request body.' }
      });
    }
    console.error('[SyncSound Server Error]', err);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.'
      }
    });
  });

  // Periodic stale room & expired cache pruning
  const cleanupTimer = setInterval(() => {
    roomService.cleanupStaleRooms().catch(() => {});
  }, 15 * 60 * 1000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  async function close() {
    clearInterval(cleanupTimer);
    roomService.shutdownTimers();
    await new Promise((resolve) => io.close(() => resolve()));
    if (server.listening) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await db.close();
  }

  return { app, server, io, db, roomService, youtubeService, recommendationService, close };
}
