import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

export async function createPostgresDb(connectionString) {
  const pool = new Pool({
    connectionString,
    max: Math.max(2, Number(process.env.PG_POOL_MAX || (process.env.VERCEL ? 5 : 10))),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: Boolean(process.env.VERCEL),
    ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false }
  });

  // Prevent unhandled error crashes when Neon closes idle serverless connections
  pool.on('error', (err) => {
    console.error('[SyncSound Postgres Pool Error]', err?.message || err);
  });

  // Fast schema check: skip DDL round-trips on cold starts when schema is already up to date
  let schemaReady = false;
  try {
    const check = await pool.query(`
      SELECT
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'rooms' AND column_name = 'current_beat_offset_ms') AS has_rooms_cols,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'participants' AND column_name = 'permissions_json') AS has_part_cols,
        EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'song_tempos') AS has_tempo_tbl,
        EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'kicked_clients') AS has_kicked_tbl,
        EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'played_history') AS has_history_tbl
    `);
    const row = check.rows[0] || {};
    schemaReady = Boolean(
      row.has_rooms_cols &&
        row.has_part_cols &&
        row.has_tempo_tbl &&
        row.has_kicked_tbl &&
        row.has_history_tbl
    );
  } catch {
    schemaReady = false;
  }

  if (!schemaReady) {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.postgres.sql'), 'utf8');
    await pool.query(schemaSql);
    // Safe idempotent migrations for existing PostgreSQL / Supabase / Neon databases
    await pool.query(
      "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS scene_variant TEXT NOT NULL DEFAULT 'rose-moon'; " +
        'ALTER TABLE rooms ADD COLUMN IF NOT EXISTS current_bpm DOUBLE PRECISION NOT NULL DEFAULT 120; ' +
        'ALTER TABLE rooms ADD COLUMN IF NOT EXISTS current_beat_offset_ms INTEGER NOT NULL DEFAULT 0; ' +
        'ALTER TABLE participants ADD COLUMN IF NOT EXISTS client_id TEXT; ' +
        'ALTER TABLE participants ADD COLUMN IF NOT EXISTS disconnected_at_ms BIGINT; ' +
        'ALTER TABLE participants ADD COLUMN IF NOT EXISTS is_kicked INTEGER NOT NULL DEFAULT 0; ' +
        `ALTER TABLE participants ADD COLUMN IF NOT EXISTS permissions_json TEXT NOT NULL DEFAULT '{"playback":false,"skip":false,"add":false,"manageQueue":false}'; ` +
        'CREATE INDEX IF NOT EXISTS idx_participants_room_client ON participants(room_id, client_id); ' +
        "UPDATE rooms SET genre = 'phonk' WHERE genre = 'edm'; " +
        "UPDATE chat_messages SET genre_at_send = 'phonk' WHERE genre_at_send = 'edm';"
    );
  }

  return {
    dialect: 'postgres',

    async close() {
      await pool.end();
    },

    async createRoom(room) {
      const { rows } = await pool.query(
        `
        INSERT INTO rooms (
          id, room_code, invite_token, name, host_participant_id, genre,
          playback_status, current_queue_item_id, current_video_id, current_title,
          current_channel, current_thumbnail, current_duration_sec,
          playback_position_sec, playback_updated_at_ms, playback_version,
          created_at_ms, last_activity_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING *
        `,
        [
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
        ]
      );
      return mapRoom(rows[0]);
    },

    async getRoomById(id) {
      const { rows } = await pool.query('SELECT * FROM rooms WHERE id = $1', [id]);
      return mapRoom(rows[0]);
    },

    async getRoomByInviteToken(inviteToken) {
      const { rows } = await pool.query('SELECT * FROM rooms WHERE invite_token = $1', [
        inviteToken
      ]);
      return mapRoom(rows[0]);
    },

    async getRoomByCode(roomCode) {
      const { rows } = await pool.query('SELECT * FROM rooms WHERE room_code = $1', [roomCode]);
      return mapRoom(rows[0]);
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
      let idx = 1;
      for (const [key, value] of Object.entries(fields)) {
        if (columnMap[key]) {
          sets.push(`${columnMap[key]} = $${idx}`);
          values.push(value ?? null);
          idx += 1;
        }
      }
      if (!sets.length) return this.getRoomById(roomId);
      values.push(roomId);
      const { rows } = await pool.query(
        `UPDATE rooms SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      return mapRoom(rows[0]);
    },

    async deleteStaleRooms(cutoffMs) {
      const result = await pool.query(
        `
        DELETE FROM rooms
        WHERE last_activity_at_ms < $1
          AND NOT EXISTS (
            SELECT 1 FROM participants p
            WHERE p.room_id = rooms.id AND p.connection_state = 'online'
          )
        `,
        [cutoffMs]
      );
      return Number(result.rowCount || 0);
    },

    async createParticipant(participant) {
      const { rows } = await pool.query(
        `
        INSERT INTO participants (
          id, room_id, client_id, display_name, role, token_hash, avatar_color,
          connection_state, player_state, socket_id, joined_at_ms, last_seen_at_ms, disconnected_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING *
        `,
        [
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
        ]
      );
      return mapParticipant(rows[0]);
    },

    async getParticipantByTokenHash(tokenHash) {
      const { rows } = await pool.query('SELECT * FROM participants WHERE token_hash = $1', [
        tokenHash
      ]);
      return mapParticipant(rows[0]);
    },

    async getParticipantByClientId(roomId, clientId) {
      if (!clientId) return null;
      const { rows } = await pool.query(
        `
        SELECT * FROM participants
        WHERE room_id = $1 AND client_id = $2 AND connection_state != 'left'
        ORDER BY last_seen_at_ms DESC
        LIMIT 1
        `,
        [roomId, clientId]
      );
      return mapParticipant(rows[0]);
    },

    async getParticipantById(id) {
      const { rows } = await pool.query('SELECT * FROM participants WHERE id = $1', [id]);
      return mapParticipant(rows[0]);
    },

    async listActiveParticipants(roomId, reconnectGraceMs = 2 * 60 * 1000) {
      const cutoff = Date.now() - reconnectGraceMs;
      const { rows } = await pool.query(
        `
        SELECT * FROM participants
        WHERE room_id = $1
          AND (
            connection_state = 'online'
            OR (connection_state = 'reconnecting' AND COALESCE(disconnected_at_ms, last_seen_at_ms) >= $2)
          )
        ORDER BY CASE WHEN role = 'host' THEN 0 ELSE 1 END, joined_at_ms ASC
        `,
        [roomId, cutoff]
      );
      return rows.map(mapParticipant);
    },

    async listExpiredReconnecting(reconnectGraceMs = 2 * 60 * 1000, nowMs = Date.now(), roomId = null) {
      const cutoff = nowMs - reconnectGraceMs;
      const { rows } = roomId
        ? await pool.query(
            `
            SELECT * FROM participants
            WHERE room_id = $1
              AND connection_state = 'reconnecting'
              AND COALESCE(disconnected_at_ms, last_seen_at_ms) < $2
            `,
            [roomId, cutoff]
          )
        : await pool.query(
            `
            SELECT * FROM participants
            WHERE connection_state = 'reconnecting'
              AND COALESCE(disconnected_at_ms, last_seen_at_ms) < $1
            `,
            [cutoff]
          );
      return rows.map(mapParticipant);
    },

    async countOccupiedSeats(roomId, reconnectGraceMs = 2 * 60 * 1000) {
      const cutoff = Date.now() - reconnectGraceMs;
      const { rows } = await pool.query(
        `
        SELECT COUNT(*)::int AS cnt FROM participants
        WHERE room_id = $1
          AND (
            connection_state = 'online'
            OR (connection_state = 'reconnecting' AND COALESCE(disconnected_at_ms, last_seen_at_ms) >= $2)
          )
        `,
        [roomId, cutoff]
      );
      return Number(rows[0]?.cnt || 0);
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
      let idx = 1;
      for (const [key, value] of Object.entries(fields)) {
        if (columnMap[key] !== undefined && value !== undefined) {
          sets.push(`${columnMap[key]} = $${idx}`);
          if (key === 'permissions') {
            values.push(JSON.stringify(value));
          } else if (key === 'isKicked') {
            values.push(value ? 1 : 0);
          } else {
            values.push(value);
          }
          idx += 1;
        }
      }
      if (!sets.length) return this.getParticipantById(participantId);
      values.push(participantId);
      const { rows } = await pool.query(
        `UPDATE participants SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );
      return mapParticipant(rows[0]);
    },

    async markAllParticipantsReconnecting(nowMs) {
      await pool.query(
        `
        UPDATE participants
        SET connection_state = 'reconnecting', socket_id = NULL, last_seen_at_ms = $1, disconnected_at_ms = COALESCE(disconnected_at_ms, $1)
        WHERE connection_state = 'online'
        `,
        [nowMs]
      );
    },

    async listQueue(roomId) {
      const { rows } = await pool.query(
        'SELECT * FROM queue_items WHERE room_id = $1 ORDER BY position ASC, created_at_ms ASC',
        [roomId]
      );
      return rows.map(mapQueueItem);
    },

    async getQueueItem(roomId, queueItemId) {
      const { rows } = await pool.query(
        'SELECT * FROM queue_items WHERE room_id = $1 AND id = $2',
        [roomId, queueItemId]
      );
      return mapQueueItem(rows[0]);
    },

    async addQueueItems(roomId, items) {
      if (!items.length) return this.listQueue(roomId);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          'SELECT COALESCE(MAX(position), -1)::int AS max_pos FROM queue_items WHERE room_id = $1',
          [roomId]
        );
        const startPos = Number(rows[0]?.max_pos ?? -1) + 1;
        const values = [];
        const placeholders = items.map((item, idx) => {
          const base = idx * 11;
          values.push(
            item.id,
            roomId,
            item.videoId,
            item.title,
            item.channelTitle,
            item.thumbnailUrl,
            item.durationSec,
            startPos + idx,
            item.addedByName,
            item.source,
            item.createdAtMs
          );
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11})`;
        });
        await client.query(
          `
          INSERT INTO queue_items (
            id, room_id, video_id, title, channel_title, thumbnail_url,
            duration_sec, position, added_by_name, source, created_at_ms
          ) VALUES ${placeholders.join(',')}
          `,
          values
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return this.listQueue(roomId);
    },

    async insertQueueItemAt(roomId, item, position) {
      const current = await this.listQueue(roomId);
      const targetPos = Math.max(0, Math.min(current.length, Math.floor(Number(position || 0))));
      const ids = current.map((q) => q.id);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `
          INSERT INTO queue_items (
            id, room_id, video_id, title, channel_title, thumbnail_url,
            duration_sec, position, added_by_name, source, created_at_ms
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          `,
          [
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
          ]
        );
        ids.splice(targetPos, 0, item.id);
        if (ids.length > 0) {
          const vals = [roomId];
          const rowsSql = ids.map((id, idx) => {
            const base = idx * 2 + 2;
            vals.push(id, idx);
            return `($${base}::text, $${base + 1}::int)`;
          });
          await client.query(
            `
            UPDATE queue_items AS q
            SET position = v.pos
            FROM (VALUES ${rowsSql.join(',')}) AS v(id, pos)
            WHERE q.room_id = $1 AND q.id = v.id
            `,
            vals
          );
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return this.listQueue(roomId);
    },

    async removeQueueItem(roomId, queueItemId) {
      await pool.query('DELETE FROM queue_items WHERE room_id = $1 AND id = $2', [
        roomId,
        queueItemId
      ]);
      const remaining = await this.listQueue(roomId);
      if (!remaining.length) return [];
      return this.reorderQueue(roomId, remaining.map((item) => item.id));
    },

    async reorderQueue(roomId, orderedIds) {
      if (!orderedIds.length) return this.listQueue(roomId);
      const vals = [roomId];
      const rowsSql = orderedIds.map((id, idx) => {
        const base = idx * 2 + 2;
        vals.push(id, idx);
        return `($${base}::text, $${base + 1}::int)`;
      });
      await pool.query(
        `
        UPDATE queue_items AS q
        SET position = v.pos
        FROM (VALUES ${rowsSql.join(',')}) AS v(id, pos)
        WHERE q.room_id = $1 AND q.id = v.id
        `,
        vals
      );
      return this.listQueue(roomId);
    },

    async clearQueue(roomId) {
      await pool.query('DELETE FROM queue_items WHERE room_id = $1', [roomId]);
      return [];
    },

    async addChatMessage(message) {
      const { rows } = await pool.query(
        `
        INSERT INTO chat_messages (
          id, room_id, participant_id, sender_name, sender_role,
          type, body, genre_at_send, created_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        RETURNING *
        `,
        [
          message.id,
          message.roomId,
          message.participantId ?? null,
          message.senderName,
          message.senderRole,
          message.type,
          message.body,
          message.genreAtSend,
          message.createdAtMs
        ]
      );
      return mapMessage(rows[0]);
    },

    async listChatMessages(roomId, limit = 150) {
      const { rows } = await pool.query(
        `
        SELECT * FROM (
          SELECT * FROM chat_messages
          WHERE room_id = $1
          ORDER BY created_at_ms DESC
          LIMIT $2
        ) sub
        ORDER BY created_at_ms ASC
        `,
        [roomId, limit]
      );
      return rows.map(mapMessage);
    },

    async getCache(key, nowMs = Date.now()) {
      const { rows } = await pool.query(
        'SELECT payload_json, expires_at_ms FROM youtube_cache WHERE cache_key = $1',
        [key]
      );
      if (!rows.length) return null;
      if (Number(rows[0].expires_at_ms) <= nowMs) {
        await pool.query('DELETE FROM youtube_cache WHERE cache_key = $1', [key]);
        return null;
      }
      try {
        return JSON.parse(rows[0].payload_json);
      } catch {
        return null;
      }
    },

    async setCache(key, payload, expiresAtMs) {
      await pool.query(
        `
        INSERT INTO youtube_cache (cache_key, payload_json, expires_at_ms)
        VALUES ($1, $2, $3)
        ON CONFLICT (cache_key) DO UPDATE SET
          payload_json = EXCLUDED.payload_json,
          expires_at_ms = EXCLUDED.expires_at_ms
        `,
        [key, JSON.stringify(payload), expiresAtMs]
      );
    },

    async pruneExpiredCache(nowMs = Date.now()) {
      await pool.query('DELETE FROM youtube_cache WHERE expires_at_ms <= $1', [nowMs]);
    },

    async markClientKicked(roomId, clientId, kickedAtMs = Date.now()) {
      if (!clientId) return;
      await pool.query(
        `
        INSERT INTO kicked_clients (room_id, client_id, kicked_at_ms)
        VALUES ($1, $2, $3)
        ON CONFLICT(room_id, client_id) DO UPDATE SET kicked_at_ms = EXCLUDED.kicked_at_ms
        `,
        [roomId, clientId, kickedAtMs]
      );
    },

    async isClientKicked(roomId, clientId) {
      if (!clientId) return false;
      const { rows } = await pool.query(
        'SELECT 1 AS hit FROM kicked_clients WHERE room_id = $1 AND client_id = $2',
        [roomId, clientId]
      );
      return rows.length > 0;
    },

    async addPlayedHistory(entry) {
      await pool.query(
        `
        INSERT INTO played_history (
          id, room_id, video_id, title, channel_title, thumbnail_url,
          duration_sec, added_by_name, played_at_ms
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        `,
        [
          entry.id,
          entry.roomId,
          entry.videoId,
          entry.title,
          entry.channelTitle,
          entry.thumbnailUrl,
          entry.durationSec ?? 0,
          entry.addedByName || 'Listener',
          entry.playedAtMs
        ]
      );
      await pool.query(
        `
        DELETE FROM played_history
        WHERE room_id = $1 AND id NOT IN (
          SELECT id FROM played_history
          WHERE room_id = $1
          ORDER BY played_at_ms DESC
          LIMIT 10
        )
        `,
        [entry.roomId]
      );
      return this.listPlayedHistory(entry.roomId, 10);
    },

    async listPlayedHistory(roomId, limit = 10) {
      const { rows } = await pool.query(
        'SELECT * FROM played_history WHERE room_id = $1 ORDER BY played_at_ms DESC LIMIT $2',
        [roomId, limit]
      );
      return rows.map(mapHistoryItem);
    },

    async setSongTempo(roomId, videoId, bpm, beatOffsetMs = 0, updatedAtMs = Date.now()) {
      await pool.query(
        `
        INSERT INTO song_tempos (room_id, video_id, bpm, beat_offset_ms, updated_at_ms)
        VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT(room_id, video_id) DO UPDATE SET
          bpm = EXCLUDED.bpm,
          beat_offset_ms = EXCLUDED.beat_offset_ms,
          updated_at_ms = EXCLUDED.updated_at_ms
        `,
        [roomId, videoId, bpm, beatOffsetMs, updatedAtMs]
      );
      return { bpm, beatOffsetMs };
    },

    async getSongTempo(roomId, videoId) {
      if (!videoId) return null;
      const { rows } = await pool.query(
        'SELECT bpm, beat_offset_ms FROM song_tempos WHERE room_id = $1 AND video_id = $2',
        [roomId, videoId]
      );
      if (!rows.length) return null;
      return {
        bpm: Number(rows[0].bpm || 120),
        beatOffsetMs: Number(rows[0].beat_offset_ms || 0)
      };
    }
  };
}
