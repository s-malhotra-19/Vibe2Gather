import { Loader2, Play, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { formatDuration, GENRES, getGenreMeta } from '../constants/genres.js';
import { ApiNoticeBanner } from './ApiNoticeBanner.jsx';

export function GenreRecommendationsPanel({
  activeGenre,
  youtubeConfigured,
  recommendations,
  recsLoading,
  recsError,
  onSelectGenre,
  onRefreshRecs,
  onAddTrack
}) {
  const genreMeta = getGenreMeta(activeGenre);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 12,
          flexWrap: 'wrap'
        }}
      >
        <div>
          <strong style={{ fontSize: '0.94rem' }}>Room Vibe &amp; Chat Theme</strong>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Changing genre instantly updates the live chat theme for everyone in the room.
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRefreshRecs}
          disabled={recsLoading}
        >
          <RefreshCw size={14} className={recsLoading ? 'spin' : ''} />
          Refresh Picks
        </button>
      </div>

      <div className="genre-grid">
        {GENRES.map((genre) => {
          const isSelected = genre.id === activeGenre;
          return (
            <button
              key={genre.id}
              type="button"
              className={`genre-tile ${isSelected ? 'active' : ''}`}
              onClick={() => onSelectGenre(genre.id)}
            >
              <span className="genre-swatch" style={{ background: genre.swatch }} />
              <span className="genre-name">{genre.label}</span>
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12
        }}
      >
        <Sparkles size={16} style={{ color: 'var(--theme-accent)' }} />
        <strong style={{ fontSize: '0.92rem' }}>Top 5 {genreMeta.label} Picks</strong>
      </div>

      {!youtubeConfigured && <ApiNoticeBanner />}
      {recsError && recsError.code !== 'YOUTUBE_API_NOT_CONFIGURED' && (
        <div className="form-error">{recsError.message}</div>
      )}

      {recsLoading ? (
        <div className="empty-state">
          <Loader2 size={24} className="spin" style={{ marginBottom: 8 }} />
          <div>Fetching {genreMeta.label} recommendations…</div>
        </div>
      ) : recommendations.length === 0 ? (
        <div className="empty-state">
          {youtubeConfigured
            ? 'No recommendations loaded yet. Click a genre or press Refresh Picks.'
            : 'Live recommendations require YOUTUBE_API_KEY on the backend, while dynamic chat themes work immediately.'}
        </div>
      ) : (
        <div className="track-list">
          {recommendations.map((item) => (
            <div key={item.videoId} className="track-row">
              <img src={item.thumbnailUrl} alt="" className="track-thumb" loading="lazy" />
              <div className="track-meta">
                <div className="track-title" title={item.title}>
                  {item.title}
                </div>
                <div className="track-sub">
                  <span>{item.channelTitle}</span>
                  {item.durationSec > 0 && <span>· {formatDuration(item.durationSec)}</span>}
                </div>
              </div>
              <div className="track-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onAddTrack(item, false)}
                >
                  <Plus size={14} /> Queue
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onAddTrack(item, true)}
                  title="Play now"
                >
                  <Play size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p
        style={{
          margin: '12px 0 0',
          fontSize: '0.73rem',
          color: 'var(--text-muted)',
          lineHeight: 1.5
        }}
      >
        Recommendations are generated via curated genre query profiles against YouTube Data API v3,
        duration/embeddability filtering, and queue deduplication.
      </p>
    </div>
  );
}
