import {
  Crown,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react';
import { useState } from 'react';
import { formatDuration } from '../constants/genres.js';

export function PlaybackControls({
  playback,
  localTimeSec,
  isHost,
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
  onResync
}) {
  const [draggingSec, setDraggingSec] = useState(null);
  const durationSec = Number(playback?.durationSec || 0);
  const isPlaying = playback?.status === 'playing';
  const hasVideo = Boolean(playback?.videoId);
  const displayTime = draggingSec !== null ? draggingSec : localTimeSec;

  const commitSeek = (value) => {
    setDraggingSec(null);
    if (hasVideo) {
      onSeek(Number(value));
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
              ? `${playback.channelTitle} · ${isPlaying ? 'Playing live' : playback.status === 'paused' ? 'Paused' : 'Ended'}`
              : 'Synced YouTube IFrame playback'}
          </p>
        </div>

        {isHost ? (
          <span className="host-badge">
            <Crown size={13} /> Host
          </span>
        ) : (
          <span className="guest-badge">
            <Users size={13} /> Shared Controls
          </span>
        )}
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
          disabled={!hasVideo || durationSec <= 0}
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
            disabled={!hasVideo && queueCount === 0}
            title="Previous song"
            aria-label="Previous song"
          >
            <SkipBack size={17} />
          </button>

          <button
            type="button"
            className="play-fab"
            onClick={() => (isPlaying ? onPause(localTimeSec) : onPlay(null))}
            disabled={!hasVideo && queueCount === 0}
            title={isPlaying ? 'Pause for everyone' : 'Play for everyone'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onNext}
            disabled={queueCount === 0}
            title="Next song"
            aria-label="Next song"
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
