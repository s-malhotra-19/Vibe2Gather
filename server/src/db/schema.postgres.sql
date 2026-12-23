-- SyncSound PostgreSQL / Supabase Schema
-- Run this script in your PostgreSQL or Supabase SQL editor when setting DATABASE_URL.

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL UNIQUE,
  invite_token TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  host_participant_id TEXT,
  genre TEXT NOT NULL DEFAULT 'chill',
  scene_variant TEXT NOT NULL DEFAULT 'rose-moon',
  playback_status TEXT NOT NULL DEFAULT 'idle',
  current_queue_item_id TEXT,
  current_video_id TEXT,
  current_title TEXT,
  current_channel TEXT,
  current_thumbnail TEXT,
  current_duration_sec INTEGER NOT NULL DEFAULT 0,
  current_bpm DOUBLE PRECISION NOT NULL DEFAULT 120,
  current_beat_offset_ms INTEGER NOT NULL DEFAULT 0,
  playback_position_sec DOUBLE PRECISION NOT NULL DEFAULT 0,
  playback_updated_at_ms BIGINT NOT NULL,
  playback_version INTEGER NOT NULL DEFAULT 0,
  created_at_ms BIGINT NOT NULL,
  last_activity_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_rooms_invite_token ON rooms(invite_token);
CREATE INDEX IF NOT EXISTS idx_rooms_last_activity ON rooms(last_activity_at_ms);

CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  client_id TEXT,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('host', 'guest')),
  token_hash TEXT NOT NULL UNIQUE,
  avatar_color TEXT NOT NULL,
  connection_state TEXT NOT NULL DEFAULT 'online' CHECK (connection_state IN ('online', 'reconnecting', 'left', 'kicked')),
  is_kicked INTEGER NOT NULL DEFAULT 0,
  permissions_json TEXT NOT NULL DEFAULT '{"playback":false,"skip":false,"add":false,"manageQueue":false}',
  player_state TEXT NOT NULL DEFAULT 'idle',
  socket_id TEXT,
  joined_at_ms BIGINT NOT NULL,
  last_seen_at_ms BIGINT NOT NULL,
  disconnected_at_ms BIGINT
);

CREATE INDEX IF NOT EXISTS idx_participants_room ON participants(room_id);
CREATE INDEX IF NOT EXISTS idx_participants_token_hash ON participants(token_hash);

CREATE TABLE IF NOT EXISTS queue_items (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL,
  added_by_name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'search',
  created_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_room_pos ON queue_items(room_id, position);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  participant_id TEXT,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'user' CHECK (type IN ('user', 'system')),
  body TEXT NOT NULL,
  genre_at_send TEXT NOT NULL,
  created_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_room_time ON chat_messages(room_id, created_at_ms);

CREATE TABLE IF NOT EXISTS youtube_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  expires_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_youtube_cache_expires ON youtube_cache(expires_at_ms);

CREATE TABLE IF NOT EXISTS kicked_clients (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  kicked_at_ms BIGINT NOT NULL,
  PRIMARY KEY (room_id, client_id)
);

CREATE TABLE IF NOT EXISTS played_history (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  added_by_name TEXT NOT NULL,
  played_at_ms BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_history_room_time ON played_history(room_id, played_at_ms DESC);

CREATE TABLE IF NOT EXISTS song_tempos (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  bpm DOUBLE PRECISION NOT NULL DEFAULT 120,
  beat_offset_ms INTEGER NOT NULL DEFAULT 0,
  updated_at_ms BIGINT NOT NULL,
  PRIMARY KEY (room_id, video_id)
);
