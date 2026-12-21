import { createSocketRateLimiter } from '../middleware/rateLimit.js';
import { AppError, validateGenreInput } from '../utils/validation.js';

function replyAck(ack, payload) {
  if (typeof ack === 'function') {
    ack(payload);
  }
}

function formatError(err) {
  if (err instanceof AppError) {
    return { ok: false, error: { code: err.code, message: err.message } };
  }
  return {
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: err?.message || 'Unexpected server error.' }
  };
}

export function attachSocketHandlers({ io, roomService, recommendationService }) {
  const checkChatLimit = createSocketRateLimiter({ windowMs: 10 * 1000, max: 12 });
  const checkControlLimit = createSocketRateLimiter({ windowMs: 5 * 1000, max: 25 });

  // Forward server-side auto-advance events to the room
  roomService.setAutoAdvanceHandler((inviteToken, { playback, queue }) => {
    io.to(inviteToken).emit('playback-update', { playback });
    io.to(inviteToken).emit('queue-updated', { queue });
  });

  async function refreshAndEmitRecommendations(room, socket, { forceRefresh = false } = {}) {
    try {
      const excludeVideoIds = await roomService.getExcludedVideoIdsForRecs(room);
      const recs = await recommendationService.getRecommendations(room.genre, {
        excludeVideoIds,
        forceRefresh
      });
      // Recommendations panel is host-only; emit directly to host socket(s) and room channel
      io.to(`${room.inviteToken}:host`).emit('recommendations-updated', {
        ...recs,
        error: null
      });
    } catch (err) {
      const formatted = formatError(err).error;
      io.to(`${room.inviteToken}:host`).emit('recommendations-updated', {
        genre: room.genre,
        items: [],
        error: formatted
      });
      if (socket && err?.code !== 'YOUTUBE_API_NOT_CONFIGURED') {
        socket.emit('room-error', formatted);
      }
    }
  }

  io.on('connection', (socket) => {
    let session = null; // { roomId, inviteToken, participantId, role }

    async function ensureJoined() {
      if (!session) {
        throw new AppError(401, 'NOT_IN_ROOM', 'Join the room first.');
      }
      const room = await roomService.authenticateParticipant(
        session.inviteToken,
        session.participantToken
      );
      return room;
    }

    async function ensureHost() {
      const auth = await ensureJoined();
      roomService.requireHost(auth.participant);
      return auth;
    }

    // Join / reconnect to a room using opaque server-issued participantToken
    socket.on('join-room', async (payload = {}, ack) => {
      try {
        const inviteToken = String(payload.inviteToken || '').trim();
        const participantToken = String(payload.participantToken || '').trim();
        const { room, participant } = await roomService.authenticateParticipant(
          inviteToken,
          participantToken
        );

        const updatedParticipant = await roomService.markParticipantOnline(
          participant.id,
          socket.id
        );

        session = {
          roomId: room.id,
          inviteToken: room.inviteToken,
          participantId: participant.id,
          role: participant.role,
          participantToken
        };

        await socket.join(room.inviteToken);
        if (participant.role === 'host') {
          await socket.join(`${room.inviteToken}:host`);
        }

        const snapshot = await roomService.getRoomSnapshot(room.id, updatedParticipant);
        socket.emit('room-state', snapshot);

        socket.to(room.inviteToken).emit('participant-updated', {
          participant: snapshot.you
        });

        replyAck(ack, { ok: true, snapshot });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // Lightweight clock-sync ping for accurate server-authoritative playback offset
    socket.on('sync-ping', (payload = {}, ack) => {
      replyAck(ack, {
        clientSentAtMs: Number(payload.clientSentAtMs || 0),
        serverNowMs: Date.now()
      });
    });

    // Update participant's local player state (buffering / playing / ready / error)
    socket.on('player-state', async (payload = {}) => {
      if (!session) return;
      try {
        const updated = await roomService.updatePlayerState(
          session.participantId,
          String(payload.state || 'idle')
        );
        io.to(session.inviteToken).emit('participant-updated', { participant: updated });
      } catch {
        // Non-critical telemetry
      }
    });

    // ========== HOST-ONLY PLAYBACK EVENTS ==========
    socket.on('play-song', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const playback = await roomService.playTrackOrResume(room, {
          queueItemId: payload.queueItemId || null,
          startAtSec:
            payload.positionSec !== undefined && payload.positionSec !== null
              ? Number(payload.positionSec)
              : null
        });
        io.to(room.inviteToken).emit('playback-update', { playback });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('pause-song', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const playback = await roomService.pausePlayback(room, {
          positionSec:
            payload.positionSec !== undefined && payload.positionSec !== null
              ? Number(payload.positionSec)
              : null
        });
        io.to(room.inviteToken).emit('playback-update', { playback });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('seek-song', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const playback = await roomService.seekPlayback(room, payload.positionSec);
        io.to(room.inviteToken).emit('playback-update', { playback });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('next-song', async (_payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const result = await roomService.advanceToNextSong(room.id);
        if (result) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
          io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        }
        replyAck(ack, { ok: true, playback: result?.playback || null });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('prev-song', async (_payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const playback = await roomService.playPreviousSong(room);
        io.to(room.inviteToken).emit('playback-update', { playback });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('song-ended', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const expectedVersion =
          payload.version !== undefined ? Number(payload.version) : room.playbackVersion;
        if (payload.videoId && room.currentVideoId && payload.videoId !== room.currentVideoId) {
          replyAck(ack, { ok: true, ignored: true });
          return;
        }
        const result = await roomService.advanceToNextSong(room.id, { expectedVersion });
        if (result) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
          io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        }
        replyAck(ack, { ok: true, playback: result?.playback || null });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== HOST-ONLY QUEUE EVENTS ==========
    socket.on('queue-add', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const result = await roomService.addTracksToQueue(
          room,
          participant.displayName,
          payload.track,
          { playNow: Boolean(payload.playNow) }
        );
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-add-batch', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const result = await roomService.addTracksToQueue(
          room,
          participant.displayName,
          payload.tracks,
          { playNow: Boolean(payload.playNow) }
        );
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-remove', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const result = await roomService.removeTrackFromQueue(room, payload.queueItemId);
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-reorder', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const queue = await roomService.reorderQueue(room, payload.orderedIds);
        io.to(room.inviteToken).emit('queue-updated', { queue });
        replyAck(ack, { ok: true, queue });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-clear', async (_payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const result = await roomService.clearQueue(room);
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== HOST-ONLY GENRE & THEME CHANGE ==========
    socket.on('genre-changed', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const nextGenre = validateGenreInput(payload.genre);
        const result = await roomService.changeGenre(room, participant, nextGenre);

        // Immediately broadcast the new theme to ALL participants
        io.to(room.inviteToken).emit('genre-changed', {
          genre: result.genre,
          genreLabel: result.genreLabel,
          changedBy: result.changedBy,
          changedAtMs: result.changedAtMs
        });
        io.to(room.inviteToken).emit('chat-message', { message: result.systemMessage });

        replyAck(ack, { ok: true, genre: result.genre });

        // Fetch fresh recommendations asynchronously for the host
        const updatedRoom = { ...room, genre: result.genre };
        refreshAndEmitRecommendations(updatedRoom, socket, {
          forceRefresh: Boolean(payload.refresh)
        });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== LIVE CHAT (ALL PARTICIPANTS) ==========
    socket.on('chat-message', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureJoined();
        if (!checkChatLimit(session.participantId)) {
          throw new AppError(429, 'CHAT_RATE_LIMITED', 'Sending messages too fast. Pause a moment.');
        }
        const message = await roomService.addUserChatMessage(room, participant, payload.body);
        io.to(room.inviteToken).emit('chat-message', { message });
        replyAck(ack, { ok: true, message });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // Explicit leave
    socket.on('leave-room', async (_payload = {}, ack) => {
      if (!session) {
        replyAck(ack, { ok: true });
        return;
      }
      try {
        const { room, participant } = await ensureJoined();
        const result = await roomService.leaveRoom(room, participant);
        socket.leave(room.inviteToken);
        socket.leave(`${room.inviteToken}:host`);
        io.to(room.inviteToken).emit('user-left', {
          participant: result.participant,
          explicit: true
        });
        io.to(room.inviteToken).emit('chat-message', { message: result.systemMessage });
        session = null;
        replyAck(ack, { ok: true });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('disconnect', async () => {
      if (!session) return;
      const { participantId, inviteToken } = session;
      session = null;
      try {
        const updated = await roomService.markParticipantDisconnected(participantId, socket.id);
        if (updated) {
          io.to(inviteToken).emit('participant-updated', {
            participant: {
              id: updated.id,
              displayName: updated.displayName,
              role: updated.role,
              avatarColor: updated.avatarColor,
              connectionState: updated.connectionState,
              playerState: updated.playerState,
              joinedAtMs: updated.joinedAtMs
            }
          });
        }
      } catch {
        // Ignore disconnect cleanup errors
      }
    });
  });
}
