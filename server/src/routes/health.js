import express from 'express';
import { getPublicGenres } from '../constants/genres.js';

export function createHealthRouter({ config, db }) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'SyncSound',
      database: db.dialect,
      youtubeConfigured: config.youtubeConfigured,
      maxRoomParticipants: config.maxRoomParticipants,
      serverNowMs: Date.now()
    });
  });

  router.get('/genres', (_req, res) => {
    res.json({ genres: getPublicGenres() });
  });

  return router;
}
