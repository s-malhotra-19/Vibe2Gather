import { getGenre } from '../constants/genres.js';
import {
  generateId,
  generateInviteToken,
  generateParticipantToken,
  generateRoomCode,
  hashToken,
  normalizeRoomCode,
  pickAvatarColor
} from '../utils/security.js';
import {
  AppError,
  sanitizeChatMessage,
  sanitizeDisplayName,
  sanitizeRoomName,
  validateGenreInput,
  validateVideoTrack
} from '../utils/validation.js';

export function serializeParticipant(participant) {
  return {
    id: participant.id,
    displayName: participant.displayName,
    role: participant.role,
    avatarColor: participant.avatarColor,
    connectionState: participant.connectionState,
    playerState: participant.playerState,
    joinedAtMs: participant.joinedAtMs
  };
}

export function serializeQueueItem(item) {
  return {
    id: item.id,
    videoId: item.videoId,
    title: item.title,
    channelTitle: item.channelTitle,
    thumbnailUrl: item.thumbnailUrl,
    durationSec: item.durationSec,
    position: item.position,
    addedByName: item.addedByName,
    source: item.source
  };
}

export function serializeMessage(msg) {
  return {
    id: msg.id,
    participantId: msg.participantId,
    senderName: msg.senderName,
    senderRole: msg.senderRole,
    type: msg.type,
    body: msg.body,
    genreAtSend: msg.genreAtSend,
    createdAtMs: msg.createdAtMs
  };
}

export function serializePlayback(room, serverNowMs = Date.now()) {
  let effectivePositionSec = Number(room.playbackPositionSec || 0);
  if (room.playbackStatus === 'playing' && room.playbackUpdatedAtMs > 0) {
    effectivePositionSec += Math.max(0, (serverNowMs - room.playbackUpdatedAtMs) / 1000);
    if (room.currentDurationSec > 0) {
      effectivePositionSec = Math.min(room.currentDurationSec, effectivePositionSec);
    }
  }

  return {
    status: room.playbackStatus,
    currentQueueItemId: room.currentQueueItemId,
    videoId: room.currentVideoId,
    title: room.currentTitle,
    channelTitle: room.currentChannel,
    thumbnailUrl: room.currentThumbnail,
    durationSec: room.currentDurationSec,
    positionSec: Number(room.playbackPositionSec || 0),
    effectivePositionSec,
    updatedAtMs: room.playbackUpdatedAtMs,
    version: room.playbackVersion,
    serverNowMs
  };
}

