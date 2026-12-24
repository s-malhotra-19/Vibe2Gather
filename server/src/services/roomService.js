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
  sanitizeClientId,
  sanitizeDisplayName,
  sanitizeRoomName,
  validateGenreInput,
  validateVideoTrack
} from '../utils/validation.js';

const DEFAULT_RECONNECT_GRACE_MS = 2 * 60 * 1000;
const UNDO_TTL_MS = 18 * 1000;
const ACTION_DEDUP_TTL_MS = 15 * 1000;

export const DEFAULT_GUEST_PERMISSIONS = {
  playback: false,
  skip: false,
  add: false,
  manageQueue: false
};

export const FULL_PERMISSIONS = {
  playback: true,
  skip: true,
  add: true,
  manageQueue: true
};

export const VALID_SCENE_VARIANTS = new Set([
  'rose-moon',
  'paris-rain',
  'lantern-sky',
  'beach-bonfire'
]);

const DEFAULT_GENRE_BPM = {
  phonk: 130,
  'hip-hop': 92,
  pop: 118,
  rock: 124,
  party: 128,
  romantic: 82,
  chill: 86,
  lofi: 76,
  sad: 72,
  classical: 78
};

export function serializeParticipant(participant) {
  return {
    id: participant.id,
    displayName: participant.displayName,
    role: participant.role,
    avatarColor: participant.avatarColor,
    connectionState: participant.connectionState,
    permissions:
      participant.role === 'host'
        ? { ...FULL_PERMISSIONS }
        : { ...DEFAULT_GUEST_PERMISSIONS, ...(participant.permissions || {}) },
    playerState: participant.playerState,
    joinedAtMs: participant.joinedAtMs,
    disconnectedAtMs: participant.disconnectedAtMs || null
  };
}

export function serializeHistoryItem(item) {
  return {
    id: item.id,
    videoId: item.videoId,
    title: item.title,
    channelTitle: item.channelTitle,
    thumbnailUrl: item.thumbnailUrl,
    durationSec: item.durationSec,
    addedByName: item.addedByName,
    playedAtMs: item.playedAtMs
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
    bpm: Number(room.currentBpm || DEFAULT_GENRE_BPM[room.genre] || 120),
    beatOffsetMs: Number(room.currentBeatOffsetMs || 0),
    positionSec: Number(room.playbackPositionSec || 0),
    effectivePositionSec,
    updatedAtMs: room.playbackUpdatedAtMs,
    version: room.playbackVersion,
    serverNowMs
  };
}

