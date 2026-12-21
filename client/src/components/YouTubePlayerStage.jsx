import { AlertTriangle, Disc3, Loader2, Play, RefreshCw } from 'lucide-react';

export function YouTubePlayerStage({
  containerRef,
  playback,
  isHost,
  isBuffering,
  autoplayBlocked,
  playerError,
  onUnlockAndPlay,
  onResync
}) {
  const hasVideo = Boolean(playback?.videoId);

  return (
    <div className="player-frame-wrap">
      {/* Wrapper owned by React so YT.Player replacing its inner child never breaks visibility */}
      <div
        ref={containerRef}
        className="player-iframe-mount"
        style={{
          visibility: hasVideo ? 'visible' : 'hidden',
          pointerEvents: hasVideo ? 'auto' : 'none'
        }}
      />

      {!hasVideo && (
        <div className="player-empty">
          <div className="brand-icon" style={{ width: 64, height: 64, borderRadius: 20 }}>
            <Disc3 size={32} />
          </div>
          <h3>Ready to spin together</h3>
          <p>
            {isHost
              ? 'Search YouTube, import a public playlist, or pick a genre recommendation below to start the party.'
              : 'Waiting for the host to start playing a song. You will sync automatically the moment music begins.'}
          </p>
        </div>
      )}

      {hasVideo && isBuffering && !playerError && (
        <div className="player-buffering-badge">
          <Loader2 size={14} className="spin" />
          Buffering…
        </div>
      )}

      {hasVideo && playerError && (
        <div className="player-overlay">
          <AlertTriangle size={34} color="#fda4af" />
          <div style={{ maxWidth: 400 }}>
            <strong style={{ display: 'block', marginBottom: 4 }}>Playback issue</strong>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
              {playerError}
            </span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onResync}>
            <RefreshCw size={14} /> Retry sync
          </button>
        </div>
      )}

      {hasVideo && autoplayBlocked && !playerError && (
        <div className="player-overlay">
          <button type="button" className="btn btn-primary" onClick={onUnlockAndPlay}>
            <Play size={18} />
            Tap to Sync &amp; Listen
          </button>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', maxWidth: 340 }}>
            Your browser paused autoplay. Click once to join the live playback position.
          </span>
        </div>
      )}
    </div>
  );
}
