import express from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { sanitizeSearchQuery, validateGenreInput } from '../utils/validation.js';

export function createYouTubeRouter({ youtubeService, recommendationService, roomService, auth }) {
  const router = express.Router({ mergeParams: true });

  const searchLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 30,
    message: 'YouTube search rate limit reached. Please wait a moment.'
  });

  // Host-only YouTube search (keeps YOUTUBE_API_KEY strictly on the backend)
  router.get('/search', auth.requireHost(), searchLimiter, async (req, res, next) => {
    try {
      const query = sanitizeSearchQuery(req.query.q);
      const maxResults = Math.min(20, Math.max(1, Number(req.query.limit || 12)));
      const result = await youtubeService.searchVideos(query, { maxResults });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Host-only YouTube playlist import with pagination & availability check
  router.post('/playlist', auth.requireHost(), searchLimiter, async (req, res, next) => {
    try {
      const url = req.body?.url || req.body?.playlistId || '';
      const result = await youtubeService.importPlaylist(url);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Host-only dynamic genre recommendations (top 5)
  router.get('/recommendations', auth.requireHost(), searchLimiter, async (req, res, next) => {
    try {
      const genreId = validateGenreInput(req.query.genre) || req.room.genre;
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const excludeVideoIds = await roomService.getExcludedVideoIdsForRecs(req.room);
      const result = await recommendationService.getRecommendations(genreId, {
        excludeVideoIds,
        forceRefresh
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