export function createRoomService({ db, config }) {
  const reconnectGraceMs = Number(config.reconnectGraceMs || DEFAULT_RECONNECT_GRACE_MS);

  // Server-side auto-advance timers keyed by roomId
  const autoAdvanceTimers = new Map();
  let onAutoAdvanceCallback = null;

  // Per-room async mutex so simultaneous controls never race or duplicate
  const roomLocks = new Map();

  // Active socket tracking per participant (multiple tabs = 1 member)
  const participantSockets = new Map(); // participantId -> Set<socketId>

  // Exact 2-minute disconnect expiry timers keyed by participantId
  const disconnectTimers = new Map();
  let onParticipantExpiredCallback = null;

  // Recent removed tracks available for brief Undo: undoToken -> entry
  const undoEntries = new Map();

  // Short-TTL idempotency map per room: `${roomId}:${actionId}` -> { result, expiresAt }
  const recentActionResults = new Map();

  function withRoomLock(roomId, fn) {
    const previous = roomLocks.get(roomId) || Promise.resolve();
    const run = previous.then(fn, fn);
    const tail = run
      .then(
        () => {},
        () => {}
      )
      .finally(() => {
        if (roomLocks.get(roomId) === tail) {
          roomLocks.delete(roomId);
        }
      });
    roomLocks.set(roomId, tail);
    return run;
  }

  function getCachedAction(roomId, clientActionId) {
    if (!clientActionId || typeof clientActionId !== 'string') return null;
    const key = `${roomId}:${clientActionId}`;
    const entry = recentActionResults.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      recentActionResults.delete(key);
      return null;
    }
    return entry.result;
  }

  function rememberAction(roomId, clientActionId, result) {
    if (!clientActionId || typeof clientActionId !== 'string') return;
    const now = Date.now();
    if (recentActionResults.size > 1000) {
      for (const [k, v] of recentActionResults.entries()) {
        if (v.expiresAt <= now) recentActionResults.delete(k);
      }
    }
    recentActionResults.set(`${roomId}:${clientActionId}`, {
      result,
      expiresAt: now + ACTION_DEDUP_TTL_MS
    });
  }

  function setAutoAdvanceHandler(handler) {
    onAutoAdvanceCallback = handler;
  }

  function setParticipantExpiredHandler(handler) {
    onParticipantExpiredCallback = handler;
  }

  function clearAutoAdvance(roomId) {
    const existing = autoAdvanceTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      autoAdvanceTimers.delete(roomId);
    }
  }

  function clearDisconnectTimer(participantId) {
    const existing = disconnectTimers.get(participantId);
    if (existing) {
      clearTimeout(existing);
      disconnectTimers.delete(participantId);
    }
  }

  function scheduleParticipantExpiry(participant, disconnectedAtMs = Date.now()) {
    clearDisconnectTimer(participant.id);
    const remainingMs = Math.max(0, reconnectGraceMs - (Date.now() - disconnectedAtMs));

    const timer = setTimeout(async () => {
      disconnectTimers.delete(participant.id);
      try {
        const activeTabs = participantSockets.get(participant.id);
        if (activeTabs && activeTabs.size > 0) return;

        const latest = await db.getParticipantById(participant.id);
        if (!latest || latest.connectionState !== 'reconnecting') return;

        const lastDrop = latest.disconnectedAtMs || latest.lastSeenAtMs || disconnectedAtMs;
        if (Date.now() - lastDrop < reconnectGraceMs - 250) {
          scheduleParticipantExpiry(latest, lastDrop);
          return;
        }

        const room = await db.getRoomById(latest.roomId);
        if (!room) return;

        await db.updateParticipant(latest.id, {
          connectionState: 'left',
          socketId: null,
          playerState: 'idle',
          lastSeenAtMs: Date.now()
        });

        const sysMsg = await addSystemMessage(
          room,
          `${latest.displayName} disconnected (timed out).`
        );
        const participants = await db.listActiveParticipants(room.id, reconnectGraceMs);

        if (onParticipantExpiredCallback) {
          onParticipantExpiredCallback(room.inviteToken, {
            participant: serializeParticipant({ ...latest, connectionState: 'left' }),
            participants: participants.map(serializeParticipant),
            systemMessage: sysMsg
          });
        }
      } catch {
        // Ignore timer cleanup errors
      }
    }, remainingMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    disconnectTimers.set(participant.id, timer);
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
    // Wait duration + 3s grace so native player 'ended' event normally fires first
    const delayMs = Math.round((remainingSec + 3) * 1000);
    const scheduledVersion = room.playbackVersion;

    const timer = setTimeout(async () => {
      autoAdvanceTimers.delete(room.id);
      try {
        await withRoomLock(room.id, async () => {
          const latestRoom = await db.getRoomById(room.id);
          if (
            !latestRoom ||
            latestRoom.playbackVersion !== scheduledVersion ||
            latestRoom.playbackStatus !== 'playing'
          ) {
            return;
          }
          const advanced = await advanceToNextSongUnlocked(room.id, {
            expectedVersion: scheduledVersion
          });
          if (advanced && onAutoAdvanceCallback) {
            onAutoAdvanceCallback(latestRoom.inviteToken, advanced);
          }
        });
      } catch {
        // Ignore timer errors for deleted rooms
      }
    }, delayMs);

    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    autoAdvanceTimers.set(room.id, timer);
  }

  function pruneUndoEntries() {
    const now = Date.now();
    for (const [token, entry] of undoEntries.entries()) {
      if (entry.expiresAtMs <= now) {
        undoEntries.delete(token);
      }
    }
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

  async function createRoom({ hostName, roomName, genre, clientId: rawClientId, origin }) {
    const displayName = sanitizeDisplayName(hostName);
    if (displayName.length < 1) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Please enter your display name.');
    }

    const clientId = sanitizeClientId(rawClientId) || null;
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
      clientId,
      displayName,
      role: 'host',
      tokenHash: hashToken(participantToken),
      avatarColor: pickAvatarColor(hostParticipantId),
      connectionState: 'online',
      playerState: 'idle',
      socketId: null,
      joinedAtMs: now,
      lastSeenAtMs: now,
      disconnectedAtMs: null
    });

    await addSystemMessage(
      room,
      `${displayName} created the room with ${getGenre(genreId).label} vibes.`
    );

    const baseOrigin = config.hasExplicitClientOrigin
      ? config.clientOrigin
      : (origin || config.clientOrigin).replace(/\/$/, '');
    const inviteUrl = `${baseOrigin}/room/${inviteToken}`;

    return {
      room: {
        id: room.id,
        roomCode: room.roomCode,
        inviteToken: room.inviteToken,
        name: room.name,
        genre: room.genre,
        maxParticipants: config.maxRoomParticipants,
        reconnectGraceMs,
        createdAtMs: room.createdAtMs
      },
      inviteUrl,
      participant: serializeParticipant(hostParticipant),
      participantToken
    };
  }

  function resolveInviteUrl(inviteToken, origin = '') {
    const baseOrigin = config.hasExplicitClientOrigin
      ? config.clientOrigin
      : (origin || config.clientOrigin).replace(/\/$/, '');
    return `${baseOrigin}/room/${inviteToken}`;
  }

  async function findRoomByIdentifier(identifier) {
    if (!identifier || typeof identifier !== 'string') return null;
    let trimmed = identifier.trim();
    try {
      trimmed = decodeURIComponent(trimmed).trim();
    } catch {
      // Keep raw trimmed value
    }
    // Accept full invite URLs accidentally passed as identifiers
    trimmed = trimmed.replace(/[#?].*$/, '').replace(/\/+$/, '');
    const urlMatch = trimmed.match(/\/room\/([A-Za-z0-9_-]+)/i);
    if (urlMatch) {
      trimmed = urlMatch[1];
    }
    if (!trimmed) return null;

    let room = await db.getRoomByInviteToken(trimmed);
    if (room) return room;

    const normalized = normalizeRoomCode(trimmed);
    if (normalized) {
      room = await db.getRoomByCode(normalized);
      if (room) return room;
    }

    return null;
  }

  async function lookupRoomPublic(identifier, rawClientId = '') {
    const room = await findRoomByIdentifier(identifier);
    if (!room) {
      throw new AppError(
        404,
        'ROOM_NOT_FOUND',
        'No active listening room matches that code or invitation link.'
      );
    }

    const clientId = sanitizeClientId(rawClientId);
    await expireOldParticipantsInRoom(room);

    const [participants, isKicked, existing] = await Promise.all([
      db.listActiveParticipants(room.id, reconnectGraceMs),
      clientId ? db.isClientKicked(room.id, clientId) : Promise.resolve(false),
      clientId ? db.getParticipantByClientId(room.id, clientId) : Promise.resolve(null)
    ]);

    const occupiedSeats = participants.length;
    const host = participants.find((p) => p.role === 'host');
    let canResume = false;
    let resumeName = null;
    if (clientId && !isKicked && existing && !existing.isKicked && isParticipantWithinGrace(existing)) {
      canResume = true;
      resumeName = existing.displayName;
    }

    return {
      inviteToken: room.inviteToken,
      name: room.name,
      genre: room.genre,
      sceneVariant: room.sceneVariant || 'rose-moon',
      hostName: host?.displayName || 'Host',
      participantCount: occupiedSeats,
      maxParticipants: config.maxRoomParticipants,
      isFull: !canResume && occupiedSeats >= config.maxRoomParticipants,
      isKicked,
      canResume,
      resumeName
    };
  }

  function isParticipantWithinGrace(participant, nowMs = Date.now()) {
    if (!participant || participant.connectionState === 'left') return false;
    if (participant.connectionState === 'online') return true;
    const dropTime = participant.disconnectedAtMs || participant.lastSeenAtMs || 0;
    return nowMs - dropTime <= reconnectGraceMs;
  }

  async function expireOldParticipantsInRoom(room) {
    const expired = await db.listExpiredReconnecting(reconnectGraceMs, Date.now(), room.id);
    for (const p of expired) {
      const activeTabs = participantSockets.get(p.id);
      if (activeTabs && activeTabs.size > 0) continue;
      clearDisconnectTimer(p.id);
      await db.updateParticipant(p.id, {
        connectionState: 'left',
        socketId: null,
        playerState: 'idle',
        lastSeenAtMs: Date.now()
      });
    }
    return expired;
  }

  async function joinRoom({
    inviteToken,
    displayName: rawName,
    clientId: rawClientId,
    existingParticipantToken = '',
    origin = ''
  }) {
    const room = await findRoomByIdentifier(inviteToken);
    if (!room) {
      throw new AppError(
        404,
        'ROOM_NOT_FOUND',
        'This room no longer exists or the invitation link is invalid.'
      );
    }

    return withRoomLock(room.id, async () => {
      await expireOldParticipantsInRoom(room);

      const clientId = sanitizeClientId(rawClientId) || null;
      const now = Date.now();

      // Block kicked browsers permanently from rejoining this room
      if (clientId && (await db.isClientKicked(room.id, clientId))) {
        throw new AppError(
          403,
          'USER_KICKED',
          'You were removed from this room by the host and cannot rejoin.'
        );
      }

      // Deduplicate per browser ID inside this room:
      // If same browser rejoins while online or within the 2-minute grace window,
      // restore the exact same member row and name (never create a duplicate!).
      if (clientId) {
        const existing = await db.getParticipantByClientId(room.id, clientId);
        if (existing && !existing.isKicked && isParticipantWithinGrace(existing, now)) {
          clearDisconnectTimer(existing.id);
          // Preserve existing token if the caller still holds it so multi-tab / rapid refresh
          // never invalidates the user's other open tabs!
          const cleanExistingToken = String(existingParticipantToken || '').trim();
          const keepsExistingToken =
            Boolean(cleanExistingToken) && hashToken(cleanExistingToken) === existing.tokenHash;
          const responseToken = keepsExistingToken ? cleanExistingToken : generateParticipantToken();
          const updateFields = {
            connectionState: 'online',
            disconnectedAtMs: null,
            lastSeenAtMs: now
          };
          if (!keepsExistingToken) {
            updateFields.tokenHash = hashToken(responseToken);
          }
          const [restored] = await Promise.all([
            db.updateParticipant(existing.id, updateFields),
            db.updateRoom(room.id, { lastActivityAtMs: now })
          ]);
          return {
            room: {
              id: room.id,
              roomCode: room.roomCode,
              inviteToken: room.inviteToken,
              inviteUrl: resolveInviteUrl(room.inviteToken, origin),
              name: room.name,
              genre: room.genre,
              maxParticipants: config.maxRoomParticipants,
              reconnectGraceMs
            },
            participant: serializeParticipant(restored),
            participantToken: responseToken,
            restored: true,
            systemMessage: null
          };
        }
      }

      const displayName = sanitizeDisplayName(rawName);
      if (displayName.length < 1) {
        throw new AppError(400, 'INVALID_DISPLAY_NAME', 'Please enter a display name before joining.');
      }

      const occupiedSeats = await db.countOccupiedSeats(room.id, reconnectGraceMs);
      if (occupiedSeats >= config.maxRoomParticipants) {
        throw new AppError(
          409,
          'ROOM_FULL',
          `This listening party is full (${config.maxRoomParticipants}/${config.maxRoomParticipants} participants).`
        );
      }

      const participantId = generateId();
      const participantToken = generateParticipantToken();

      const [participant] = await Promise.all([
        db.createParticipant({
          id: participantId,
          roomId: room.id,
          clientId,
          displayName,
          role: 'guest',
          tokenHash: hashToken(participantToken),
          avatarColor: pickAvatarColor(participantId),
          connectionState: 'online',
          playerState: 'idle',
          socketId: null,
          joinedAtMs: now,
          lastSeenAtMs: now,
          disconnectedAtMs: null
        }),
        db.updateRoom(room.id, { lastActivityAtMs: now })
      ]);

      const systemMessage = await addSystemMessage(room, `${displayName} joined the party.`);

      return {
        room: {
          id: room.id,
          roomCode: room.roomCode,
          inviteToken: room.inviteToken,
          inviteUrl: resolveInviteUrl(room.inviteToken, origin),
          name: room.name,
          genre: room.genre,
          maxParticipants: config.maxRoomParticipants,
          reconnectGraceMs
        },
        participant: serializeParticipant(participant),
        participantToken,
        restored: false,
        systemMessage
      };
    });
  }

  async function authenticateParticipant(inviteToken, participantToken) {
    if (!inviteToken || !participantToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    const [room, participant] = await Promise.all([
      findRoomByIdentifier(inviteToken),
      db.getParticipantByTokenHash(hashToken(participantToken))
    ]);
    if (!room) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found or expired.');
    }
    if (!participant || participant.roomId !== room.id) {
      throw new AppError(401, 'INVALID_SESSION', 'Your session for this room is no longer valid.');
    }
    if (participant.isKicked) {
      throw new AppError(
        403,
        'USER_KICKED',
        'You were removed from this room by the host and cannot rejoin.'
      );
    }
    if (participant.connectionState === 'left') {
      throw new AppError(401, 'INVALID_SESSION', 'Your session for this room is no longer valid.');
    }

    if (!isParticipantWithinGrace(participant)) {
      await db.updateParticipant(participant.id, {
        connectionState: 'left',
        socketId: null,
        playerState: 'idle',
        lastSeenAtMs: Date.now()
      });
      throw new AppError(
        401,
        'SESSION_EXPIRED',
        'You were disconnected for more than 2 minutes. Please rejoin the room.'
      );
    }

    return { room, participant };
  }

  function requireHost(participant) {
    if (!participant || participant.role !== 'host') {
      throw new AppError(
        403,
        'HOST_ONLY',
        'Only the room host can perform this action.'
      );
    }
  }

  function hasPermission(participant, permissionKey) {
    if (!participant) return false;
    if (participant.role === 'host') return true;
    return Boolean(participant.permissions?.[permissionKey]);
  }

  function requirePermission(participant, permissionKey) {
    if (!hasPermission(participant, permissionKey)) {
      const labelMap = {
        playback: 'play, pause, or seek',
        skip: 'skip songs',
        add: 'add songs',
        manageQueue: 'remove or reorder songs'
      };
      throw new AppError(
        403,
        'PERMISSION_DENIED',
        `Ask the host to grant you permission to ${labelMap[permissionKey] || 'do that'}.`
      );
    }
  }

  async function kickParticipant(room, hostParticipant, targetParticipantId) {
    requireHost(hostParticipant);
    return withRoomLock(room.id, async () => {
      const target = await db.getParticipantById(targetParticipantId);
      if (!target || target.roomId !== room.id || target.connectionState === 'left') {
        throw new AppError(404, 'PARTICIPANT_NOT_FOUND', 'That member is no longer in the room.');
      }
      if (target.id === hostParticipant.id || target.role === 'host') {
        throw new AppError(400, 'CANNOT_KICK_HOST', 'You cannot kick the host.');
      }

      clearDisconnectTimer(target.id);
      const kickedSocketIds = [...(participantSockets.get(target.id) || [])];
      participantSockets.delete(target.id);

      const now = Date.now();
      await db.updateParticipant(target.id, {
        connectionState: 'left',
        isKicked: true,
        socketId: null,
        playerState: 'idle',
        lastSeenAtMs: now,
        disconnectedAtMs: now
      });
      if (target.clientId) {
        await db.markClientKicked(room.id, target.clientId, now);
      }

      const sysMsg = await addSystemMessage(
        room,
        `${target.displayName} was removed from the room by ${hostParticipant.displayName}.`
      );
      const participants = await db.listActiveParticipants(room.id, reconnectGraceMs);
      return {
        kicked: serializeParticipant({ ...target, connectionState: 'left', isKicked: true }),
        kickedSocketIds,
        participants: participants.map(serializeParticipant),
        systemMessage: sysMsg
      };
    });
  }

  async function updateParticipantPermissions(room, hostParticipant, targetParticipantId, patch = {}) {
    requireHost(hostParticipant);
    const target = await db.getParticipantById(targetParticipantId);
    if (!target || target.roomId !== room.id || target.connectionState === 'left' || target.isKicked) {
      throw new AppError(404, 'PARTICIPANT_NOT_FOUND', 'Member not found.');
    }
    if (target.role === 'host') {
      return serializeParticipant(target);
    }

    const current = { ...DEFAULT_GUEST_PERMISSIONS, ...(target.permissions || {}) };
    const next = {
      playback: patch.playback !== undefined ? Boolean(patch.playback) : current.playback,
      skip: patch.skip !== undefined ? Boolean(patch.skip) : current.skip,
      add: patch.add !== undefined ? Boolean(patch.add) : current.add,
      manageQueue:
        patch.manageQueue !== undefined ? Boolean(patch.manageQueue) : current.manageQueue
    };

    const updated = await db.updateParticipant(target.id, {
      permissions: next,
      lastSeenAtMs: Date.now()
    });
    return serializeParticipant(updated);
  }

  async function getRoomSnapshot(roomId, viewerParticipant = null, { origin = '', preloadedRoom = null } = {}) {
    const room = preloadedRoom || (await db.getRoomById(roomId));
    if (!room) {
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found.');
    }

    const [participants, queue, messages, history] = await Promise.all([
      db.listActiveParticipants(room.id, reconnectGraceMs),
      db.listQueue(room.id),
      db.listChatMessages(room.id, config.maxChatHistory),
      db.listPlayedHistory(room.id, 10)
    ]);

    return {
      room: {
        id: room.id,
        roomCode: room.roomCode,
        inviteToken: room.inviteToken,
        inviteUrl: resolveInviteUrl(room.inviteToken, origin),
        name: room.name,
        genre: room.genre,
        sceneVariant: room.sceneVariant || 'rose-moon',
        maxParticipants: config.maxRoomParticipants,
        reconnectGraceMs,
        createdAtMs: room.createdAtMs
      },
      you: viewerParticipant ? serializeParticipant(viewerParticipant) : null,
      participants: participants.map(serializeParticipant),
      queue: queue.map(serializeQueueItem),
      history: history.map(serializeHistoryItem),
      playback: serializePlayback(room),
      messages: messages.map(serializeMessage),
      youtubeConfigured: config.youtubeConfigured
    };
  }

  async function markParticipantOnline(participantId, socketId, existingParticipant = null) {
    clearDisconnectTimer(participantId);
    let tabs = participantSockets.get(participantId);
    if (!tabs) {
      tabs = new Set();
      participantSockets.set(participantId, tabs);
    }
    const wasEmpty = tabs.size === 0;
    if (socketId) {
      tabs.add(socketId);
    }

    const prev = existingParticipant || (await db.getParticipantById(participantId));
    const wasReconnecting = prev?.connectionState === 'reconnecting';
    const now = Date.now();
    const [updated] = await Promise.all([
      db.updateParticipant(participantId, {
        connectionState: 'online',
        socketId: socketId || prev?.socketId || null,
        disconnectedAtMs: null,
        lastSeenAtMs: now
      }),
      db.updateRoom(prev.roomId, { lastActivityAtMs: now })
    ]);
    return {
      participant: updated,
      tabCount: tabs.size,
      cameBackOnline: wasReconnecting || wasEmpty
    };
  }

  async function markParticipantDisconnected(participantId, socketId) {
    const tabs = participantSockets.get(participantId);
    if (tabs && socketId) {
      tabs.delete(socketId);
    }
    // Multi-tab support: if another tab for this member is still open, keep them online!
    if (tabs && tabs.size > 0) {
      const remainingSocketId = [...tabs][tabs.size - 1];
      await db.updateParticipant(participantId, {
        socketId: remainingSocketId,
        lastSeenAtMs: Date.now()
      });
      return null;
    }

    participantSockets.delete(participantId);

    const participant = await db.getParticipantById(participantId);
    if (!participant || participant.connectionState === 'left') return null;

    const now = Date.now();
    const updated = await db.updateParticipant(participantId, {
      connectionState: 'reconnecting',
      socketId: null,
      playerState: 'idle',
      lastSeenAtMs: now,
      disconnectedAtMs: now
    });

    scheduleParticipantExpiry(updated, now);
    return updated;
  }

  async function leaveRoom(room, participant) {
    clearDisconnectTimer(participant.id);
    participantSockets.delete(participant.id);

    const now = Date.now();
    await db.updateParticipant(participant.id, {
      connectionState: 'left',
      socketId: null,
      playerState: 'idle',
      lastSeenAtMs: now,
      disconnectedAtMs: now
    });
    const sysMsg = await addSystemMessage(
      room,
      `${participant.displayName}${participant.role === 'host' ? ' (host)' : ''} left the room.`
    );
    const participants = await db.listActiveParticipants(room.id, reconnectGraceMs);
    return {
      participant: serializeParticipant({ ...participant, connectionState: 'left' }),
      participants: participants.map(serializeParticipant),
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

  async function playTrackOrResumeUnlocked(room, { queueItemId = null, startAtSec = null } = {}) {
    const latestRoom = await db.getRoomById(room.id);
    const now = Date.now();

    if (queueItemId) {
      const item = await db.getQueueItem(latestRoom.id, queueItemId);
      if (!item) {
        throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'That song is no longer in the queue.');
      }
      const startPos = startAtSec !== null ? Math.max(0, Number(startAtSec || 0)) : 0;
      const savedTempo = await db.getSongTempo(latestRoom.id, item.videoId);
      const bpm = savedTempo?.bpm || DEFAULT_GENRE_BPM[latestRoom.genre] || 120;
      const beatOffsetMs = savedTempo?.beatOffsetMs || 0;

      const updatedRoom = await db.updateRoom(latestRoom.id, {
        playbackStatus: 'playing',
        currentQueueItemId: item.id,
        currentVideoId: item.videoId,
        currentTitle: item.title,
        currentChannel: item.channelTitle,
        currentThumbnail: item.thumbnailUrl,
        currentDurationSec: item.durationSec,
        currentBpm: bpm,
        currentBeatOffsetMs: beatOffsetMs,
        playbackPositionSec: startPos,
        playbackUpdatedAtMs: now,
        playbackVersion: latestRoom.playbackVersion + 1,
        lastActivityAtMs: now
      });
      scheduleAutoAdvance(updatedRoom);
      return serializePlayback(updatedRoom, now);
    }

    if (latestRoom.currentVideoId) {
      let resumePos = Number(latestRoom.playbackPositionSec || 0);
      if (startAtSec !== null) {
        resumePos = Math.max(0, Number(startAtSec || 0));
      } else if (latestRoom.playbackStatus === 'ended') {
        resumePos = 0;
      } else if (latestRoom.playbackStatus === 'playing') {
        // Avoid pointless play-loop churn if already playing
        return serializePlayback(latestRoom, now);
      }
      if (latestRoom.currentDurationSec > 0) {
        resumePos = Math.min(latestRoom.currentDurationSec, resumePos);
      }

      const updatedRoom = await db.updateRoom(latestRoom.id, {
        playbackStatus: 'playing',
        playbackPositionSec: resumePos,
        playbackUpdatedAtMs: now,
        playbackVersion: latestRoom.playbackVersion + 1,
        lastActivityAtMs: now
      });
      scheduleAutoAdvance(updatedRoom);
      return serializePlayback(updatedRoom, now);
    }

    const queue = await db.listQueue(latestRoom.id);
    if (!queue.length) {
      throw new AppError(400, 'QUEUE_EMPTY', 'Add a song to the queue before pressing play.');
    }

    return playTrackOrResumeUnlocked(latestRoom, { queueItemId: queue[0].id, startAtSec: 0 });
  }

  async function playTrackOrResume(room, options = {}) {
    return withRoomLock(room.id, async () => {
      const cached = getCachedAction(room.id, options.clientActionId);
      if (cached) return cached;
      const result = await playTrackOrResumeUnlocked(room, options);
      rememberAction(room.id, options.clientActionId, result);
      return result;
    });
  }

  async function pausePlayback(room, { positionSec = null, clientActionId = null } = {}) {
    return withRoomLock(room.id, async () => {
      const cached = getCachedAction(room.id, clientActionId);
      if (cached) return cached;

      const latestRoom = await db.getRoomById(room.id);
      if (!latestRoom.currentVideoId) {
        return serializePlayback(latestRoom);
      }
      // Avoid duplicate pause flicker if already paused
      if (latestRoom.playbackStatus === 'paused') {
        return serializePlayback(latestRoom);
      }

      const now = Date.now();
      let pausedPos = Number(latestRoom.playbackPositionSec || 0);
      if (positionSec !== null && Number.isFinite(Number(positionSec))) {
        pausedPos = Math.max(0, Number(positionSec));
      } else if (latestRoom.playbackStatus === 'playing') {
        pausedPos += Math.max(0, (now - latestRoom.playbackUpdatedAtMs) / 1000);
      }
      if (latestRoom.currentDurationSec > 0) {
        pausedPos = Math.min(latestRoom.currentDurationSec, pausedPos);
      }

      clearAutoAdvance(latestRoom.id);
      const updatedRoom = await db.updateRoom(latestRoom.id, {
        playbackStatus: 'paused',
        playbackPositionSec: pausedPos,
        playbackUpdatedAtMs: now,
        playbackVersion: latestRoom.playbackVersion + 1,
        lastActivityAtMs: now
      });
      const result = serializePlayback(updatedRoom, now);
      rememberAction(room.id, clientActionId, result);
      return result;
    });
  }

  async function seekPlaybackUnlocked(room, positionSec) {
    const latestRoom = await db.getRoomById(room.id);
    if (!latestRoom.currentVideoId) {
      throw new AppError(400, 'NO_ACTIVE_SONG', 'There is no song loaded to seek.');
    }
    const target = Number(positionSec);
    if (!Number.isFinite(target) || target < 0) {
      throw new AppError(400, 'INVALID_SEEK', 'Invalid seek position.');
    }
    const clamped =
      latestRoom.currentDurationSec > 0
        ? Math.min(latestRoom.currentDurationSec, target)
        : target;
    const now = Date.now();

    const updatedRoom = await db.updateRoom(latestRoom.id, {
      playbackPositionSec: clamped,
      playbackUpdatedAtMs: now,
      playbackVersion: latestRoom.playbackVersion + 1,
      lastActivityAtMs: now
    });
    scheduleAutoAdvance(updatedRoom);
    return serializePlayback(updatedRoom, now);
  }

  async function seekPlayback(room, positionSec) {
    return withRoomLock(room.id, () => seekPlaybackUnlocked(room, positionSec));
  }

  async function advanceToNextSongUnlocked(
    roomId,
    { expectedVersion = null } = {}
  ) {
    const room = await db.getRoomById(roomId);
    if (!room) return null;
    if (expectedVersion !== null && room.playbackVersion !== expectedVersion) {
      return null;
    }

    let queue = await db.listQueue(roomId);
    let history = null;
    const currentIdx = room.currentQueueItemId
      ? queue.findIndex((item) => item.id === room.currentQueueItemId)
      : -1;

    // Requirement 4 & 5: remove the finished or skipped song from the queue
    // and add it to the room's 10 most recent Last Played entries.
    if (room.currentVideoId) {
      const finishedItem = currentIdx >= 0 ? queue[currentIdx] : null;
      const historyRows = await db.addPlayedHistory({
        id: generateId(),
        roomId: room.id,
        videoId: room.currentVideoId,
        title: room.currentTitle || finishedItem?.title || 'Untitled Track',
        channelTitle: room.currentChannel || finishedItem?.channelTitle || 'YouTube',
        thumbnailUrl: room.currentThumbnail || finishedItem?.thumbnailUrl || '',
        durationSec: room.currentDurationSec || finishedItem?.durationSec || 0,
        addedByName: finishedItem?.addedByName || 'Listener',
        playedAtMs: Date.now()
      });
      history = historyRows.map(serializeHistoryItem);

      if (finishedItem) {
        queue = await db.removeQueueItem(roomId, finishedItem.id);
      }
    }

    if (!queue.length) {
      clearAutoAdvance(roomId);
      const now = Date.now();
      const updated = await db.updateRoom(roomId, {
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
        playback: serializePlayback(updated, now),
        queue: [],
        history: history || (await db.listPlayedHistory(roomId, 10)).map(serializeHistoryItem)
      };
    }

    // Play the next song immediately after the current position in the main queue
    // (after removing the finished item, the next song slides into currentIdx; wrap to 0 if at end)
    const nextIdx =
      currentIdx >= 0 && currentIdx < queue.length ? currentIdx : 0;
    const playback = await playTrackOrResumeUnlocked(room, {
      queueItemId: queue[nextIdx].id,
      startAtSec: 0
    });
    return {
      playback,
      queue: queue.map(serializeQueueItem),
      history: history || (await db.listPlayedHistory(roomId, 10)).map(serializeHistoryItem)
    };
  }

  async function advanceToNextSong(roomId, options = {}) {
    return withRoomLock(roomId, () => advanceToNextSongUnlocked(roomId, options));
  }

  async function playPreviousSong(room) {
    return withRoomLock(room.id, async () => {
      const latestRoom = await db.getRoomById(room.id);
      const queue = await db.listQueue(latestRoom.id);
      if (!queue.length) {
        throw new AppError(400, 'QUEUE_EMPTY', 'The queue is empty.');
      }

      // Always pick strictly from the main queue:
      // - If multiple songs exist in queue, jump to the previous song (wrapping to the last song from index 0).
      // - If only 1 song is in the queue, restart it from 0:00.
      if (queue.length === 1) {
        if (latestRoom.currentQueueItemId === queue[0].id) {
          return seekPlaybackUnlocked(latestRoom, 0);
        }
        return playTrackOrResumeUnlocked(latestRoom, {
          queueItemId: queue[0].id,
          startAtSec: 0
        });
      }

      const currentIdx = latestRoom.currentQueueItemId
        ? queue.findIndex((item) => item.id === latestRoom.currentQueueItemId)
        : -1;
      const prevIdx =
        currentIdx > 0
          ? currentIdx - 1
          : queue.length - 1;
      return playTrackOrResumeUnlocked(latestRoom, {
        queueItemId: queue[prevIdx].id,
        startAtSec: 0
      });
    });
  }

  async function addTracksToQueue(
    room,
    addedByName,
    rawTracks,
    { playNow = false, clientActionId = null } = {}
  ) {
    return withRoomLock(room.id, async () => {
      const cached = getCachedAction(room.id, clientActionId);
      if (cached) return { ...cached, deduplicated: true };

      const latestRoom = await db.getRoomById(room.id);
      const list = Array.isArray(rawTracks) ? rawTracks : [rawTracks];
      const validated = list.map(validateVideoTrack).filter(Boolean);
      if (!validated.length) {
        throw new AppError(400, 'INVALID_TRACK', 'No valid YouTube videos were provided.');
      }

      const currentQueue = await db.listQueue(latestRoom.id);
      const maxQueueSize = 250;
      if (currentQueue.length + validated.length > maxQueueSize) {
        throw new AppError(
          400,
          'QUEUE_LIMIT_REACHED',
          `Queue limit reached (max ${maxQueueSize} songs per room).`
        );
      }

      // Guard against exact accidental duplicate submission when adding a single track
      // within 2.5 seconds of the same videoId being added to the tail of the queue.
      const now = Date.now();
      const filtered = validated.filter((track) => {
        if (validated.length > 1) return true;
        const recentDup = currentQueue.find(
          (item) => item.videoId === track.videoId && now - item.createdAtMs < 2500
        );
        return !recentDup;
      });

      if (!filtered.length) {
        const result = {
          queue: currentQueue.map(serializeQueueItem),
          playback: null,
          addedCount: 0,
          deduplicated: true,
          firstTitle: validated[0].title
        };
        rememberAction(room.id, clientActionId, result);
        return result;
      }

      const toInsert = filtered.map((track) => ({
        id: generateId(),
        ...track,
        addedByName: addedByName || 'Listener',
        createdAtMs: now
      }));

      const updatedQueue = await db.addQueueItems(latestRoom.id, toInsert);
      await db.updateRoom(latestRoom.id, { lastActivityAtMs: now });

      let playback = null;
      if (playNow || !latestRoom.currentVideoId) {
        playback = await playTrackOrResumeUnlocked(latestRoom, {
          queueItemId: toInsert[0].id,
          startAtSec: 0
        });
      }

      const result = {
        queue: updatedQueue.map(serializeQueueItem),
        playback,
        addedCount: toInsert.length,
        firstTitle: toInsert[0].title
      };
      rememberAction(room.id, clientActionId, result);
      return result;
    });
  }

  async function removeTrackFromQueue(room, queueItemId, removedByName = 'Someone') {
    return withRoomLock(room.id, async () => {
      pruneUndoEntries();
      const latestRoom = await db.getRoomById(room.id);
      const target = await db.getQueueItem(latestRoom.id, queueItemId);
      if (!target) {
        throw new AppError(404, 'QUEUE_ITEM_NOT_FOUND', 'That song was already removed.');
      }

      const wasCurrent = latestRoom.currentQueueItemId === queueItemId;
      const oldQueue = await db.listQueue(latestRoom.id);
      const oldIdx = oldQueue.findIndex((item) => item.id === queueItemId);
      const updatedQueue = await db.removeQueueItem(latestRoom.id, queueItemId);

      // Record undo token so anyone in the room can briefly undo the removal
      const undoToken = generateId();
      undoEntries.set(undoToken, {
        roomId: latestRoom.id,
        item: { ...target },
        position: Math.max(0, oldIdx),
        wasCurrent,
        removedByName,
        previousPositionSec: Number(latestRoom.playbackPositionSec || 0),
        previousStatus: latestRoom.playbackStatus,
        expiresAtMs: Date.now() + UNDO_TTL_MS
      });

      let playback = null;
      if (wasCurrent) {
        if (updatedQueue.length > 0) {
          const nextItem = updatedQueue[Math.min(oldIdx, updatedQueue.length - 1)];
          playback = await playTrackOrResumeUnlocked(latestRoom, {
            queueItemId: nextItem.id,
            startAtSec: 0
          });
        } else {
          clearAutoAdvance(latestRoom.id);
          const now = Date.now();
          const clearedRoom = await db.updateRoom(latestRoom.id, {
            playbackStatus: 'idle',
            currentQueueItemId: null,
            currentVideoId: null,
            currentTitle: null,
            currentChannel: null,
            currentThumbnail: null,
            currentDurationSec: 0,
            playbackPositionSec: 0,
            playbackUpdatedAtMs: now,
            playbackVersion: latestRoom.playbackVersion + 1,
            lastActivityAtMs: now
          });
          playback = serializePlayback(clearedRoom, now);
        }
      }

      return {
        queue: updatedQueue.map(serializeQueueItem),
        playback,
        removedItem: serializeQueueItem(target),
        undoToken,
        undoExpiresAtMs: Date.now() + UNDO_TTL_MS
      };
    });
  }

  async function undoRemoveTrack(room, undoToken) {
    return withRoomLock(room.id, async () => {
      pruneUndoEntries();
      const entry = undoEntries.get(undoToken);
      if (!entry || entry.roomId !== room.id) {
        throw new AppError(404, 'UNDO_EXPIRED', 'Undo is no longer available for that song.');
      }
      undoEntries.delete(undoToken);

      const latestRoom = await db.getRoomById(room.id);
      const updatedQueue = await db.insertQueueItemAt(
        latestRoom.id,
        {
          ...entry.item,
          createdAtMs: Date.now()
        },
        entry.position
      );

      let playback = null;
      if (entry.wasCurrent && !latestRoom.currentVideoId) {
        playback = await playTrackOrResumeUnlocked(latestRoom, {
          queueItemId: entry.item.id,
          startAtSec: entry.previousPositionSec || 0
        });
      }

      return {
        queue: updatedQueue.map(serializeQueueItem),
        playback,
        restoredItem: serializeQueueItem(entry.item)
      };
    });
  }

  async function reorderQueue(room, orderedIds) {
    return withRoomLock(room.id, async () => {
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
    });
  }

  async function clearQueue(room) {
    return withRoomLock(room.id, async () => {
      clearAutoAdvance(room.id);
      await db.clearQueue(room.id);
      const latestRoom = await db.getRoomById(room.id);
      const now = Date.now();
      const updatedRoom = await db.updateRoom(latestRoom.id, {
        playbackStatus: 'idle',
        currentQueueItemId: null,
        currentVideoId: null,
        currentTitle: null,
        currentChannel: null,
        currentThumbnail: null,
        currentDurationSec: 0,
        playbackPositionSec: 0,
        playbackUpdatedAtMs: now,
        playbackVersion: latestRoom.playbackVersion + 1,
        lastActivityAtMs: now
      });
      return {
        queue: [],
        playback: serializePlayback(updatedRoom, now)
      };
    });
  }

  async function changeGenre(room, participant, rawGenre) {
    return withRoomLock(room.id, async () => {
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
    });
  }

  async function changeSceneVariant(room, rawVariant) {
    const variant = String(rawVariant || '').trim().toLowerCase();
    if (!VALID_SCENE_VARIANTS.has(variant)) {
      throw new AppError(400, 'INVALID_SCENE', 'Invalid scene variant.');
    }
    await db.updateRoom(room.id, {
      sceneVariant: variant,
      lastActivityAtMs: Date.now()
    });
    return { sceneVariant: variant };
  }

  async function setSongTempo(room, rawBpm, rawOffsetMs = 0) {
    return withRoomLock(room.id, async () => {
      const latestRoom = await db.getRoomById(room.id);
      if (!latestRoom.currentVideoId) {
        throw new AppError(400, 'NO_ACTIVE_SONG', 'Play a song before setting tempo.');
      }
      const bpm = Math.max(40, Math.min(240, Math.round(Number(rawBpm) * 10) / 10));
      if (!Number.isFinite(bpm)) {
        throw new AppError(400, 'INVALID_TEMPO', 'BPM must be a number between 40 and 240.');
      }
      const beatOffsetMs = Math.max(0, Math.min(60000, Math.round(Number(rawOffsetMs || 0))));
      await db.setSongTempo(latestRoom.id, latestRoom.currentVideoId, bpm, beatOffsetMs);
      const updatedRoom = await db.updateRoom(latestRoom.id, {
        currentBpm: bpm,
        currentBeatOffsetMs: beatOffsetMs,
        playbackVersion: latestRoom.playbackVersion + 1,
        lastActivityAtMs: Date.now()
      });
      return serializePlayback(updatedRoom);
    });
  }

  async function addUserChatMessage(room, participant, rawBody, rawClientMessageId = null) {
    const body = sanitizeChatMessage(rawBody);
    if (!body) {
      throw new AppError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    }

    const clientMessageId =
      typeof rawClientMessageId === 'string' && rawClientMessageId.trim().length >= 4
        ? rawClientMessageId.trim().slice(0, 80)
        : null;
    const dedupKey = clientMessageId ? `chat:${participant.id}:${clientMessageId}` : null;
    if (dedupKey) {
      const cached = getCachedAction(room.id, dedupKey);
      if (cached) {
        return { message: cached, deduplicated: true };
      }
    }

    const now = Date.now();
    const [msg] = await Promise.all([
      db.addChatMessage({
        id: generateId(),
        roomId: room.id,
        participantId: participant.id,
        senderName: participant.displayName,
        senderRole: participant.role,
        type: 'user',
        body,
        genreAtSend: room.genre,
        createdAtMs: now
      }),
      db.updateRoom(room.id, { lastActivityAtMs: now })
    ]);
    const serialized = serializeMessage(msg);
    if (dedupKey) {
      rememberAction(room.id, dedupKey, serialized);
    }
    return { message: serialized, deduplicated: false };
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
    pruneUndoEntries();
  }

  function shutdownTimers() {
    for (const timer of autoAdvanceTimers.values()) {
      clearTimeout(timer);
    }
    autoAdvanceTimers.clear();
    for (const timer of disconnectTimers.values()) {
      clearTimeout(timer);
    }
    disconnectTimers.clear();
    participantSockets.clear();
  }

  return {
    setAutoAdvanceHandler,
    setParticipantExpiredHandler,
    createRoom,
    lookupRoomPublic,
    joinRoom,
    authenticateParticipant,
    requireHost,
    hasPermission,
    requirePermission,
    kickParticipant,
    updateParticipantPermissions,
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
    undoRemoveTrack,
    reorderQueue,
    clearQueue,
    changeGenre,
    changeSceneVariant,
    setSongTempo,
    addUserChatMessage,
    getExcludedVideoIdsForRecs,
    cleanupStaleRooms,
    shutdownTimers,
    expireOldParticipantsInRoom,
    scheduleParticipantExpiry,
    getReconnectGraceMs: () => reconnectGraceMs
  };
}
