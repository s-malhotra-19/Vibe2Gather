import { isValidGenre } from '../constants/genres.js';
import { isValidVideoId } from './youtube.js';

export function sanitizeDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 28);
}

export function sanitizeClientId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (cleaned.length < 8 || cleaned.length > 80) return '';
  return cleaned;
}

export function sanitizeRoomName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 48);
}

export function sanitizeChatMessage(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 500);
}

export function sanitizeSearchQuery(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 120);
}

export function validateVideoTrack(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const videoId = String(raw.videoId || '').trim();
  if (!isValidVideoId(videoId)) return null;

  const title = String(raw.title || 'Untitled Track')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 180);
  const channelTitle = String(raw.channelTitle || 'YouTube')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 100);
  const rawThumb = String(raw.thumbnailUrl || '').trim();
  const safeThumb = /^https?:\/\/[a-z0-9.-]*(ytimg\.com|ggpht\.com|googleusercontent\.com)\//i.test(rawThumb)
    ? rawThumb
    : `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
  const durationSec = Math.max(0, Math.min(86400, Math.round(Number(raw.durationSec || 0))));
  const source = ['search', 'playlist', 'recommendation'].includes(raw.source)
    ? raw.source
    : 'search';

  return {
    videoId,
    title: title || 'Untitled Track',
    channelTitle: channelTitle || 'YouTube',
    thumbnailUrl: safeThumb,
    durationSec,
    source
  };
}

export function validateGenreInput(genre) {
  if (typeof genre !== 'string') return null;
  const normalized = genre.trim().toLowerCase();
  return isValidGenre(normalized) ? normalized : null;
}

export class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
