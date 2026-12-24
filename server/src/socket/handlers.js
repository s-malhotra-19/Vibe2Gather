import { createSocketRateLimiter } from '../middleware/rateLimit.js';
import { serializeParticipant } from '../services/roomService.js';
import { AppError, validateGenreInput } from '../utils/validation.js';

const ALLOWED_REACTIONS = new Set([
  '❤️', '✨', '🥰', '🎶',
  '🌊', '🌙', '😌', '🎧',
  '🔥', '💯', '🎤', '👑',
  '💖', '⭐', '🎉', '👏',
  '🤘', '🎸', '⚡',
  '🚀', '🔊', '💥',
  '🎻', '🕯️',
  '🌧️', '💙', '🫂',
  '☕', '🌿', '📼',
  '🕺', '🍾'
]);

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

function emitNotice(io, inviteToken, notice) {
  io.to(inviteToken).emit('room-notice', {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAtMs: Date.now(),
    ...notice
  });
}

export function attachSocketHandlers({ io, roomService, recommendationService }) {
  const checkChatLimit = createSocketRateLimiter({ windowMs: 10 * 1000, max: 12 });
  const checkControlLimit = createSocketRateLimiter({ windowMs: 5 * 1000, max: 25 });
  const checkReactionLimit = createSocketRateLimiter({ windowMs: 4 * 1000, max: 8 });

  // Forward server-side auto-advance events to the room
  roomService.setAutoAdvanceHandler((inviteToken, { playback, queue, history }) => {
    io.to(inviteToken).emit('playback-update', { playback });
    io.to(inviteToken).emit('queue-updated', { queue });
    if (history) {
      io.to(inviteToken).emit('history-updated', { history });
    }
  });

  // Forward 2-minute disconnect expiry events so everyone's member list updates live
  roomService.setParticipantExpiredHandler(
    (inviteToken, { participant, participants, systemMessage }) => {
      io.to(inviteToken).emit('user-left', {
        participant,
        participants,
        explicit: false,
        expired: true
      });
      if (systemMessage) {
        io.to(inviteToken).emit('chat-message', { message: systemMessage });
      }
    }
  );

  async function refreshAndEmitRecommendations(room, socket, { forceRefresh = false } = {}) {
    try {
      const excludeVideoIds = await roomService.getExcludedVideoIdsForRecs(room);
      const recs = await recommendationService.getRecommendations(room.genre, {
        excludeVideoIds,
        forceRefresh
      });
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
    let session = null; // { roomId, inviteToken, participantId, role, participantToken }

    async function ensureJoined() {
      if (!session) {
        throw new AppError(401, 'NOT_IN_ROOM', 'Join the room first.');
      }
      return roomService.authenticateParticipant(session.inviteToken, session.participantToken);
    }

    async function ensureHost() {
      const auth = await ensureJoined();
      roomService.requireHost(auth.participant);
      return auth;
    }

    async function ensurePerm(permissionKey) {
      const auth = await ensureJoined();
      roomService.requirePermission(auth.participant, permissionKey);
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

        const { participant: updatedParticipant, cameBackOnline } =
          await roomService.markParticipantOnline(participant.id, socket.id, participant);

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

        const origin = (() => {
          const raw = socket.handshake?.headers?.origin || '';
          return /^https?:\/\//i.test(raw) ? raw.replace(/\/$/, '') : '';
        })();
        const snapshot = await roomService.getRoomSnapshot(room.id, updatedParticipant, {
          origin,
          preloadedRoom: room
        });

        if (cameBackOnline) {
          socket.to(room.inviteToken).emit('participant-updated', {
            participant: snapshot.you
          });
        }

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

    // ========== PERMISSION-ENFORCED PLAYBACK EVENTS ==========
    socket.on('play-song', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('playback');
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const prevVersion = room.playbackVersion;
        const playback = await roomService.playTrackOrResume(room, {
          queueItemId: payload.queueItemId || null,
          startAtSec:
            payload.positionSec !== undefined && payload.positionSec !== null
              ? Number(payload.positionSec)
              : null,
          clientActionId: payload.clientActionId || null
        });
        io.to(room.inviteToken).emit('playback-update', { playback });
        if (playback.version !== prevVersion) {
          emitNotice(io, room.inviteToken, {
            kind: 'play',
            actorName: participant.displayName,
            text: payload.queueItemId
              ? `${participant.displayName} played "${playback.title}"`
              : `${participant.displayName} pressed play`
          });
        }
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('pause-song', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('playback');
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const prevVersion = room.playbackVersion;
        const playback = await roomService.pausePlayback(room, {
          positionSec:
            payload.positionSec !== undefined && payload.positionSec !== null
              ? Number(payload.positionSec)
              : null,
          clientActionId: payload.clientActionId || null
        });
        io.to(room.inviteToken).emit('playback-update', { playback });
        if (playback.version !== prevVersion) {
          emitNotice(io, room.inviteToken, {
            kind: 'pause',
            actorName: participant.displayName,
            text: `${participant.displayName} paused`
          });
        }
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('seek-song', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('playback');
        if (!checkControlLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Too many playback commands.');
        }
        const playback = await roomService.seekPlayback(room, payload.positionSec);
        io.to(room.inviteToken).emit('playback-update', { playback });
        emitNotice(io, room.inviteToken, {
          kind: 'seek',
          actorName: participant.displayName,
          text: `${participant.displayName} jumped the track`
        });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('next-song', async (_payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('skip');
        const result = await roomService.advanceToNextSong(room.id);
        if (result) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
          io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
          if (result.history) {
            io.to(room.inviteToken).emit('history-updated', { history: result.history });
          }
          emitNotice(io, room.inviteToken, {
            kind: 'skip',
            actorName: participant.displayName,
            text: `${participant.displayName} skipped to next`
          });
        }
        replyAck(ack, { ok: true, playback: result?.playback || null });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('prev-song', async (_payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('skip');
        const prevItemId = room.currentQueueItemId;
        const playback = await roomService.playPreviousSong(room);
        io.to(room.inviteToken).emit('playback-update', { playback });
        const changedTrack = playback.currentQueueItemId !== prevItemId;
        emitNotice(io, room.inviteToken, {
          kind: 'skip',
          actorName: participant.displayName,
          text: changedTrack
            ? `${participant.displayName} went to previous track`
            : `${participant.displayName} restarted track`
        });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('song-ended', async (payload = {}, ack) => {
      try {
        const { room } = await ensureJoined();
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
          if (result.history) {
            io.to(room.inviteToken).emit('history-updated', { history: result.history });
          }
        }
        replyAck(ack, { ok: true, playback: result?.playback || null });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== PERMISSION-ENFORCED QUEUE EVENTS ==========
    socket.on('queue-add', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('add');
        const result = await roomService.addTracksToQueue(
          room,
          participant.displayName,
          payload.track,
          { playNow: Boolean(payload.playNow), clientActionId: payload.clientActionId || null }
        );
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        if (result.addedCount > 0 && !result.deduplicated) {
          emitNotice(io, room.inviteToken, {
            kind: 'add',
            actorName: participant.displayName,
            text: payload.playNow
              ? `${participant.displayName} played "${result.firstTitle}"`
              : `${participant.displayName} added "${result.firstTitle}"`
          });
        }
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-add-batch', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('add');
        const result = await roomService.addTracksToQueue(
          room,
          participant.displayName,
          payload.tracks,
          { playNow: Boolean(payload.playNow), clientActionId: payload.clientActionId || null }
        );
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        if (result.addedCount > 0 && !result.deduplicated) {
          emitNotice(io, room.inviteToken, {
            kind: 'add',
            actorName: participant.displayName,
            text: `${participant.displayName} added ${result.addedCount} ${
              result.addedCount === 1 ? 'song' : 'songs'
            }`
          });
        }
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-remove', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('manageQueue');
        const result = await roomService.removeTrackFromQueue(
          room,
          payload.queueItemId,
          participant.displayName
        );
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        emitNotice(io, room.inviteToken, {
          kind: 'remove',
          actorName: participant.displayName,
          text: `${participant.displayName} removed a song`,
          undoToken: result.undoToken,
          undoExpiresAtMs: result.undoExpiresAtMs,
          removedTitle: result.removedItem?.title || ''
        });
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-undo-remove', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensurePerm('manageQueue');
        const result = await roomService.undoRemoveTrack(room, String(payload.undoToken || ''));
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        if (result.playback) {
          io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        }
        emitNotice(io, room.inviteToken, {
          kind: 'undo',
          actorName: participant.displayName,
          text: `${participant.displayName} restored "${result.restoredItem.title}"`
        });
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('queue-reorder', async (payload = {}, ack) => {
      try {
        const { room } = await ensurePerm('manageQueue');
        const queue = await roomService.reorderQueue(room, payload.orderedIds);
        io.to(room.inviteToken).emit('queue-updated', { queue });
        replyAck(ack, { ok: true, queue });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== HOST-ONLY MODERATION, PERMISSIONS, SCENE & TEMPO ==========
    socket.on('kick-participant', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const result = await roomService.kickParticipant(
          room,
          participant,
          String(payload.participantId || '')
        );
        // Disconnect all open tabs for the kicked member immediately
        for (const sid of result.kickedSocketIds) {
          const targetSock = io.sockets.sockets.get(sid);
          if (targetSock) {
            targetSock.emit('kicked', {
              message: 'You were removed from this room by the host and cannot rejoin.'
            });
            targetSock.leave(room.inviteToken);
            targetSock.disconnect(true);
          }
        }
        io.to(room.inviteToken).emit('user-left', {
          participant: result.kicked,
          participants: result.participants,
          kicked: true
        });
        io.to(room.inviteToken).emit('chat-message', { message: result.systemMessage });
        emitNotice(io, room.inviteToken, {
          kind: 'kick',
          actorName: participant.displayName,
          text: `${result.kicked.displayName} was removed from the room`
        });
        replyAck(ack, { ok: true, participants: result.participants });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('update-permissions', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const updated = await roomService.updateParticipantPermissions(
          room,
          participant,
          String(payload.participantId || ''),
          payload.permissions || {}
        );
        io.to(room.inviteToken).emit('participant-updated', { participant: updated });
        replyAck(ack, { ok: true, participant: updated });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('scene-changed', async (payload = {}, ack) => {
      try {
        const { room } = await ensureHost();
        const result = await roomService.changeSceneVariant(room, payload.sceneVariant);
        io.to(room.inviteToken).emit('scene-changed', result);
        replyAck(ack, { ok: true, ...result });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    socket.on('set-tempo', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const playback = await roomService.setSongTempo(
          room,
          payload.bpm,
          payload.beatOffsetMs || 0
        );
        io.to(room.inviteToken).emit('playback-update', { playback });
        emitNotice(io, room.inviteToken, {
          kind: 'tempo',
          actorName: participant.displayName,
          text: `${participant.displayName} set beat tempo to ${Math.round(playback.bpm)} BPM`
        });
        replyAck(ack, { ok: true, playback });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // Clear entire queue remains host-only for safety
    socket.on('queue-clear', async (_payload = {}, ack) => {
      try {
        const { room, participant } = await ensureHost();
        const result = await roomService.clearQueue(room);
        io.to(room.inviteToken).emit('queue-updated', { queue: result.queue });
        io.to(room.inviteToken).emit('playback-update', { playback: result.playback });
        emitNotice(io, room.inviteToken, {
          kind: 'remove',
          actorName: participant.displayName,
          text: `${participant.displayName} cleared the queue`
        });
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

        io.to(room.inviteToken).emit('genre-changed', {
          genre: result.genre,
          genreLabel: result.genreLabel,
          changedBy: result.changedBy,
          changedAtMs: result.changedAtMs
        });
        io.to(room.inviteToken).emit('chat-message', { message: result.systemMessage });

        replyAck(ack, { ok: true, genre: result.genre });

        const updatedRoom = { ...room, genre: result.genre };
        refreshAndEmitRecommendations(updatedRoom, socket, {
          forceRefresh: Boolean(payload.refresh)
        });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // ========== QUICK REACTIONS (ALL PARTICIPANTS) ==========
    socket.on('reaction', async (payload = {}, ack) => {
      try {
        const { room, participant } = await ensureJoined();
        if (!checkReactionLimit(session.participantId)) {
          throw new AppError(429, 'RATE_LIMITED', 'Slow down on reactions.');
        }
        const emoji = String(payload.emoji || '').trim();
        if (!ALLOWED_REACTIONS.has(emoji)) {
          throw new AppError(400, 'INVALID_REACTION', 'Unsupported reaction.');
        }
        const reaction = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          emoji,
          senderName: participant.displayName,
          createdAtMs: Date.now()
        };
        io.to(room.inviteToken).emit('reaction', reaction);
        replyAck(ack, { ok: true, reaction });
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
        const { message, deduplicated } = await roomService.addUserChatMessage(
          room,
          participant,
          payload.body,
          payload.clientMessageId || null
        );
        if (!deduplicated) {
          io.to(room.inviteToken).emit('chat-message', { message });
        }
        replyAck(ack, { ok: true, message, deduplicated });
      } catch (err) {
        replyAck(ack, formatError(err));
      }
    });

    // Explicit leave removes member immediately for everyone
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
          participants: result.participants,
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
            participant: serializeParticipant(updated)
          });
        }
      } catch {
        // Ignore disconnect cleanup errors
      }
    });
  });
}
