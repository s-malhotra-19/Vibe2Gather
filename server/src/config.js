import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.join(__dirname, '../.env') });

function parseCsv(value) {
  if (!value) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const rawYouTubeKey = (process.env.YOUTUBE_API_KEY || '').trim();
const isPlaceholderKey =
  !rawYouTubeKey || rawYouTubeKey === 'your_youtube_data_api_v3_key_here';

const explicitCors = parseCsv(process.env.CORS_ORIGIN);
const explicitClientOrigin = (process.env.CLIENT_ORIGIN || '').trim().replace(/\/$/, '');
const derivedVercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : '',
  process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : ''
].filter(Boolean);

const corsOrigins = explicitCors.length
  ? explicitCors
  : [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      ...(explicitClientOrigin ? [explicitClientOrigin] : []),
      ...derivedVercelOrigins
    ];

export const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigins: [...new Set(corsOrigins)],
  hasExplicitCorsOrigin: explicitCors.length > 0,
  clientOrigin: explicitClientOrigin || 'http://localhost:5173',
  hasExplicitClientOrigin: Boolean(explicitClientOrigin),
  youtubeApiKey: isPlaceholderKey ? '' : rawYouTubeKey,
  youtubeConfigured: !isPlaceholderKey,
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(rootDir, process.env.SQLITE_PATH)
    : process.env.VERCEL
      ? '/tmp/syncsound.sqlite'
      : path.join(__dirname, '../data/syncsound.sqlite'),
  maxRoomParticipants: Math.max(2, Number(process.env.MAX_ROOM_PARTICIPANTS || 5)),
  reconnectGraceMs: Math.max(1000, Number(process.env.RECONNECT_GRACE_MS || 2 * 60 * 1000)),
  roomEmptyTtlMs: Number(process.env.ROOM_EMPTY_TTL_MS || 2 * 60 * 60 * 1000),
  youtubeCacheTtlMs: Number(process.env.YOUTUBE_CACHE_TTL_MS || 30 * 60 * 1000),
  maxPlaylistImportItems: Math.min(500, Math.max(10, Number(process.env.MAX_PLAYLIST_IMPORT_ITEMS || 200))),
  maxChatHistory: 150,
  rootDir,
  clientDistPath: path.join(rootDir, 'client/dist')
};
