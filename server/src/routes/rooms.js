import express from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';

function getRequestOrigin(req) {
  const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  if (!host) return '';
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  return `${proto}://${host}`;
}

export function createRoomsRouter({ roomService, auth, io }) {
  const router = express.Router();

  const createLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 15,
    message: 'Too many room creation attempts. Please wait a minute.'
  });

  const lookupLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 40,
    message: 'Too many room lookup attempts. Please wait a minute.'
  });

  const joinLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 25,
    message: 'Too many join attempts. Please wait a minute.'
  });

  const chatLimiter = createRateLimiter({
    windowMs: 10 * 1000,
    max: 15,
    message: 'Sending messages too fast. Pause a moment.'
  });

  // Create a new room (creator automatically becomes host)
  router.post('/', createLimiter, async (req, res, next) => {
    try {
      const result = await roomService.createRoom({
        hostName: req.body?.displayName,
        roomName: req.body?.roomName,
        genre: req.body?.genre,
        clientId: req.body?.clientId,
        origin: getRequestOrigin(req)
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Public lookup by inviteToken or roomCode (no chat/queue/private data returned)
  router.get('/lookup/:identifier', lookupLimiter, async (req, res, next) => {
    try {
      const clientId = req.get('x-client-id') || req.query.clientId || '';
      const info = await roomService.lookupRoomPublic(req.params.identifier, clientId);
      res.json(info);
    } catch (err) {
      next(err);
    }
  });

  // Join (or seamlessly restore within 2-min window using browser clientId)
  router.post('/:inviteToken/join', joinLimiter, async (req, res, next) => {
    try {
      const existingToken =
        req.body?.existingParticipantToken || req.get('x-participant-token') || '';
      const result = await roomService.joinRoom({
        inviteToken: req.params.inviteToken,
        displayName: req.body?.displayName,
        clientId: req.body?.clientId || req.get('x-client-id') || '',
        existingParticipantToken: existingToken,
        origin: getRequestOrigin(req)
      });

      if (io) {
        if (result.restored) {
          io.to(result.room.inviteToken).emit('participant-updated', {
            participant: result.participant
          });
        } else {
          io.to(result.room.inviteToken).emit('user-joined', {
            participant: result.participant
          });
          if (result.systemMessage) {
            io.to(result.room.inviteToken).emit('chat-message', {
              message: result.systemMessage
            });
          }
        }
      }

      res.status(result.restored ? 200 : 201).json({
        room: result.room,
        participant: result.participant,
        participantToken: result.participantToken,
        restored: Boolean(result.restored)
      });
    } catch (err) {
      next(err);
    }
  });

  // Authenticated full room snapshot (used for initial load and reconnection)
  router.get('/:inviteToken/state', auth.requireParticipant(), async (req, res, next) => {
    try {
      const snapshot = await roomService.getRoomSnapshot(req.room.id, req.participant, {
        origin: getRequestOrigin(req),
        preloadedRoom: req.room
      });
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  // Authenticated REST chat endpoint (fallback when Socket.IO is slow/reconnecting)
  router.post(
    '/:inviteToken/chat',
    auth.requireParticipant(),
    chatLimiter,
    async (req, res, next) => {
      try {
        const result = await roomService.addUserChatMessage(
          req.room,
          req.participant,
          req.body?.body,
          req.body?.clientMessageId || null
        );
        if (io && !result.deduplicated) {
          io.to(req.room.inviteToken).emit('chat-message', { message: result.message });
        }
        res.status(result.deduplicated ? 200 : 201).json({
          ok: true,
          message: result.message,
          deduplicated: Boolean(result.deduplicated)
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Leave a room explicitly and free up a participant slot immediately
  router.post('/:inviteToken/leave', auth.requireParticipant(), async (req, res, next) => {
    try {
      const result = await roomService.leaveRoom(req.room, req.participant);
      if (io) {
        io.to(req.room.inviteToken).emit('user-left', {
          participant: result.participant,
          participants: result.participants,
          explicit: true
        });
        io.to(req.room.inviteToken).emit('chat-message', {
          message: result.systemMessage
        });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
