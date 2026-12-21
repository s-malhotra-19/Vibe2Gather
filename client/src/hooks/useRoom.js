import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.js';
import { createRoomSocket, emitWithAck, syncClockOffset } from '../services/socket.js';

export function useRoom({ inviteToken, session, onSessionInvalid, onToast }) {
  const socketRef = useRef(null);
  const onInvalidRef = useRef(onSessionInvalid);
  const onToastRef = useRef(onToast);

  onInvalidRef.current = onSessionInvalid;
  onToastRef.current = onToast;

  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [rttMs, setRttMs] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [room, setRoom] = useState(null);
  const [you, setYou] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [queue, setQueue] = useState([]);
  const [playback, setPlayback] = useState(null);
  const [messages, setMessages] = useState([]);
  const [youtubeConfigured, setYoutubeConfigured] = useState(true);

  const [recommendations, setRecommendations] = useState([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState(null);

  const applySnapshot = useCallback((snapshot) => {
    setRoom(snapshot.room);
    setYou(snapshot.you);
    setParticipants(snapshot.participants || []);
    setQueue(snapshot.queue || []);
    setPlayback(snapshot.playback || null);
    setMessages(snapshot.messages || []);
    setYoutubeConfigured(Boolean(snapshot.youtubeConfigured));
    if (snapshot.playback?.serverNowMs) {
      setServerOffsetMs(snapshot.playback.serverNowMs - Date.now());
    }
  }, []);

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

  // Manage Socket.IO connection & real-time events
  useEffect(() => {
    if (!inviteToken || !session?.participantToken) return undefined;

    const socket = createRoomSocket();
    socketRef.current = socket;
    setConnectionStatus('connecting');

    const handleJoin = async () => {
      const ack = await emitWithAck(socket, 'join-room', {
        inviteToken,
        participantToken: session.participantToken
      });
      if (!ack.ok) {
        if (ack.error?.code === 'INVALID_SESSION' || ack.error?.code === 'ROOM_NOT_FOUND') {
          onInvalidRef.current?.(ack.error.message);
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
      setServerOffsetMs(offsetMs);
      setRttMs(measuredRtt);
    };

    socket.on('connect', handleJoin);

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
      setParticipants((prev) => {
        if (prev.some((p) => p.id === participant.id)) {
          return prev.map((p) => (p.id === participant.id ? participant : p));
        }
        return [...prev, participant];
      });
    });

    socket.on('user-left', ({ participant }) => {
      setParticipants((prev) => prev.filter((p) => p.id !== participant.id));
    });

    socket.on('participant-updated', ({ participant }) => {
      setParticipants((prev) => {
        if (prev.some((p) => p.id === participant.id)) {
          return prev.map((p) => (p.id === participant.id ? participant : p));
        }
        return [...prev, participant];
      });
    });

    socket.on('playback-update', ({ playback: nextPlayback }) => {
      setPlayback(nextPlayback);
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
      clearInterval(syncTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [inviteToken, session?.participantToken, applySnapshot]);

  // Helper to emit socket action with toast error reporting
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
    playback,
    messages,
    youtubeConfigured,
    recommendations,
    recsLoading,
    recsError,
    fetchRecommendations,
    reportPlayerState,
    resyncClock,
    actions: {
      play: (queueItemId = null) => emitAction('play-song', { queueItemId }),
      pause: (positionSec = null) => emitAction('pause-song', { positionSec }),
      seek: (positionSec) => emitAction('seek-song', { positionSec }),
      next: () => emitAction('next-song'),
      prev: () => emitAction('prev-song'),
      songEnded: ({ videoId, version }) => emitAction('song-ended', { videoId, version }),
      addTrack: (track, playNow = false) => emitAction('queue-add', { track, playNow }),
      addTracksBatch: (tracks, playNow = false) =>
        emitAction('queue-add-batch', { tracks, playNow }),
      removeTrack: (queueItemId) => emitAction('queue-remove', { queueItemId }),
      reorderQueue: (orderedIds) => emitAction('queue-reorder', { orderedIds }),
      clearQueue: () => emitAction('queue-clear'),
      changeGenre: (genre, refresh = false) => {
        setRecsLoading(true);
        return emitAction('genre-changed', { genre, refresh });
      },
      sendMessage: (body) => emitAction('chat-message', { body }),
      leaveRoom: () => emitAction('leave-room')
    }
  };
}
