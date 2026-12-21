import express from 'express';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createRoomsRouter({ roomService, auth, io }) {
  const router = express.Router();

  const createLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 15,
    message: 'Too many room creation attempts. Please wait a minute.'
  });

  const lookupLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 30,
    message: 'Too many room lookup attempts. Please wait a minute.'
  });

  const joinLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
    message: 'Too many join attempts. Please wait a minute.'
  });

  // Create a new room (creator automatically becomes host)
  router.post('/', createLimiter, async (req, res, next) => {
    try {
      const result = await roomService.createRoom({
        hostName: req.body?.displayName,
        roomName: req.body?.roomName,
        genre: req.body?.genre
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Public lookup by inviteToken or roomCode (no chat/queue/private data returned)
  router.get('/lookup/:identifier', lookupLimiter, async (req, res, next) => {
    try {
      const info = await roomService.lookupRoomPublic(req.params.identifier);
      res.json(info);
    } catch (err) {
      next(err);
    }
  });

  // Join a room using its inviteToken (or roomCode) and display name
  router.post('/:inviteToken/join', joinLimiter, async (req, res, next) => {
    try {
      const result = await roomService.joinRoom({
        inviteToken: req.params.inviteToken,
        displayName: req.body?.displayName
      });

      if (io) {
        io.to(result.room.inviteToken).emit('user-joined', {
          participant: result.participant
        });
        io.to(result.room.inviteToken).emit('chat-message', {
          message: result.systemMessage
        });
      }

      res.status(201).json({
        room: result.room,
        participant: result.participant,
        participantToken: result.participantToken
      });
    } catch (err) {
      next(err);
    }
  });

  // Authenticated full room snapshot (used for initial load and reconnection)
  router.get('/:inviteToken/state', auth.requireParticipant(), async (req, res, next) => {
    try {
      const snapshot = await roomService.getRoomSnapshot(req.room.id, req.participant);
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  // Leave a room explicitly and free up a participant slot
  router.post('/:inviteToken/leave', auth.requireParticipant(), async (req, res, next) => {
    try {
      const result = await roomService.leaveRoom(req.room, req.participant);
      if (io) {
        io.to(req.room.inviteToken).emit('user-left', {
          participant: result.participant,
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
