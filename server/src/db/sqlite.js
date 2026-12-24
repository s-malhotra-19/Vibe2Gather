import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function mapRoom(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomCode: row.room_code,
    inviteToken: row.invite_token,
    name: row.name,
    hostParticipantId: row.host_participant_id,
    genre: row.genre,
    sceneVariant: row.scene_variant || 'rose-moon',
    playbackStatus: row.playback_status,
    currentQueueItemId: row.current_queue_item_id,
    currentVideoId: row.current_video_id,
    currentTitle: row.current_title,
    currentChannel: row.current_channel,
    currentThumbnail: row.current_thumbnail,
    currentDurationSec: Number(row.current_duration_sec || 0),
    currentBpm: Number(row.current_bpm || 120),
    currentBeatOffsetMs: Number(row.current_beat_offset_ms || 0),
    playbackPositionSec: Number(row.playback_position_sec || 0),
    playbackUpdatedAtMs: Number(row.playback_updated_at_ms || 0),
    playbackVersion: Number(row.playback_version || 0),
    createdAtMs: Number(row.created_at_ms || 0),
    lastActivityAtMs: Number(row.last_activity_at_ms || 0)
  };
}

function parsePermissions(jsonStr, role) {
  if (role === 'host') {
    return { playback: true, skip: true, add: true, manageQueue: true };
  }
  try {
    const parsed = JSON.parse(jsonStr || '{}');
    return {
      playback: Boolean(parsed.playback),
      skip: Boolean(parsed.skip),
      add: Boolean(parsed.add),
      manageQueue: Boolean(parsed.manageQueue)
    };
  } catch {
    return { playback: false, skip: false, add: false, manageQueue: false };
  }
}

function mapParticipant(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    clientId: row.client_id || null,
    displayName: row.display_name,
    role: row.role,
    tokenHash: row.token_hash,
    avatarColor: row.avatar_color,
    connectionState: row.connection_state,
    isKicked: Boolean(row.is_kicked),
    permissions: parsePermissions(row.permissions_json, row.role),
    playerState: row.player_state,
    socketId: row.socket_id,
    joinedAtMs: Number(row.joined_at_ms || 0),
    lastSeenAtMs: Number(row.last_seen_at_ms || 0),
    disconnectedAtMs: row.disconnected_at_ms ? Number(row.disconnected_at_ms) : null
  };
}

function mapHistoryItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    videoId: row.video_id,
    title: row.title,
    channelTitle: row.channel_title,
    thumbnailUrl: row.thumbnail_url,
    durationSec: Number(row.duration_sec || 0),
    addedByName: row.added_by_name,
    playedAtMs: Number(row.played_at_ms || 0)
  };
}

function mapQueueItem(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    videoId: row.video_id,
    title: row.title,
    channelTitle: row.channel_title,
    thumbnailUrl: row.thumbnail_url,
    durationSec: Number(row.duration_sec || 0),
    position: Number(row.position || 0),
    addedByName: row.added_by_name,
    source: row.source,
    createdAtMs: Number(row.created_at_ms || 0)
  };
}

function mapMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    participantId: row.participant_id,
    senderName: row.sender_name,
    senderRole: row.sender_role,
    type: row.type,
    body: row.body,
    genreAtSend: row.genre_at_send,
    createdAtMs: Number(row.created_at_ms || 0)
  };
}

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export async function createSqliteDb(sqlitePath) {
  if (sqlitePath !== ':memory:') {
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  }

  const db = new DatabaseSync(sqlitePath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL UNIQUE,
      invite_token TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      host_participant_id TEXT,
      genre TEXT NOT NULL DEFAULT 'chill',
      playback_status TEXT NOT NULL DEFAULT 'idle',
      current_queue_item_id TEXT,
      current_video_id TEXT,
      current_title TEXT,
      current_channel TEXT,
      current_thumbnail TEXT,
      current_duration_sec INTEGER NOT NULL DEFAULT 0,
      playback_position_sec REAL NOT NULL DEFAULT 0,
      playback_updated_at_ms INTEGER NOT NULL,
      playback_version INTEGER NOT NULL DEFAULT 0,
      created_at_ms INTEGER NOT NULL,
      last_activity_at_ms INTEGER NOT NULL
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
      connection_state TEXT NOT NULL DEFAULT 'online' CHECK (connection_state IN ('online', 'reconnecting', 'left')),
      player_state TEXT NOT NULL DEFAULT 'idle',
      socket_id TEXT,
      joined_at_ms INTEGER NOT NULL,
      last_seen_at_ms INTEGER NOT NULL,
      disconnected_at_ms INTEGER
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
      created_at_ms INTEGER NOT NULL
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
      created_at_ms INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_room_time ON chat_messages(room_id, created_at_ms);

    CREATE TABLE IF NOT EXISTS youtube_cache (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      expires_at_ms INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_youtube_cache_expires ON youtube_cache(expires_at_ms);
  `);

  // Non-destructive migrations for existing SQLite databases
  ensureColumn(db, 'rooms', 'scene_variant', "TEXT NOT NULL DEFAULT 'rose-moon'");
  ensureColumn(db, 'rooms', 'current_bpm', 'REAL NOT NULL DEFAULT 120');
  ensureColumn(db, 'rooms', 'current_beat_offset_ms', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'participants', 'client_id', 'TEXT');
  ensureColumn(db, 'participants', 'disconnected_at_ms', 'INTEGER');
  ensureColumn(db, 'participants', 'is_kicked', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(
    db,
    'participants',
    'permissions_json',
    "TEXT NOT NULL DEFAULT '{\"playback\":false,\"skip\":false,\"add\":false,\"manageQueue\":false}'"
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_participants_room_client ON participants(room_id, client_id);');
  db.exec(`
    CREATE TABLE IF NOT EXISTS kicked_clients (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      client_id TEXT NOT NULL,
      kicked_at_ms INTEGER NOT NULL,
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
      played_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_history_room_time ON played_history(room_id, played_at_ms DESC);
    CREATE TABLE IF NOT EXISTS song_tempos (
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      video_id TEXT NOT NULL,
      bpm REAL NOT NULL DEFAULT 120,
      beat_offset_ms INTEGER NOT NULL DEFAULT 0,
      updated_at_ms INTEGER NOT NULL,
      PRIMARY KEY (room_id, video_id)
    );
  `);
  // Migrate removed 'edm' genre to 'phonk'
  db.exec("UPDATE rooms SET genre = 'phonk' WHERE genre = 'edm';");
  db.exec("UPDATE chat_messages SET genre_at_send = 'phonk' WHERE genre_at_send = 'edm';");

  return {
    dialect: 'sqlite',

    async close() {
      db.close();
    },

    async createRoom(room) {
      db.prepare(`
        INSERT INTO rooms (
          id, room_code, invite_token, name, host_participant_id, genre,
          playback_status, current_queue_item_id, current_video_id, current_title,
          current_channel, current_thumbnail, current_duration_sec,
          playback_position_sec, playback_updated_at_ms, playback_version,
          created_at_ms, last_activity_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        room.id,
        room.roomCode,
        room.inviteToken,
        room.name,
        room.hostParticipantId ?? null,
        room.genre,
        room.playbackStatus,
        room.currentQueueItemId ?? null,
        room.currentVideoId ?? null,
        room.currentTitle ?? null,
        room.currentChannel ?? null,
        room.currentThumbnail ?? null,
        room.currentDurationSec ?? 0,
        room.playbackPositionSec ?? 0,
        room.playbackUpdatedAtMs,
        room.playbackVersion ?? 0,
        room.createdAtMs,
        room.lastActivityAtMs
      );
      return mapRoom(db.prepare('SELECT * FROM rooms WHERE id = ?').get(room.id));
    },

    async getRoomById(id) {
      return mapRoom(db.prepare('SELECT * FROM rooms WHERE id = ?').get(id));
    },

    async getRoomByInviteToken(inviteToken) {
      return mapRoom(db.prepare('SELECT * FROM rooms WHERE invite_token = ?').get(inviteToken));
    },

    async getRoomByCode(roomCode) {
      return mapRoom(db.prepare('SELECT * FROM rooms WHERE room_code = ?').get(roomCode));
    },

    async updateRoom(roomId, fields) {
      const columnMap = {
        hostParticipantId: 'host_participant_id',
        genre: 'genre',
        sceneVariant: 'scene_variant',
        playbackStatus: 'playback_status',
        currentQueueItemId: 'current_queue_item_id',
        currentVideoId: 'current_video_id',
        currentTitle: 'current_title',
        currentChannel: 'current_channel',
        currentThumbnail: 'current_thumbnail',
        currentDurationSec: 'current_duration_sec',
        currentBpm: 'current_bpm',
        currentBeatOffsetMs: 'current_beat_offset_ms',
        playbackPositionSec: 'playback_position_sec',
        playbackUpdatedAtMs: 'playback_updated_at_ms',
        playbackVersion: 'playback_version',
        lastActivityAtMs: 'last_activity_at_ms'
      };
      const sets = [];
      const values = [];
      for (const [key, value] of Object.entries(fields)) {
        if (columnMap[key]) {
          sets.push(`${columnMap[key]} = ?`);
          values.push(value ?? null);
        }
      }
      if (sets.length === 0) {
        return this.getRoomById(roomId);
      }
      values.push(roomId);
      db.prepare(`UPDATE rooms SET ${sets.join(', ')} WHERE id = ?`).run(...values);
      return this.getRoomById(roomId);
    },

    async deleteStaleRooms(cutoffMs) {
      const result = db
        .prepare(`
          DELETE FROM rooms
          WHERE last_activity_at_ms < ?
            AND NOT EXISTS (
              SELECT 1 FROM participants p
              WHERE p.room_id = rooms.id AND p.connection_state = 'online'
            )
        `)
        .run(cutoffMs);
      return Number(result.changes || 0);
    },

    async createParticipant(participant) {
      db.prepare(`
        INSERT INTO participants (
          id, room_id, client_id, display_name, role, token_hash, avatar_color,
          connection_state, player_state, socket_id, joined_at_ms, last_seen_at_ms, disconnected_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        participant.id,
        participant.roomId,
        participant.clientId ?? null,
        participant.displayName,
        participant.role,
        participant.tokenHash,
        participant.avatarColor,
        participant.connectionState,
        participant.playerState,
        participant.socketId ?? null,
        participant.joinedAtMs,
        participant.lastSeenAtMs,
        participant.disconnectedAtMs ?? null
      );
      return mapParticipant(
        db.prepare('SELECT * FROM participants WHERE id = ?').get(participant.id)
      );
    },

    async getParticipantByTokenHash(tokenHash) {
      return mapParticipant(
        db.prepare('SELECT * FROM participants WHERE token_hash = ?').get(tokenHash)
      );
    },

    async getParticipantByClientId(roomId, clientId) {
      if (!clientId) return null;
      return mapParticipant(
        db
          .prepare(`
            SELECT * FROM participants
            WHERE room_id = ? AND client_id = ? AND connection_state != 'left'
            ORDER BY last_seen_at_ms DESC
            LIMIT 1
          `)
          .get(roomId, clientId)
      );
    },

    async getParticipantById(id) {
      return mapParticipant(
        db.prepare('SELECT * FROM participants WHERE id = ?').get(id)
      );
    },

    async listActiveParticipants(roomId, reconnectGraceMs = 2 * 60 * 1000) {
      const cutoff = Date.now() - reconnectGraceMs;
      const rows = db
        .prepare(`
          SELECT * FROM participants
          WHERE room_id = ?
            AND (
              connection_state = 'online'
              OR (connection_state = 'reconnecting' AND COALESCE(disconnected_at_ms, last_seen_at_ms) >= ?)
            )
          ORDER BY CASE WHEN role = 'host' THEN 0 ELSE 1 END, joined_at_ms ASC
        `)
        .all(roomId, cutoff);
      return rows.map(mapParticipant);
    },

    async listExpiredReconnecting(reconnectGraceMs = 2 * 60 * 1000, nowMs = Date.now(), roomId = null) {
      const cutoff = nowMs - reconnectGraceMs;
      const rows = roomId
        ? db
            .prepare(`
              SELECT * FROM participants
              WHERE room_id = ?
                AND connection_state = 'reconnecting'
                AND COALESCE(disconnected_at_ms, last_seen_at_ms) < ?
            `)
            .all(roomId, cutoff)
        : db
            .prepare(`
              SELECT * FROM participants
              WHERE connection_state = 'reconnecting'
                AND COALESCE(disconnected_at_ms, last_seen_at_ms) < ?
            `)
            .all(cutoff);
      return rows.map(mapParticipant);
    },

    async countOccupiedSeats(roomId, reconnectGraceMs = 2 * 60 * 1000) {
      const cutoff = Date.now() - reconnectGraceMs;
      const row = db
        .prepare(`
          SELECT COUNT(*) AS cnt FROM participants
          WHERE room_id = ?
            AND (
              connection_state = 'online'
              OR (connection_state = 'reconnecting' AND COALESCE(disconnected_at_ms, last_seen_at_ms) >= ?)
            )
        `)
        .get(roomId, cutoff);
      return Number(row?.cnt || 0);
    },

    async updateParticipant(participantId, fields) {
      const columnMap = {
        clientId: 'client_id',
        displayName: 'display_name',
        role: 'role',
        tokenHash: 'token_hash',
        connectionState: 'connection_state',
        isKicked: 'is_kicked',
        permissions: 'permissions_json',
        playerState: 'player_state',
        socketId: 'socket_id',
        lastSeenAtMs: 'last_seen_at_ms',
        disconnectedAtMs: 'disconnected_at_ms'
      };
      const sets = [];
      const values = [];
      for (const [key, value] of Object.entries(fields)) {
        if (columnMap[key] !== undefined && value !== undefined) {
          sets.push(`${columnMap[key]} = ?`);
          if (key === 'permissions') {
            values.push(JSON.stringify(value));
          } else if (key === 'isKicked') {
            values.push(value ? 1 : 0);
          } else {
            values.push(value);
          }
        }
      }
      if (sets.length === 0) return this.getParticipantById(participantId);
      values.push(participantId);
      db.prepare(`UPDATE participants SET ${sets.join(', ')} WHERE id = ?`).run(...values);
      return this.getParticipantById(participantId);
    },

    async markAllParticipantsReconnecting(nowMs) {
      db.prepare(`
        UPDATE participants
        SET connection_state = 'reconnecting', socket_id = NULL, last_seen_at_ms = ?, disconnected_at_ms = COALESCE(disconnected_at_ms, ?)
        WHERE connection_state = 'online'
      `).run(nowMs, nowMs);
    },

    async listQueue(roomId) {
      const rows = db
        .prepare('SELECT * FROM queue_items WHERE room_id = ? ORDER BY position ASC, created_at_ms ASC')
        .all(roomId);
      return rows.map(mapQueueItem);
    },

    async getQueueItem(roomId, queueItemId) {
      return mapQueueItem(
        db
          .prepare('SELECT * FROM queue_items WHERE room_id = ? AND id = ?')
          .get(roomId, queueItemId)
      );
    },

    async addQueueItems(roomId, items) {
      if (!items.length) return this.listQueue(roomId);
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM queue_items WHERE room_id = ?')
        .get(roomId);
      let nextPos = Number(maxRow?.max_pos ?? -1) + 1;

      const stmt = db.prepare(`
        INSERT INTO queue_items (
          id, room_id, video_id, title, channel_title, thumbnail_url,
          duration_sec, position, added_by_name, source, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      db.exec('BEGIN');
      try {
        for (const item of items) {
          stmt.run(
            item.id,
            roomId,
            item.videoId,
            item.title,
            item.channelTitle,
            item.thumbnailUrl,
            item.durationSec,
            nextPos,
            item.addedByName,
            item.source,
            item.createdAtMs
          );
          nextPos += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return this.listQueue(roomId);
    },

    async insertQueueItemAt(roomId, item, position) {
      const current = await this.listQueue(roomId);
      const targetPos = Math.max(0, Math.min(current.length, Math.floor(Number(position || 0))));
      const ids = current.map((q) => q.id);

      db.exec('BEGIN');
      try {
        db.prepare(`
          INSERT INTO queue_items (
            id, room_id, video_id, title, channel_title, thumbnail_url,
            duration_sec, position, added_by_name, source, created_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          item.id,
          roomId,
          item.videoId,
          item.title,
          item.channelTitle,
          item.thumbnailUrl,
          item.durationSec,
          targetPos,
          item.addedByName,
          item.source,
          item.createdAtMs
        );
        ids.splice(targetPos, 0, item.id);
        const updateStmt = db.prepare(
          'UPDATE queue_items SET position = ? WHERE room_id = ? AND id = ?'
        );
        ids.forEach((id, idx) => updateStmt.run(idx, roomId, id));
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return this.listQueue(roomId);
    },

    async removeQueueItem(roomId, queueItemId) {
      db.prepare('DELETE FROM queue_items WHERE room_id = ? AND id = ?').run(roomId, queueItemId);
      const remaining = await this.listQueue(roomId);
      await this.reorderQueue(roomId, remaining.map((item) => item.id));
      return this.listQueue(roomId);
    },

    async reorderQueue(roomId, orderedIds) {
      const updateStmt = db.prepare(
        'UPDATE queue_items SET position = ? WHERE room_id = ? AND id = ?'
      );
      db.exec('BEGIN');
      try {
        orderedIds.forEach((id, idx) => {
          updateStmt.run(idx, roomId, id);
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return this.listQueue(roomId);
    },

    async clearQueue(roomId) {
      db.prepare('DELETE FROM queue_items WHERE room_id = ?').run(roomId);
      return [];
    },

    async addChatMessage(message) {
      db.prepare(`
        INSERT INTO chat_messages (
          id, room_id, participant_id, sender_name, sender_role,
          type, body, genre_at_send, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        message.id,
        message.roomId,
        message.participantId ?? null,
        message.senderName,
        message.senderRole,
        message.type,
        message.body,
        message.genreAtSend,
        message.createdAtMs
      );
      return mapMessage(
        db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(message.id)
      );
    },

    async listChatMessages(roomId, limit = 150) {
      const rows = db
        .prepare(`
          SELECT * FROM (
            SELECT * FROM chat_messages
            WHERE room_id = ?
            ORDER BY created_at_ms DESC
            LIMIT ?
          ) sub
          ORDER BY created_at_ms ASC
        `)
        .all(roomId, limit);
      return rows.map(mapMessage);
    },

    async getCache(key, nowMs = Date.now()) {
      const row = db
        .prepare('SELECT payload_json, expires_at_ms FROM youtube_cache WHERE cache_key = ?')
        .get(key);
      if (!row) return null;
      if (Number(row.expires_at_ms) <= nowMs) {
        db.prepare('DELETE FROM youtube_cache WHERE cache_key = ?').run(key);
        return null;
      }
      try {
        return JSON.parse(row.payload_json);
      } catch {
        return null;
      }
    },

    async setCache(key, payload, expiresAtMs) {
      db.prepare(`
        INSERT INTO youtube_cache (cache_key, payload_json, expires_at_ms)
        VALUES (?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          payload_json = excluded.payload_json,
          expires_at_ms = excluded.expires_at_ms
      `).run(key, JSON.stringify(payload), expiresAtMs);
    },

    async pruneExpiredCache(nowMs = Date.now()) {
      db.prepare('DELETE FROM youtube_cache WHERE expires_at_ms <= ?').run(nowMs);
    },

    async markClientKicked(roomId, clientId, kickedAtMs = Date.now()) {
      if (!clientId) return;
      db.prepare(`
        INSERT INTO kicked_clients (room_id, client_id, kicked_at_ms)
        VALUES (?, ?, ?)
        ON CONFLICT(room_id, client_id) DO UPDATE SET kicked_at_ms = excluded.kicked_at_ms
      `).run(roomId, clientId, kickedAtMs);
    },

    async isClientKicked(roomId, clientId) {
      if (!clientId) return false;
      const row = db
        .prepare('SELECT 1 AS hit FROM kicked_clients WHERE room_id = ? AND client_id = ?')
        .get(roomId, clientId);
      return Boolean(row?.hit);
    },

    async addPlayedHistory(entry) {
      db.prepare(`
        INSERT INTO played_history (
          id, room_id, video_id, title, channel_title, thumbnail_url,
          duration_sec, added_by_name, played_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        entry.id,
        entry.roomId,
        entry.videoId,
        entry.title,
        entry.channelTitle,
        entry.thumbnailUrl,
        entry.durationSec ?? 0,
        entry.addedByName || 'Listener',
        entry.playedAtMs
      );
      // Keep only the 10 most recent entries per room
      db.prepare(`
        DELETE FROM played_history
        WHERE room_id = ? AND id NOT IN (
          SELECT id FROM played_history
          WHERE room_id = ?
          ORDER BY played_at_ms DESC
          LIMIT 10
        )
      `).run(entry.roomId, entry.roomId);
      return this.listPlayedHistory(entry.roomId, 10);
    },

    async listPlayedHistory(roomId, limit = 10) {
      const rows = db
        .prepare(`
          SELECT * FROM played_history
          WHERE room_id = ?
          ORDER BY played_at_ms DESC
          LIMIT ?
        `)
        .all(roomId, limit);
      return rows.map(mapHistoryItem);
    },

    async setSongTempo(roomId, videoId, bpm, beatOffsetMs = 0, updatedAtMs = Date.now()) {
      db.prepare(`
        INSERT INTO song_tempos (room_id, video_id, bpm, beat_offset_ms, updated_at_ms)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(room_id, video_id) DO UPDATE SET
          bpm = excluded.bpm,
          beat_offset_ms = excluded.beat_offset_ms,
          updated_at_ms = excluded.updated_at_ms
      `).run(roomId, videoId, bpm, beatOffsetMs, updatedAtMs);
      return { bpm, beatOffsetMs };
    },

    async getSongTempo(roomId, videoId) {
      if (!videoId) return null;
      const row = db
        .prepare('SELECT bpm, beat_offset_ms FROM song_tempos WHERE room_id = ? AND video_id = ?')
        .get(roomId, videoId);
      if (!row) return null;
      return {
        bpm: Number(row.bpm || 120),
        beatOffsetMs: Number(row.beat_offset_ms || 0)
      };
    }
  };
}
