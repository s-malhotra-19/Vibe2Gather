export function extractParticipantToken(req) {
  const headerToken = req.get('x-participant-token');
  if (headerToken) return headerToken.trim();

  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export function createAuthMiddleware(roomService) {
  function requireParticipant() {
    return async (req, _res, next) => {
      try {
        const token = extractParticipantToken(req);
        const { room, participant } = await roomService.authenticateParticipant(
          req.params.inviteToken,
          token
        );
        req.room = room;
        req.participant = participant;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  function requireHost() {
    return async (req, _res, next) => {
      try {
        const token = extractParticipantToken(req);
        const { room, participant } = await roomService.authenticateParticipant(
          req.params.inviteToken,
          token
        );
        roomService.requireHost(participant);
        req.room = room;
        req.participant = participant;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  function requirePermission(permissionKey) {
    return async (req, _res, next) => {
      try {
        const token = extractParticipantToken(req);
        const { room, participant } = await roomService.authenticateParticipant(
          req.params.inviteToken,
          token
        );
        roomService.requirePermission(participant, permissionKey);
        req.room = room;
        req.participant = participant;
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  return {
    requireParticipant,
    requireHost,
    requirePermission
  };
}
