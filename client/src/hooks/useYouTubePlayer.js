import { useEffect, useRef, useState } from 'react';

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existing = document.getElementById('youtube-iframe-api');
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === 'function') previousReady();
      resolve(window.YT);
    };
    if (!existing) {
      const script = document.createElement('script');
      script.id = 'youtube-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

/**
 * Wraps the official YouTube IFrame Player API and keeps local playback closely
 * synchronized with the server-authoritative playback state.
 */
export function useYouTubePlayer({
  playback,
  serverOffsetMs,
  isHost,
  onSongEnded,
  onPlayerStateReport
}) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const currentVideoIdRef = useRef(null);
  const latestPlaybackRef = useRef(playback);
  const latestOffsetRef = useRef(serverOffsetMs);
  const isHostRef = useRef(isHost);
  const onEndedRef = useRef(onSongEnded);
  const onStateReportRef = useRef(onPlayerStateReport);
  const lastReportRef = useRef('');

  const [playerReady, setPlayerReady] = useState(false);
  const [localTimeSec, setLocalTimeSec] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [playerError, setPlayerError] = useState('');
  const [volume, setVolumeState] = useState(80);
  const [muted, setMutedState] = useState(false);

  latestPlaybackRef.current = playback;
  latestOffsetRef.current = serverOffsetMs;
  isHostRef.current = isHost;
  onEndedRef.current = onSongEnded;
  onStateReportRef.current = onPlayerStateReport;

  function computeExpectedTime(pb) {
    if (!pb || !pb.videoId) return 0;
    let pos = Number(pb.positionSec || 0);
    if (pb.status === 'playing' && pb.updatedAtMs > 0) {
      const estimatedServerNow = Date.now() + Number(latestOffsetRef.current || 0);
      pos += Math.max(0, (estimatedServerNow - pb.updatedAtMs) / 1000);
    }
    if (pb.durationSec > 0) {
      pos = Math.min(pb.durationSec, pos);
    }
    return Math.max(0, pos);
  }

  function reportState(state) {
    if (lastReportRef.current !== state) {
      lastReportRef.current = state;
      onStateReportRef.current?.(state);
    }
  }

  function applyAuthoritativeSync(forceSeek = false) {
    const player = playerRef.current;
    const pb = latestPlaybackRef.current;
    if (!player || !readyRef.current) return;

    if (!pb || !pb.videoId) {
      if (currentVideoIdRef.current) {
        currentVideoIdRef.current = null;
        try {
          player.stopVideo();
        } catch {
          // Ignore
        }
      }
      setLocalTimeSec(0);
      setPlayerError('');
      return;
    }

    const expectedTime = computeExpectedTime(pb);
    setLocalTimeSec(expectedTime);

    const videoChanged = currentVideoIdRef.current !== pb.videoId;
    if (videoChanged) {
      currentVideoIdRef.current = pb.videoId;
      setPlayerError('');
      setAutoplayBlocked(false);
      try {
        if (pb.status === 'playing') {
          player.loadVideoById({ videoId: pb.videoId, startSeconds: expectedTime });
        } else {
          player.cueVideoById({ videoId: pb.videoId, startSeconds: expectedTime });
        }
      } catch {
        // Ignore
      }
      return;
    }

    let currentTime = expectedTime;
    try {
      currentTime = Number(player.getCurrentTime() || 0);
    } catch {
      // Ignore
    }

    const drift = Math.abs(currentTime - expectedTime);
    const shouldSeek = forceSeek || drift > 1.8;

    if (pb.status === 'playing') {
      if (shouldSeek) {
        try {
          player.seekTo(expectedTime, true);
        } catch {
          // Ignore
        }
      }
      try {
        const state = player.getPlayerState();
        // 1 = PLAYING, 3 = BUFFERING
        if (state !== 1 && state !== 3) {
          player.playVideo();
        }
      } catch {
        // Ignore
      }
    } else if (pb.status === 'paused' || pb.status === 'ended') {
      try {
        const state = player.getPlayerState();
        if (state === 1 || state === 3) {
          player.pauseVideo();
        }
        if (forceSeek || drift > 1.5) {
          player.seekTo(expectedTime, true);
        }
      } catch {
        // Ignore
      }
    }
  }

  // Mount YouTube IFrame player into an imperative child element so React keeps
  // full ownership of containerRef (preventing detached visibility:hidden iframes).
  useEffect(() => {
    let cancelled = false;
    const hostEl = containerRef.current;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostEl) return;

        hostEl.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.style.width = '100%';
        mountEl.style.height = '100%';
        hostEl.appendChild(mountEl);

        playerRef.current = new YT.Player(mountEl, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin
          },
          events: {
            onReady: (event) => {
              readyRef.current = true;
              setPlayerReady(true);
              try {
                event.target.setVolume(volume);
              } catch {
                // Ignore
              }
              applyAuthoritativeSync(true);
            },
            onStateChange: (event) => {
              const code = event.data;
              // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              if (code === 3) {
                setIsBuffering(true);
                reportState('buffering');
              } else if (code === 1) {
                setIsBuffering(false);
                setAutoplayBlocked(false);
                setPlayerError('');
                reportState('playing');
              } else if (code === 2) {
                setIsBuffering(false);
                reportState('paused');
              } else if (code === 5) {
                setIsBuffering(false);
                reportState('ready');
              } else if (code === 0) {
                setIsBuffering(false);
                reportState('ready');
                if (isHostRef.current && latestPlaybackRef.current?.videoId) {
                  onEndedRef.current?.({
                    videoId: latestPlaybackRef.current.videoId,
                    version: latestPlaybackRef.current.version
                  });
                }
              }
            },
            onError: (event) => {
              setIsBuffering(false);
              reportState('error');
              const errMap = {
                2: 'Invalid YouTube video ID.',
                5: 'HTML5 player error while playing this video.',
                100: 'This video was deleted or marked private on YouTube.',
                101: 'The video owner disabled embedded playback on external sites.',
                150: 'The video owner disabled embedded playback on external sites.'
              };
              setPlayerError(errMap[event.data] || 'Unable to play this YouTube video.');
            }
          }
        });
      })
      .catch(() => {
        setPlayerError('Could not load the YouTube IFrame Player API.');
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      currentVideoIdRef.current = null;
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore
        }
      }
      playerRef.current = null;
      if (hostEl) {
        hostEl.innerHTML = '';
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync whenever authoritative playback snapshot changes
  useEffect(() => {
    applyAuthoritativeSync(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback?.version, playback?.videoId, playback?.status, serverOffsetMs]);

  // Smooth local progress clock + gentle drift guard + autoplay block detector
  useEffect(() => {
    const timer = setInterval(() => {
      const pb = latestPlaybackRef.current;
      if (!pb || !pb.videoId) {
        setLocalTimeSec(0);
        return;
      }

      const expected = computeExpectedTime(pb);
      setLocalTimeSec(expected);

      const player = playerRef.current;
      if (!player || !readyRef.current) return;

      if (pb.status === 'playing') {
        try {
          const state = player.getPlayerState();
          // Detect browser autoplay block if server says playing but player remains unstarted/cued/paused
          if (state === -1 || state === 5 || state === 2) {
            setAutoplayBlocked(true);
          } else if (state === 1) {
            setAutoplayBlocked(false);
            const actual = Number(player.getCurrentTime() || 0);
            if (Math.abs(actual - expected) > 2.4) {
              player.seekTo(expected, true);
            }
          }
        } catch {
          // Ignore
        }
      } else {
        setAutoplayBlocked(false);
      }
    }, 500);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resyncNow() {
    setAutoplayBlocked(false);
    applyAuthoritativeSync(true);
  }

  function unlockAndPlay() {
    setAutoplayBlocked(false);
    const player = playerRef.current;
    const pb = latestPlaybackRef.current;
    if (!player || !readyRef.current || !pb?.videoId) return;
    try {
      const expected = computeExpectedTime(pb);
      player.seekTo(expected, true);
      if (pb.status === 'playing') {
        player.playVideo();
      }
    } catch {
      // Ignore
    }
  }

  function setVolume(nextVal) {
    const clamped = Math.max(0, Math.min(100, Number(nextVal)));
    setVolumeState(clamped);
    if (clamped > 0 && muted) {
      setMutedState(false);
      try {
        playerRef.current?.unMute();
      } catch {
        // Ignore
      }
    }
    try {
      playerRef.current?.setVolume(clamped);
    } catch {
      // Ignore
    }
  }

  function toggleMute() {
    const nextMuted = !muted;
    setMutedState(nextMuted);
    try {
      if (nextMuted) playerRef.current?.mute();
      else playerRef.current?.unMute();
    } catch {
      // Ignore
    }
  }

  return {
    containerRef,
    playerReady,
    localTimeSec,
    isBuffering,
    autoplayBlocked,
    playerError,
    volume,
    muted,
    resyncNow,
    unlockAndPlay,
    setVolume,
    toggleMute
  };
}
