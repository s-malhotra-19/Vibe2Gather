import {
  Activity,
  Crown,
  Headphones,
  Lock,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { useRef, useState } from 'react';
import { formatDuration } from '../constants/genres.js';

export function PlaybackControls({
  playback,
  localTimeSec,
  isHost,
  canPlayback,
  canSkip,
  queueCount,
  volume,
  muted,
  onPlay,
  onPause,
  onSeek,
  onNext,
  onPrev,
  onVolumeChange,
  onToggleMute,
  onResync,
  onOpenLock,
  onSetTempo
}) {
  const [draggingSec, setDraggingSec] = useState(null);
  const tapsRef = useRef([]);
  const [tapBpm, setTapBpm] = useState(null);

  const durationSec = Number(playback?.durationSec || 0);
  const isPlaying = playback?.status === 'playing';
  const hasVideo = Boolean(playback?.videoId);
  const displayTime = draggingSec !== null ? draggingSec : localTimeSec;

  const commitSeek = (value) => {
    setDraggingSec(null);
    if (canPlayback && hasVideo) {
      onSeek(Number(value));
    }
  };

  // Host tap-tempo: calculates rolling average BPM + first-beat offset from player time
  const handleTapTempo = () => {
    if (!isHost || !hasVideo) return;
    const now = performance.now();
    const recent = tapsRef.current.filter((t) => now - t < 2600);
    recent.push(now);
    tapsRef.current = recent.slice(-8);

    if (recent.length >= 2) {
      const intervals = [];
      for (let i = 1; i < recent.length; i += 1) {
        intervals.push(recent[i] - recent[i - 1]);
      }
      const avgMs = intervals.reduce((sum, v) => sum + v, 0) / intervals.length;
      const computedBpm = Math.max(40, Math.min(240, Math.round((60000 / avgMs) * 10) / 10));
      setTapBpm(computedBpm);

      if (recent.length >= 4) {
        const beatOffsetMs = Math.round(((localTimeSec * 1000) % avgMs + avgMs) % avgMs);
        onSetTempo?.(computedBpm, beatOffsetMs);
      }
    }
  };

  return (
    <div className="controls-bar">
      <div className="now-playing-row">
        <div className="now-playing-info">
          <h2 className="now-playing-title">
            {hasVideo ? playback.title : 'Nothing playing yet'}
          </h2>
          <p className="now-playing-sub">
            {hasVideo
              ? `${playback.channelTitle} · ${isPlaying ? 'Playing live' : playback.status === 'paused' ? 'Paused' : 'Ended'}${
                  playback.bpm ? ` · ${Math.round(playback.bpm)} BPM` : ''
                }`
              : 'Synced YouTube IFrame playback'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {isHost ? (
            <span className="host-badge">
              <Crown size={13} /> Host
            </span>
          ) : (
            <span className="guest-badge">
              <Headphones size={13} /> {canPlayback || canSkip ? 'Shared' : 'Listener'}
            </span>
          )}
        </div>
      </div>

      <div className="scrubber-row">
        <span className="time-mono">{formatDuration(displayTime)}</span>
        <input
          type="range"
          className="range-slider"
          min={0}
          max={Math.max(1, durationSec)}
          step={1}
          value={Math.min(displayTime, Math.max(1, durationSec))}
          disabled={!canPlayback || !hasVideo || durationSec <= 0}
          aria-label="Playback position"
          onChange={(e) => setDraggingSec(Number(e.target.value))}
          onMouseUp={(e) => commitSeek(e.currentTarget.value)}
          onTouchEnd={(e) => commitSeek(e.currentTarget.value)}
          onKeyUp={(e) => commitSeek(e.currentTarget.value)}
        />
        <span className="time-mono" style={{ textAlign: 'right' }}>
          {formatDuration(durationSec)}
        </span>
      </div>

      <div className="transport-row">
        <div className="transport-buttons">
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onPrev}
            disabled={!canSkip || (!hasVideo && queueCount === 0)}
            title={canSkip ? 'Restart / previous song' : 'Need Skip permission'}
            aria-label="Restart song"
          >
            <SkipBack size={17} />
          </button>

          <button
            type="button"
            className="play-fab"
            onClick={() => (isPlaying ? onPause(localTimeSec) : onPlay(null))}
            disabled={!canPlayback || (!hasVideo && queueCount === 0)}
            title={
              !canPlayback
                ? 'Ask host for Play/Pause permission'
                : isPlaying
                  ? 'Pause for everyone'
                  : 'Play for everyone'
            }
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onNext}
            disabled={!canSkip || (!hasVideo && queueCount === 0)}
            title={canSkip ? 'Skip to next song' : 'Need Skip permission'}
            aria-label="Skip to next song"
          >
            <SkipForward size={17} />
          </button>

          {hasVideo && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onResync}
              title="Snap player back to room clock"
              aria-label="Resync player"
            >
              <RefreshCw size={14} />
              <span className="hide-sm">Sync</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpenLock}
            title="Lock screen (Pocket mode)"
            aria-label="Lock screen pocket mode"
          >
            <Lock size={14} />
            <span className="hide-sm">Lock</span>
          </button>

          {isHost && hasVideo && (
            <button
              type="button"
              className="btn btn-ghost btn-sm tap-tempo-btn"
              onClick={handleTapTempo}
              title="Tap 4+ times on the beat to sync visuals to this song's BPM"
              aria-label="Tap tempo"
            >
              <Activity size={14} />
              <span className="hide-sm">{tapBpm ? `${Math.round(tapBpm)} BPM` : 'Tap BPM'}</span>
            </button>
          )}
        </div>

        <div className="volume-group">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute local audio' : 'Mute local audio'}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <input
            type="range"
            className="range-slider"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Local volume"
            style={{ width: 92 }}
          />
        </div>
      </div>
    </div>
  );
}
