const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be'
]);

/**
 * Extracts a YouTube playlist ID from a URL or validates a raw playlist ID.
 * Returns null if invalid.
 */
export function extractPlaylistId(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Raw playlist ID (common prefixes: PL, UU, FL, RD, OLAK5uy_, etc.)
  if (!trimmed.includes('/') && !trimmed.includes('?') && PLAYLIST_ID_RE.test(trimmed)) {
    return trimmed;
  }

  let parsed;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProto);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) return null;

  const listParam = parsed.searchParams.get('list');
  if (listParam && PLAYLIST_ID_RE.test(listParam)) {
    return listParam;
  }

  return null;
}

export function isValidVideoId(videoId) {
  return typeof videoId === 'string' && VIDEO_ID_RE.test(videoId);
}

/**
 * Parses YouTube ISO-8601 duration strings (e.g. PT3M45S, PT1H2M3S) into total seconds.
 */
export function parseIsoDuration(iso) {
  if (typeof iso !== 'string' || !iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export function pickBestThumbnail(thumbnails, videoId) {
  if (thumbnails && typeof thumbnails === 'object') {
    const ordered = [
      thumbnails.medium,
      thumbnails.high,
      thumbnails.standard,
      thumbnails.default,
      thumbnails.maxres
    ];
    for (const candidate of ordered) {
      if (candidate?.url) return candidate.url;
    }
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '';
}

export function decodeHtmlEntities(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}
