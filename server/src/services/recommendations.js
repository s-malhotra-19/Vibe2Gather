import { getGenre } from '../constants/genres.js';

/**
 * Scores a YouTube video result for genre relevance and listening-party suitability.
 * Note: YouTube Data API v3 does not expose a dedicated genre recommendation endpoint,
 * so SyncSound combines curated genre query pools, duration filtering, keyword scoring,
 * and queue deduplication to produce practical, replaceable recommendations.
 */
function scoreCandidate(video, genre) {
  const titleLower = String(video.title || '').toLowerCase();
  const channelLower = String(video.channelTitle || '').toLowerCase();
  const duration = Number(video.durationSec || 0);

  let score = 10;

  // Prefer regular song lengths (1m15s to 9m30s) over 10-second clips or 3-hour compilations
  if (duration >= 90 && duration <= 540) {
    score += 18;
  } else if (duration >= 60 && duration <= 900) {
    score += 8;
  } else if (duration > 1800) {
    score -= 22;
  } else if (duration > 0 && duration < 60) {
    score -= 15;
  }

  // Avoid livestreams inside automated recommendations
  if (video.liveBroadcastContent === 'live') {
    score -= 35;
  }

  // Reward genre mood keywords
  for (const kw of genre.moodKeywords || []) {
    if (titleLower.includes(kw)) score += 6;
    if (channelLower.includes(kw)) score += 2;
  }

  // Reward music-oriented signals
  if (
    titleLower.includes('official audio') ||
    titleLower.includes('official music video') ||
    titleLower.includes('official video') ||
    titleLower.includes('lyrics') ||
    channelLower.includes('vevo') ||
    channelLower.includes('topic')
  ) {
    score += 7;
  }

  // Slightly deprioritize long compilation mixes
  if (
    titleLower.includes('playlist') ||
    titleLower.includes('1 hour') ||
    titleLower.includes('2 hours') ||
    titleLower.includes('nonstop') ||
    titleLower.includes('full album')
  ) {
    score -= 18;
  }

  return score;
}

export function createRecommendationService({ youtubeService, db, cacheTtlMs }) {
  async function getRecommendations(genreId, { excludeVideoIds = [], forceRefresh = false } = {}) {
    const genre = getGenre(genreId);
    const excludeSet = new Set(excludeVideoIds.filter(Boolean));
    const poolCacheKey = `recs:pool:${genre.id}`;

    let candidates = null;
    if (!forceRefresh && db) {
      candidates = await db.getCache(poolCacheKey);
    }

    if (!candidates) {
      // Pick 2 queries from the genre profile (rotated on refresh) to balance relevance & quota usage
      const queryIndex = forceRefresh
        ? Math.floor(Math.random() * genre.searchQueries.length)
        : 0;
      const query = genre.searchQueries[queryIndex];

      const { items } = await youtubeService.searchVideos(query, {
        maxResults: 18,
        cacheBypass: forceRefresh,
        musicOnly: true
      });

      candidates = items.map((item) => ({
        ...item,
        source: 'recommendation',
        relevanceScore: scoreCandidate(item, genre)
      }));

      // Sort best candidates first
      candidates.sort((a, b) => b.relevanceScore - a.relevanceScore);

      if (db && candidates.length > 0) {
        await db.setCache(poolCacheKey, candidates, Date.now() + cacheTtlMs);
      }
    }

    // Deduplicate and exclude songs already in the room queue/current playback
    const seen = new Set();
    const filtered = [];
    for (const item of candidates) {
      if (seen.has(item.videoId) || excludeSet.has(item.videoId)) continue;
      seen.add(item.videoId);
      filtered.push(item);
    }

    // If force-refreshing, add slight variety among top-scoring candidates
    let ranked = filtered;
    if (forceRefresh && filtered.length > 5) {
      const topPool = filtered.slice(0, Math.min(12, filtered.length));
      for (let i = topPool.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [topPool[i], topPool[j]] = [topPool[j], topPool[i]];
      }
      ranked = topPool;
    }

    const topFive = ranked.slice(0, 5).map(({ relevanceScore, ...rest }) => ({
      ...rest,
      source: 'recommendation'
    }));

    return {
      genre: genre.id,
      genreLabel: genre.label,
      method: 'youtube-genre-query-ranking',
      items: topFive,
      generatedAtMs: Date.now()
    };
  }

  return {
    getRecommendations
  };
}