export function createRoomService({ db, config }) {
  // Server-side auto-advance timers keyed by roomId so rooms don't stall when host drops
  const autoAdvanceTimers = new Map();
  let onAutoAdvanceCallback = null;

  function setAutoAdvanceHandler(handler) {
    onAutoAdvanceCallback = handler;
  }

  function clearAutoAdvance(roomId) {
    const existing = autoAdvanceTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      autoAdvanceTimers.delete(roomId);
    }
  }

  function scheduleAutoAdvance(room) {
    clearAutoAdvance(room.id);
    if (
      room.playbackStatus !== 'playing' ||
      !room.currentVideoId ||
      !room.currentDurationSec ||
      room.currentDurationSec <= 0
    ) {
      return;
    }

    const elapsedSec = Math.max(0, (Date.now() - room.playbackUpdatedAtMs) / 1000);
    const remainingSec = Math.max(0, room.currentDurationSec - (room.playbackPositionSec + elapsedSec));
    // Wait duration + 3s grace period so the host's native 'ended' event normally fires first
    const delayMs = Math.round((remainingSec + 3) * 1000);
    const scheduledVersion = room.playbackVersion;

    const timer = setTimeout(async () => {
      autoAdvanceTimers.delete(room.id);
      try {
        const latestRoom = await db.getRoomById(room.id);
        if (
          !latestRoom ||
          latestRoom.playbackVersion !== scheduledVersion ||
          latestRoom.playbackStatus !== 'playing'
        ) {
          return;
        }
        const advanced = await advanceToNextSong(room.id, { expectedVersion: scheduledVersion });
        if (advanced && onAutoAdvanceCallback) {
          onAutoAdvanceCallback(latestRoom.inviteToken, advanced);
        }
      } catch {
        // Ignore timer errors for deleted rooms
      }
    }, delayMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    autoAdvanceTimers.set(room.id, timer);
  }

  async function addSystemMessage(room, body) {
    const msg = await db.addChatMessage({
      id: generateId(),
      roomId: room.id,
      participantId: null,
      senderName: 'SyncSound',
      senderRole: 'system',
      type: 'system',
      body,
      genreAtSend: room.genre,
      createdAtMs: Date.now()
    });
    return serializeMessage(msg);
  }

  async function createUniqueRoomCode() {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = generateRoomCode(8);
      const existing = await db.getRoomByCode(code);
      if (!existing) return code;
    }
    throw new AppError(500, 'ROOM_CODE_GENERATION_FAILED', 'Unable to allocate unique room code.');
  }

  async function createRoom({ hostName, roomName, genre }) {
    const displayName = sanitizeDisplayName(hostName);
    if (displayName.length < 1) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Please enter your display name.');
    }

    const cleanRoomName = sanitizeRoomName(roomName) || `${displayName}'s Listening Party`;
    const genreId = validateGenreInput(genre) || 'chill';
    const now = Date.now();
    const roomId = generateId();
    const hostParticipantId = generateId();
    const roomCode = await createUniqueRoomCode();
    const inviteToken = generateInviteToken();
    const participantToken = generateParticipantToken();

    const room = await db.createRoom({
      id: roomId,
      roomCode,
      inviteToken,
      name: cleanRoomName,
      hostParticipantId,
      genre: genreId,
      playbackStatus: 'idle',
      currentQueueItemId: null,
      currentVideoId: null,
      currentTitle: null,
      currentChannel: null,
      currentThumbnail: null,
      currentDurationSec: 0,
      playbackPositionSec: 0,
      playbackUpdatedAtMs: now,
      playbackVersion: 1,
      createdAtMs: now,
      lastActivityAtMs: now
    });

    const hostParticipant = await db.createParticipant({
      id: hostParticipantId,
      roomId,
      displayName,
      role: 'host',
      tokenHash: hashToken(participantToken),
      avatarColor: pickAvatarColor(hostParticipantId),
      connectionState: 'online',
      playerState: 'idle',
      socketId: null,
      joinedAtMs: now,
      lastSeenAtMs: now
    });

    await addSystemMessage(
      room,
      `${displayName} created the room with ${getGenre(genreId).label} vibes.`
    );

    const inviteUrl = `${config.clientOrigin}/room/${inviteToken}`;

    return {
      room: {
        id: room.id,
        roomCode: room.roomCode,
        inviteToken: room.inviteToken,
        name: room.name,
        genre: room.genre,
        maxParticipants: config.maxRoomParticipants,
        createdAtMs: room.createdAtMs
      },
      inviteUrl,
      participant: serializeParticipant(hostParticipant),
      participantToken
    };
  }

  async function findRoomByIdentifier(identifier) {
    if (!identifier || typeof identifier !== 'string') return null;
    const trimmed = identifier.trim();
    if (!trimmed) return null;

    // First try inviteToken (exact match, high entropy)
    let room = await db.getRoomByInviteToken(trimmed);
    if (room) return room;

    // Then try normalized 8-character room code
    const normalized = normalizeRoomCode(trimmed);
    if (normalized) {
      room = await db.getRoomByCode(normalized);
      if (room) return room;
    }

    return null;
  }

  async function lookupRoomPublic(identifier) {
    const room = await findRoomByIdentifier(identifier);
    if (!room) {
      throw new AppError(
        404,
        'ROOM_NOT_FOUND',
        'No active listening room matches that code or invitation link.'
      );
    }

    const occupiedSeats = await db.countOccupiedSeats(room.id);
    const participants = await db.listActiveParticipants(room.id);
    const host = participants.find((p) => p.role === 'host');

    return {
      inviteToken: room.inviteToken,
      name: room.name,
      genre: room.genre,
      hostName: host?.displayName || 'Host',
      participantCount: occupiedSeats,
      maxParticipants: config.maxRoomParticipants,
      isFull: occupiedSeats >= config.maxRoomParticipants
    };
  }

  async function joinRoom({ inviteToken, displayName: rawName }) {
    const room = await findRoomByIdentifier(inviteToken);
    if (!room) {
      throw new AppError(
        404,
        'ROOM_NOT_FOUND',
        'This room no longer exists or the invitation link is invalid.'
      );
    }

    const displayName = sanitizeDisplayName(rawName);
    if (displayName.length < 1) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Please enter a display name before joining.');
    }

    const occupiedSeats = await db.countOccupiedSeats(room.id);
    if (occupiedSeats >= config.maxRoomParticipants) {
      throw new AppError(
        409,
        'ROOM_FULL',
        `This listening party is full (${config.maxRoomParticipants}/${config.maxRoomParticipants} participants).`
      );
    }

    const now = Date.now();
    const participantId = generateId();
    const participantToken = generateParticipantToken();

    const participant = await db.createParticipant({
      id: participantId,
      roomId: room.id,
      displayName,
      role: 'guest',
      tokenHash: hashToken(participantToken),
      avatarColor: pickAvatarColor(participantId),
      connectionState: 'online',
      playerState: 'idle',
      socketId: null,
      joinedAtMs: now,
      lastSeenAtMs: now
    });

    await db.updateRoom(room.id, { lastActivityAtMs: now });
    const systemMessage = await addSystemMessage(room, `${displayName} joined the party.`);

    return {
      room: {
        id: room.id,
        roomCode: room.roomCode,
        inviteToken: room.inviteToken,
        name: room.name,
        genre: room.genre,
        maxParticipants: config.maxRoomParticipants
      },
      participant: serializeParticipant(participant),
      participantToken,
      systemMessage
    };
  }

  async function authenticateParticipant(inviteToken, participantToken) {
    if (!inviteToken || !participantToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    const room = await findRoomByIdentifier(inviteToken);
    if (!room) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found or expired.');
    }

    const participant = await db.getParticipantByTokenHash(hashToken(participantToken));
    if (!participant || participant.roomId !== room.id || participant.connectionState === 'left') {
      throw new AppError(401, 'INVALID_SESSION', 'Your session for this room is no longer valid.');
    }

    return { room, participant };
  }

  function requireHost(participant) {
    if (!participant || participant.role !== 'host') {
      throw new AppError(
        403,
        'HOST_ONLY',
        'Only the room host can control playback, queue, playlist imports, or music genre.'
      );
    }
  }

  async function getRoomSnapshot(roomId, viewerParticipant = null) {
    const room = await db.getRoomById(roomId);
    if (!room) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found.');
    }

    const [participants, queue, messages] = await Promise.all([
      db.listActiveParticipants(room.id),
      db.listQueue(room.id),
      db.listChatMessages(room.id, config.maxChatHistory)
    ]);

    return {
      room: {
        id: room.id,
        roomCode: room.roomCode,
        inviteToken: room.inviteToken,
        inviteUrl: `${config.clientOrigin}/room/${room.inviteToken}`,
        name: room.name,
        genre: room.genre,
        maxParticipants: config.maxRoomParticipants,
        createdAtMs: room.createdAtMs
      },
      you: viewerParticipant ? serializeParticipant(viewerParticipant) : null,
      participants: participants.map(serializeParticipant),
      queue: queue.map(serializeQueueItem),
      playback: serializePlayback(room),
      messages: messages.map(serializeMessage),
      youtubeConfigured: config.youtubeConfigured
    };
  }

  async function markParticipantOnline(participantId, socketId) {
    const now = Date.now();
    const updated = await db.updateParticipant(participantId, {
      connectionState: 'online',
      socketId,
      lastSeenAtMs: now
    });
    await db.updateRoom(updated.roomId, { lastActivityAtMs: now });
    return updated;
  }

  async function markParticipantDisconnected(participantId, socketId) {
    const participant = await db.getParticipantById(participantId);
    if (!participant || participant.connectionState === 'left') return null;
    // Ignore disconnect from an old socket if user already reconnected on a new tab
    if (participant.socketId && socketId && participant.socketId !== socketId) {
      return null;
    }
    const now = Date.now();
    const updated = await db.updateParticipant(participantId, {
      connectionState: 'reconnecting',
      socketId: null,
      playerState: 'idle',
      lastSeenAtMs: now
    });
    return updated;
  }

  async function leaveRoom(room, participant) {
    const now = Date.now();
    await db.updateParticipant(participant.id, {
      connectionState: 'left',
      socketId: null,
      playerState: 'idle',
      lastSeenAtMs: now
    });
    const sysMsg = await addSystemMessage(
      room,
      `${participant.displayName}${participant.role === 'host' ? ' (host)' : ''} left the room.`
    );
    return {
      participant: serializeParticipant({ ...participant, connectionState: 'left' }),
      systemMessage: sysMsg
    };
  }

  async function updatePlayerState(participantId, rawState) {
    const allowed = new Set(['idle', 'buffering', 'playing', 'paused', 'ready', 'error']);
    const nextState = allowed.has(rawState) ? rawState : 'idle';
    const updated = await db.updateParticipant(participantId, {
      playerState: nextState,
      lastSeenAtMs: Date.now()
    });
    return serializeParticipant(updated);
  }

  async function playTrackOrResume(room, { queueItemId = null, startAtSec = null } = {}) {
    const now = Date.now();

    if (queueItemId) {
      const item = await db.getQueueItem(room.id, queueItemId);
      if (!item) {
        throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'That song is no longer in the queue.');
      }
      const startPos =
        startAtSec !== null ? Math.max(0, Number(startAtSec || 0)) : 0;
      const updatedRoom = await db.updateRoom(room.id, {
        playbackStatus: 'playing',
        currentQueueItemId: item.id,
        currentVideoId: item.videoId,
        currentTitle: item.title,
        currentChannel: item.channelTitle,
        currentThumbnail: item.thumbnailUrl,
        currentDurationSec: item.durationSec,
        playbackPositionSec: startPos,
        playbackUpdatedAtMs: now,
        playbackVersion: room.playbackVersion + 1,
        lastActivityAtMs: now
      });
      scheduleAutoAdvance(updatedRoom);
      return serializePlayback(updatedRoom, now);
    }

    // Resume existing song or start first item in queue
    if (room.currentVideoId) {
      let resumePos = Number(room.playbackPositionSec || 0);
      if (startAtSec !== null) {
        resumePos = Math.max(0, Number(startAtSec || 0));
      } else if (room.playbackStatus === 'ended') {
        resumePos = 0;
      } else if (room.playbackStatus === 'playing') {
        resumePos += Math.max(0, (now - room.playbackUpdatedAtMs) / 1000);
      }
      if (room.currentDurationSec > 0) {
        resumePos = Math.min(room.currentDurationSec, resumePos);
      }

      const updatedRoom = await db.updateRoom(room.id, {
        playbackStatus: 'playing',
        playbackPositionSec: resumePos,
        playbackUpdatedAtMs: now,
        playbackVersion: room.playbackVersion + 1,
        lastActivityAtMs: now
      });
      scheduleAutoAdvance(updatedRoom);
      return serializePlayback(updatedRoom, now);
    }

    const queue = await db.listQueue(room.id);
    if (!queue.length) {
      throw new AppError(400, 'QUEUE_EMPTY', 'Add a song to the queue before pressing play.');
    }

    return playTrackOrResume(room, { queueItemId: queue[0].id, startAtSec: 0 });
  }

  async function pausePlayback(room, { positionSec = null } = {}) {
    if (!room.currentVideoId) {
      return serializePlayback(room);
    }
    const now = Date.now();
    let pausedPos = Number(room.playbackPositionSec || 0);
    if (positionSec !== null && Number.isFinite(Number(positionSec))) {
      pausedPos = Math.max(0, Number(positionSec));
    } else if (room.playbackStatus === 'playing') {
      pausedPos += Math.max(0, (now - room.playbackUpdatedAtMs) / 1000);
    }
    if (room.currentDurationSec > 0) {
      pausedPos = Math.min(room.currentDurationSec, pausedPos);
    }

    clearAutoAdvance(room.id);
    const updatedRoom = await db.updateRoom(room.id, {
      playbackStatus: 'paused',
      playbackPositionSec: pausedPos,
      playbackUpdatedAtMs: now,
      playbackVersion: room.playbackVersion + 1,
      lastActivityAtMs: now
    });
    return serializePlayback(updatedRoom, now);
  }

  async function seekPlayback(room, positionSec) {
    if (!room.currentVideoId) {
      throw new AppError(400, 'NO_ACTIVE_SONG', 'There is no song loaded to seek.');
    }
    const target = Number(positionSec);
    if (!Number.isFinite(target) || target < 0) {
      throw new AppError(400, 'INVALID_SEEK', 'Invalid seek position.');
    }
    const clamped =
      room.currentDurationSec > 0 ? Math.min(room.currentDurationSec, target) : target;
    const now = Date.now();

    const updatedRoom = await db.updateRoom(room.id, {
      playbackPositionSec: clamped,
      playbackUpdatedAtMs: now,
      playbackVersion: room.playbackVersion + 1,
      lastActivityAtMs: now
    });
    scheduleAutoAdvance(updatedRoom);
    return serializePlayback(updatedRoom, now);
  }

  async function advanceToNextSong(roomId, { expectedVersion = null, wrapToFirst = false } = {}) {
    const room = await db.getRoomById(roomId);
    if (!room) return null;
    if (expectedVersion !== null && room.playbackVersion !== expectedVersion) {
      return null;
    }

    const queue = await db.listQueue(roomId);
    if (!queue.length) {
      clearAutoAdvance(roomId);
      const now = Date.now();
      const updated = await db.updateRoom(roomId, {
        playbackStatus: 'ended',
        playbackPositionSec: room.currentDurationSec || 0,
        playbackUpdatedAtMs: now,
        playbackVersion: room.playbackVersion + 1,
        lastActivityAtMs: now
      });
      return { playback: serializePlayback(updated, now), queue: [] };
    }

    const currentIdx = queue.findIndex((item) => item.id === room.currentQueueItemId);
    let nextItem = null;
    if (currentIdx >= 0 && currentIdx + 1 < queue.length) {
      nextItem = queue[currentIdx + 1];
    } else if (currentIdx === -1 && queue.length > 0) {
      nextItem = queue[0];
    } else if (wrapToFirst && queue.length > 0) {
      nextItem = queue[0];
    }

    if (!nextItem) {
      clearAutoAdvance(roomId);
      const now = Date.now();
      const updated = await db.updateRoom(roomId, {
        playbackStatus: 'ended',
        playbackPositionSec: room.currentDurationSec || 0,
        playbackUpdatedAtMs: now,
        playbackVersion: room.playbackVersion + 1,
        lastActivityAtMs: now
      });
      return { playback: serializePlayback(updated, now), queue: queue.map(serializeQueueItem) };
    }

    const playback = await playTrackOrResume(room, { queueItemId: nextItem.id, startAtSec: 0 });
    return { playback, queue: queue.map(serializeQueueItem) };
  }

  async function playPreviousSong(room) {
    const queue = await db.listQueue(room.id);
    if (!queue.length) {
      throw new AppError(400, 'QUEUE_EMPTY', 'The queue is empty.');
    }

    // If more than 4 seconds into the current track, restart current track
    const now = Date.now();
    const livePos =
      room.playbackStatus === 'playing'
        ? room.playbackPositionSec + Math.max(0, (now - room.playbackUpdatedAtMs) / 1000)
        : room.playbackPositionSec;

    if (room.currentQueueItemId && livePos > 4) {
      return seekPlayback(room, 0);
    }

    const currentIdx = queue.findIndex((item) => item.id === room.currentQueueItemId);
    const prevIdx = currentIdx > 0 ? currentIdx - 1 : 0;
    return playTrackOrResume(room, { queueItemId: queue[prevIdx].id, startAtSec: 0 });
  }

  async function addTracksToQueue(room, addedByName, rawTracks, { playNow = false } = {}) {
    const list = Array.isArray(rawTracks) ? rawTracks : [rawTracks];
    const validated = list.map(validateVideoTrack).filter(Boolean);
    if (!validated.length) {
      throw new AppError(400, 'INVALID_TRACK', 'No valid YouTube videos were provided.');
    }

    const currentQueue = await db.listQueue(room.id);
    const maxQueueSize = 250;
    if (currentQueue.length + validated.length > maxQueueSize) {
      throw new AppError(
        400,
        'QUEUE_LIMIT_REACHED',
        `Queue limit reached (max ${maxQueueSize} songs per room).`
      );
    }

    const now = Date.now();
    const toInsert = validated.map((track) => ({
      id: generateId(),
      ...track,
      addedByName: addedByName || 'Host',
      createdAtMs: now
    }));

    const updatedQueue = await db.addQueueItems(room.id, toInsert);
    await db.updateRoom(room.id, { lastActivityAtMs: now });

    let playback = null;
    if (playNow || !room.currentVideoId) {
      playback = await playTrackOrResume(room, {
        queueItemId: toInsert[0].id,
        startAtSec: 0
      });
    }

    return {
      queue: updatedQueue.map(serializeQueueItem),
      playback,
      addedCount: toInsert.length
    };
  }

  async function removeTrackFromQueue(room, queueItemId) {
    const target = await db.getQueueItem(room.id, queueItemId);
    if (!target) {
      throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'Queue item not found.');
    }

    const wasCurrent = room.currentQueueItemId === queueItemId;
    const oldQueue = await db.listQueue(room.id);
    const oldIdx = oldQueue.findIndex((item) => item.id === queueItemId);
    const updatedQueue = await db.removeQueueItem(room.id, queueItemId);

    let playback = null;
    if (wasCurrent) {
      if (updatedQueue.length > 0) {
        const nextItem = updatedQueue[Math.min(oldIdx, updatedQueue.length - 1)];
        playback = await playTrackOrResume(room, { queueItemId: nextItem.id, startAtSec: 0 });
      } else {
        clearAutoAdvance(room.id);
        const now = Date.now();
        const clearedRoom = await db.updateRoom(room.id, {
          playbackStatus: 'idle',
          currentQueueItemId: null,
          currentVideoId: null,
          currentTitle: null,
          currentChannel: null,
          currentThumbnail: null,
          currentDurationSec: 0,
          playbackPositionSec: 0,
          playbackUpdatedAtMs: now,
          playbackVersion: room.playbackVersion + 1,
          lastActivityAtMs: now
        });
        playback = serializePlayback(clearedRoom, now);
      }
    }

    return {
      queue: updatedQueue.map(serializeQueueItem),
      playback
    };
  }

  async function reorderQueue(room, orderedIds) {
    if (!Array.isArray(orderedIds)) {
      throw new AppError(400, 'INVALID_ORDER', 'orderedIds must be an array.');
    }
    const current = await db.listQueue(room.id);
    const currentIds = new Set(current.map((item) => item.id));
    const filtered = orderedIds.filter((id) => currentIds.has(id));
    for (const item of current) {
      if (!filtered.includes(item.id)) {
        filtered.push(item.id);
      }
    }
    const updatedQueue = await db.reorderQueue(room.id, filtered);
    return updatedQueue.map(serializeQueueItem);
  }

  async function clearQueue(room) {
    clearAutoAdvance(room.id);
    await db.clearQueue(room.id);
    const now = Date.now();
    const updatedRoom = await db.updateRoom(room.id, {
      playbackStatus: 'idle',
      currentQueueItemId: null,
      currentVideoId: null,
      currentTitle: null,
      currentChannel: null,
      currentThumbnail: null,
      currentDurationSec: 0,
      playbackPositionSec: 0,
      playbackUpdatedAtMs: now,
      playbackVersion: room.playbackVersion + 1,
      lastActivityAtMs: now
    });
    return {
      queue: [],
      playback: serializePlayback(updatedRoom, now)
    };
  }

  async function changeGenre(room, participant, rawGenre) {
    const nextGenre = validateGenreInput(rawGenre);
    if (!nextGenre) {
      throw new AppError(400, 'INVALID_GENRE', 'Please select one of the supported genres.');
    }

    const now = Date.now();
    const updatedRoom = await db.updateRoom(room.id, {
      genre: nextGenre,
      lastActivityAtMs: now
    });
    const genreInfo = getGenre(nextGenre);
    const systemMessage = await addSystemMessage(
      updatedRoom,
      `${participant.displayName} switched the vibe to ${genreInfo.label}.`
    );

    return {
      genre: nextGenre,
      genreLabel: genreInfo.label,
      changedBy: participant.displayName,
      changedAtMs: now,
      systemMessage
    };
  }

  async function addUserChatMessage(room, participant, rawBody) {
    const body = sanitizeChatMessage(rawBody);
    if (!body) {
      throw new AppError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    }

    const now = Date.now();
    const msg = await db.addChatMessage({
      id: generateId(),
      roomId: room.id,
      participantId: participant.id,
      senderName: participant.displayName,
      senderRole: participant.role,
      type: 'user',
      body,
      genreAtSend: room.genre,
      createdAtMs: now
    });
    await db.updateRoom(room.id, { lastActivityAtMs: now });
    return serializeMessage(msg);
  }

  async function getExcludedVideoIdsForRecs(room) {
    const queue = await db.listQueue(room.id);
    const ids = queue.map((item) => item.videoId);
    if (room.currentVideoId) ids.push(room.currentVideoId);
    return ids;
  }

  async function cleanupStaleRooms() {
    const cutoff = Date.now() - config.roomEmptyTtlMs;
    await db.deleteStaleRooms(cutoff);
    await db.pruneExpiredCache(Date.now());
  }

  function shutdownTimers() {
    for (const timer of autoAdvanceTimers.values()) {
      clearTimeout(timer);
    }
    autoAdvanceTimers.clear();
  }

  return {
    setAutoAdvanceHandler,
    createRoom,
    lookupRoomPublic,
    joinRoom,
    authenticateParticipant,
    requireHost,
    getRoomSnapshot,
    markParticipantOnline,
    markParticipantDisconnected,
    leaveRoom,
    updatePlayerState,
    playTrackOrResume,
    pausePlayback,
    seekPlayback,
    advanceToNextSong,
    playPreviousSong,
    addTracksToQueue,
    removeTrackFromQueue,
    reorderQueue,
    clearQueue,
    changeGenre,
    addUserChatMessage,
    getExcludedVideoIdsForRecs,
    cleanupStaleRooms,
    shutdownTimers
  };
}
