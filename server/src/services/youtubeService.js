import { AppError } from '../utils/validation.js';
import {
  decodeHtmlEntities,
  extractPlaylistId,
  isValidVideoId,
  parseIsoDuration,
  pickBestThumbnail
} from '../utils/youtube.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const UNAVAILABLE_TITLES = new Set(['Deleted video', 'Private video']);

export function createYouTubeService({ apiKey, db, cacheTtlMs, maxPlaylistItems = 200, fetchImpl = fetch }) {
  const isConfigured = Boolean(apiKey);

  function ensureConfigured() {
    if (!isConfigured) {
      throw new AppError(
        503,
        'YOUTUBE_API_NOT_CONFIGURED',
        'YouTube Data API v3 key is not configured on the server. Add YOUTUBE_API_KEY to your .env file to enable search, playlist import, and live recommendations.'
      );
    }
  }

  async function apiGet(endpoint, params) {
    ensureConfigured();
    const url = new URL(`${YT_API_BASE}/${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
    url.searchParams.set('key', apiKey);

    let res;
    try {
      res = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000)
      });
    } catch (err) {
      throw new AppError(
        502,
        'YOUTUBE_NETWORK_ERROR',
        `Unable to reach YouTube Data API: ${err.message}`
      );
    }

    let data;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const reason = data?.error?.errors?.[0]?.reason || '';
      const message = data?.error?.message || `YouTube API error (${res.status})`;

      if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
        throw new AppError(
          429,
          'YOUTUBE_QUOTA_EXCEEDED',
          'YouTube Data API daily quota has been exceeded. Try again later or configure a fresh API key.'
        );
      }
      if (reason === 'keyInvalid' || reason === 'accessNotConfigured') {
        throw new AppError(
          503,
          'YOUTUBE_API_KEY_INVALID',
          'The configured YOUTUBE_API_KEY is invalid or does not have YouTube Data API v3 enabled.'
        );
      }
      if (res.status === 404 || reason === 'playlistNotFound') {
        throw new AppError(
          404,
          'YOUTUBE_NOT_FOUND',
          'Playlist or video was not found. Make sure it exists and is set to Public.'
        );
      }
      if (res.status === 403 && reason === 'playlistItemsNotAccessible') {
        throw new AppError(
          403,
          'YOUTUBE_PLAYLIST_PRIVATE',
          'This playlist is private or inaccessible. Only publicly accessible playlists can be imported.'
        );
      }

      throw new AppError(res.status >= 400 && res.status < 500 ? res.status : 502, 'YOUTUBE_API_ERROR', message);
    }

    return data;
  }

  /**
   * Batches videos.list calls (50 IDs per request) to retrieve exact durations,
   * embeddability, and filter out deleted/private videos.
   */
  async function fetchVideoDetails(videoIds) {
    const uniqueIds = [...new Set(videoIds.filter(isValidVideoId))];
    const detailsMap = new Map();

    for (let i = 0; i < uniqueIds.length; i += 50) {
      const chunk = uniqueIds.slice(i, i + 50);
      const data = await apiGet('videos', {
        part: 'snippet,contentDetails,status',
        id: chunk.join(','),
        maxResults: 50
      });

      for (const item of data.items || []) {
        const privacy = item.status?.privacyStatus;
        const embeddable = item.status?.embeddable !== false;
        const uploadStatus = item.status?.uploadStatus;
        const title = decodeHtmlEntities(item.snippet?.title || '');

        if (
          privacy === 'private' ||
          uploadStatus === 'rejected' ||
          uploadStatus === 'deleted' ||
          !embeddable ||
          UNAVAILABLE_TITLES.has(title)
        ) {
          continue;
        }

        detailsMap.set(item.id, {
          videoId: item.id,
          title: title || 'Untitled Video',
          channelTitle: decodeHtmlEntities(item.snippet?.channelTitle || 'YouTube'),
          thumbnailUrl: pickBestThumbnail(item.snippet?.thumbnails, item.id),
          durationSec: parseIsoDuration(item.contentDetails?.duration || ''),
          embeddable: true,
          liveBroadcastContent: item.snippet?.liveBroadcastContent || 'none'
        });
      }
    }

    return detailsMap;
  }

  async function searchVideos(query, { maxResults = 12, cacheBypass = false, musicOnly = false } = {}) {
    ensureConfigured();
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) {
      throw new AppError(400, 'INVALID_QUERY', 'Please enter a search term.');
    }

    const limit = Math.min(25, Math.max(1, Number(maxResults || 12)));
    const cacheKey = `search:${musicOnly ? 'm' : 'a'}:${limit}:${cleanQuery.toLowerCase()}`;

    if (!cacheBypass && db) {
      const cached = await db.getCache(cacheKey);
      if (cached) {
        return { items: cached, cached: true };
      }
    }

    const searchParams = {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: limit,
      q: cleanQuery
    };
    if (musicOnly) {
      searchParams.videoCategoryId = '10';
    }

    const searchData = await apiGet('search', searchParams);
    const ids = (searchData.items || [])
      .map((item) => item?.id?.videoId)
      .filter(isValidVideoId);

    if (!ids.length) {
      return { items: [], cached: false };
    }

    const detailsMap = await fetchVideoDetails(ids);
    const items = [];
    for (const id of ids) {
      const detail = detailsMap.get(id);
      if (detail) {
        items.push({ ...detail, source: 'search' });
      }
    }

    if (db && items.length > 0) {
      await db.setCache(cacheKey, items, Date.now() + cacheTtlMs);
    }

    return { items, cached: false };
  }

  async function importPlaylist(urlOrId) {
    ensureConfigured();
    const playlistId = extractPlaylistId(urlOrId);
    if (!playlistId) {
      throw new AppError(
        400,
        'INVALID_PLAYLIST_URL',
        'Please paste a valid YouTube playlist URL (for example: https://www.youtube.com/playlist?list=PL...).'
      );
    }

    // Fetch playlist metadata first
    const metaData = await apiGet('playlists', {
      part: 'snippet,status,contentDetails',
      id: playlistId,
      maxResults: 1
    });

    const playlist = metaData.items?.[0];
    if (!playlist) {
      throw new AppError(
        404,
        'YOUTUBE_PLAYLIST_NOT_FOUND',
        'Could not find that playlist. Check the link and make sure the playlist is public.'
      );
    }

    if (playlist.status?.privacyStatus === 'private') {
      throw new AppError(
        403,
        'YOUTUBE_PLAYLIST_PRIVATE',
        'This playlist is private. Change its visibility to Public or Unlisted on YouTube and try again.'
      );
    }

    const rawItems = [];
    let pageToken = '';
    let truncated = false;
    let totalReported = Number(playlist.contentDetails?.itemCount || 0);

    do {
      const pageData = await apiGet('playlistItems', {
        part: 'snippet,contentDetails,status',
        playlistId,
        maxResults: 50,
        pageToken
      });

      for (const item of pageData.items || []) {
        rawItems.push(item);
        if (rawItems.length >= maxPlaylistItems) {
          truncated = Boolean(pageData.nextPageToken) || totalReported > maxPlaylistItems;
          break;
        }
      }

      if (rawItems.length >= maxPlaylistItems) {
        break;
      }
      pageToken = pageData.nextPageToken || '';
    } while (pageToken);

    if (rawItems.length === 0) {
      return {
        playlistId,
        playlistTitle: decodeHtmlEntities(playlist.snippet?.title || 'Untitled Playlist'),
        playlistChannel: decodeHtmlEntities(playlist.snippet?.channelTitle || 'YouTube'),
        totalFound: 0,
        playableCount: 0,
        unavailableCount: 0,
        truncated: false,
        items: [],
        unavailableSample: []
      };
    }

    const candidateVideoIds = rawItems
      .map((item) => item.contentDetails?.videoId || item.snippet?.resourceId?.videoId)
      .filter(isValidVideoId);

    const detailsMap = await fetchVideoDetails(candidateVideoIds);
    const seenVideoIds = new Set();
    const playableItems = [];
    const unavailableSample = [];
    let unavailableCount = 0;

    for (const item of rawItems) {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      const snippetTitle = decodeHtmlEntities(item.snippet?.title || '');
      const status = item.status?.privacyStatus;

      if (
        !isValidVideoId(videoId) ||
        status === 'private' ||
        UNAVAILABLE_TITLES.has(snippetTitle) ||
        !detailsMap.has(videoId)
      ) {
        unavailableCount += 1;
        if (unavailableSample.length < 10) {
          unavailableSample.push({
            videoId: videoId || null,
            title: snippetTitle || 'Unavailable video',
            reason:
              status === 'private'
                ? 'Private'
                : snippetTitle === 'Deleted video'
                  ? 'Deleted'
                  : 'Unavailable or non-embeddable'
          });
        }
        continue;
      }

      if (seenVideoIds.has(videoId)) {
        continue;
      }
      seenVideoIds.add(videoId);
      const detail = detailsMap.get(videoId);
      playableItems.push({ ...detail, source: 'playlist' });
    }

    return {
      playlistId,
      playlistTitle: decodeHtmlEntities(playlist.snippet?.title || 'Untitled Playlist'),
      playlistChannel: decodeHtmlEntities(playlist.snippet?.channelTitle || 'YouTube'),
      totalFound: rawItems.length,
      playableCount: playableItems.length,
      unavailableCount,
      truncated,
      items: playableItems,
      unavailableSample
    };
  }

  return {
    isConfigured,
    searchVideos,
    importPlaylist,
    fetchVideoDetails
  };
}
