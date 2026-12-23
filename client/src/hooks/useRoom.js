import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { createRoomSocket, emitWithAck, syncClockOffset } from '../services/socket.js';

function createActionId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useRoom({ inviteToken, session, onSessionInvalid, onToast }) {
  const socketRef = useRef(null);
  const onInvalidRef = useRef(onSessionInvalid);
  const onToastRef = useRef(onToast);
  const playbackVersionRef = useRef(0);

  onInvalidRef.current = onSessionInvalid;
  onToastRef.current = onToast;

  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [rttMs, setRttMs] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [room, setRoom] = useState(null);
  const [you, setYou] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [queue, setQueue] = useState([]);
  const [history, setHistory] = useState([]);
  const [playback, setPlayback] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reactions, setReactions] = useState([]);
  const [youtubeConfigured, setYoutubeConfigured] = useState(true);

  const [recommendations, setRecommendations] = useState([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState(null);

  const applyPlaybackIfNewer = useCallback((nextPlayback, force = false) => {
    if (!nextPlayback) return;
    const nextVersion = Number(nextPlayback.version || 0);
    if (!force && nextVersion > 0 && nextVersion < playbackVersionRef.current) {
      return;
    }
    playbackVersionRef.current = Math.max(playbackVersionRef.current, nextVersion);
    setPlayback(nextPlayback);
    if (nextPlayback.serverNowMs) {
      setServerOffsetMs(nextPlayback.serverNowMs - Date.now());
    }
  }, []);

  const applySnapshot = useCallback(
    (snapshot) => {
      setRoom(snapshot.room);
      setYou(snapshot.you);
      setParticipants(snapshot.participants || []);
      setQueue(snapshot.queue || []);
      setHistory(snapshot.history || []);
      applyPlaybackIfNewer(snapshot.playback || null, true);
      setMessages(snapshot.messages || []);
      setYoutubeConfigured(Boolean(snapshot.youtubeConfigured));
    },
    [applyPlaybackIfNewer]
  );

  const fetchRecommendations = useCallback(
    async (genreId, refresh = false) => {
      if (!session?.participantToken || session?.role !== 'host') return;
      setRecsLoading(true);
      setRecsError(null);
      try {
        const data = await api.getRecommendations(
          inviteToken,
          session.participantToken,
          genreId,
          refresh
        );
        setRecommendations(data.items || []);
      } catch (err) {
        setRecommendations([]);
        setRecsError({ code: err.code, message: err.message });
      } finally {
        setRecsLoading(false);
      }
    },
    [inviteToken, session?.participantToken, session?.role]
  );

  const emitAction = useCallback(async (eventName, payload = {}) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      onToastRef.current?.('Reconnecting to server. Please try again in a second.', 'error');
      return { ok: false };
    }
    const res = await emitWithAck(socket, eventName, payload);
    if (!res.ok && res.error?.message) {
      onToastRef.current?.(res.error.message, 'error');
    }
    return res;
  }, []);

  // Manage Socket.IO connection & real-time events
  useEffect(() => {
    if (!inviteToken || !session?.participantToken) return undefined;

    const socket = createRoomSocket();
    socketRef.current = socket;
    setConnectionStatus('connecting');
    let cancelled = false;
    let retryTimer = null;

    const handleJoin = async (attempt = 0) => {
      if (cancelled) return;
      const ack = await emitWithAck(
        socket,
        'join-room',
        {
          inviteToken,
          participantToken: session.participantToken
        },
        15000
      );
      if (cancelled) return;

      if (!ack.ok) {
        // Retry silently on transient timeout (e.g., cold server start or slow refresh)
        if (ack.error?.code === 'TIMEOUT' && attempt < 3 && socket.connected) {
          setConnectionStatus('reconnecting');
          retryTimer = setTimeout(() => handleJoin(attempt + 1), 1200 * (attempt + 1));
          return;
        }

        if (
          ack.error?.code === 'INVALID_SESSION' ||
          ack.error?.code === 'SESSION_EXPIRED' ||
          ack.error?.code === 'USER_KICKED' ||
          ack.error?.code === 'ROOM_NOT_FOUND'
        ) {
          // For USER_KICKED or ROOM_NOT_FOUND, notify immediately
          if (ack.error?.code === 'USER_KICKED' || ack.error?.code === 'ROOM_NOT_FOUND') {
            onInvalidRef.current?.(ack.error.message);
            return;
          }
          // For INVALID_SESSION (e.g. rotated token on fast refresh), let RoomPage auto-resume via clientId
          onInvalidRef.current?.('');
          return;
        }
        onToastRef.current?.(ack.error?.message || 'Failed to join room.', 'error');
        return;
      }

      if (ack.snapshot) {
        applySnapshot(ack.snapshot);
      }
      setConnectionStatus('online');

      const { offsetMs, rttMs: measuredRtt } = await syncClockOffset(socket);
      if (!cancelled) {
        setServerOffsetMs(offsetMs);
        setRttMs(measuredRtt);
      }
    };

    socket.on('connect', () => handleJoin(0));

    socket.on('disconnect', () => {
      setConnectionStatus('reconnecting');
    });

    socket.on('connect_error', () => {
      setConnectionStatus('reconnecting');
    });

    socket.on('room-state', (snapshot) => {
      applySnapshot(snapshot);
    });

    socket.on('user-joined', ({ participant }) => {
      if (!participant) return;
      setParticipants((prev) => {
        if (prev.some((p) => p.id === participant.id)) {
          return prev.map((p) => (p.id === participant.id ? participant : p));
        }
        return [...prev, participant];
      });
    });

    socket.on('user-left', ({ participant, participants: nextList }) => {
      if (Array.isArray(nextList)) {
        setParticipants(nextList);
      } else if (participant) {
        setParticipants((prev) => prev.filter((p) => p.id !== participant.id));
      }
      // If another tab for THIS same session clicked Leave, exit cleanly
      if (participant?.id && participant.id === session.participantId) {
        onInvalidRef.current?.('You left this room from another tab.');
      }
    });

    socket.on('participant-updated', ({ participant }) => {
      if (!participant) return;
      if (participant.id === session.participantId) {
        setYou(participant);
      }
      setParticipants((prev) => {
        if (prev.some((p) => p.id === participant.id)) {
          return prev.map((p) => (p.id === participant.id ? participant : p));
        }
        return [...prev, participant];
      });
    });

    socket.on('kicked', ({ message }) => {
      onInvalidRef.current?.(
        message || 'You were removed from this room by the host and cannot rejoin.'
      );
    });

    socket.on('history-updated', ({ history: nextHistory }) => {
      setHistory(nextHistory || []);
    });

    socket.on('scene-changed', ({ sceneVariant }) => {
      setRoom((prev) => (prev ? { ...prev, sceneVariant } : prev));
    });

    socket.on('playback-update', ({ playback: nextPlayback }) => {
      applyPlaybackIfNewer(nextPlayback);
    });

    socket.on('queue-updated', ({ queue: nextQueue }) => {
      setQueue(nextQueue || []);
    });

    socket.on('genre-changed', ({ genre }) => {
      setRoom((prev) => (prev ? { ...prev, genre } : prev));
    });

    socket.on('recommendations-updated', ({ genre, items, error }) => {
      setRecsLoading(false);
      if (error) {
        setRecommendations([]);
        setRecsError(error);
      } else {
        setRecsError(null);
        setRecommendations(items || []);
      }
      if (genre) {
        setRoom((prev) => (prev ? { ...prev, genre } : prev));
      }
    });

    socket.on('room-notice', (notice) => {
      if (!notice?.text) return;
      if (notice.kind === 'remove' && notice.undoToken) {
        onToastRef.current?.(notice.text, 'info', {
          durationMs: 10000,
          actionLabel: 'Undo',
          onAction: () => {
            emitAction('queue-undo-remove', { undoToken: notice.undoToken });
          }
        });
      } else {
        onToastRef.current?.(notice.text, 'info', { durationMs: 3200 });
      }
    });

    socket.on('reaction', (reaction) => {
      if (!reaction?.emoji) return;
      const item = {
        ...reaction,
        leftPct: 12 + Math.floor(Math.random() * 68)
      };
      setReactions((prev) => [...prev.slice(-10), item]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== item.id));
      }, 2500);
    });

    socket.on('chat-message', ({ message }) => {
      if (!message) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev.slice(-199), message];
      });
    });

    socket.on('room-error', (err) => {
      if (err?.message) {
        onToastRef.current?.(err.message, 'error');
      }
    });

    socket.connect();

    // Periodic clock drift refresh every 30s
    const syncTimer = setInterval(async () => {
      if (socket.connected) {
        const { offsetMs, rttMs: measuredRtt } = await syncClockOffset(socket);
        setServerOffsetMs(offsetMs);
        setRttMs(measuredRtt);
      }
    }, 30000);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(syncTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    inviteToken,
    session?.participantToken,
    session?.participantId,
    applySnapshot,
    applyPlaybackIfNewer,
    emitAction
  ]);

  const reportPlayerState = useCallback((state) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('player-state', { state });
    }
  }, []);

  const resyncClock = useCallback(async () => {
    if (socketRef.current?.connected) {
      const { offsetMs, rttMs: measuredRtt } = await syncClockOffset(socketRef.current);
      setServerOffsetMs(offsetMs);
      setRttMs(measuredRtt);
    }
  }, []);

  return {
    connectionStatus,
    rttMs,
    serverOffsetMs,
    room,
    you,
    participants,
    queue,
    history,
    playback,
    messages,
    reactions,
    youtubeConfigured,
    recommendations,
    recsLoading,
    recsError,
    fetchRecommendations,
    reportPlayerState,
    resyncClock,
    actions: {
      play: (queueItemId = null) =>
        emitAction('play-song', { queueItemId, clientActionId: createActionId() }),
      pause: (positionSec = null) =>
        emitAction('pause-song', { positionSec, clientActionId: createActionId() }),
      seek: (positionSec) => emitAction('seek-song', { positionSec }),
      next: () => emitAction('next-song'),
      prev: () => emitAction('prev-song'),
      songEnded: ({ videoId, version }) => emitAction('song-ended', { videoId, version }),
      addTrack: (track, playNow = false) =>
        emitAction('queue-add', { track, playNow, clientActionId: createActionId() }),
      addTracksBatch: (tracks, playNow = false) =>
        emitAction('queue-add-batch', { tracks, playNow, clientActionId: createActionId() }),
      removeTrack: (queueItemId) => emitAction('queue-remove', { queueItemId }),
      undoRemove: (undoToken) => emitAction('queue-undo-remove', { undoToken }),
      reorderQueue: (orderedIds) => emitAction('queue-reorder', { orderedIds }),
      clearQueue: () => emitAction('queue-clear'),
      kickParticipant: (participantId) => emitAction('kick-participant', { participantId }),
      updatePermissions: (participantId, permissions) =>
        emitAction('update-permissions', { participantId, permissions }),
      changeScene: (sceneVariant) => emitAction('scene-changed', { sceneVariant }),
      setTempo: (bpm, beatOffsetMs = 0) => emitAction('set-tempo', { bpm, beatOffsetMs }),
      changeGenre: (genre, refresh = false) => {
        setRecsLoading(true);
        return emitAction('genre-changed', { genre, refresh });
      },
      sendReaction: (emoji) => emitAction('reaction', { emoji }),
      sendMessage: (body) => emitAction('chat-message', { body }),
      leaveRoom: () => emitAction('leave-room')
    }
  };
}
