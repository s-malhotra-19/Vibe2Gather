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

export const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigins: parseCsv(
    process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
  ),
  clientOrigin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  hasExplicitClientOrigin: Boolean((process.env.CLIENT_ORIGIN || '').trim()),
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
