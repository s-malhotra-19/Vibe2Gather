import { AlertTriangle, Check, ListPlus, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import { formatDuration } from '../constants/genres.js';
import { api } from '../services/api.js';
import { ApiNoticeBanner } from './ApiNoticeBanner.jsx';

export function PlaylistImportPanel({
  inviteToken,
  participantToken,
  youtubeConfigured,
  onAddBatch
}) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [imported, setImported] = useState(null);
  const [added, setAdded] = useState(false);

  const handleImport = async (e) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setImported(null);
    setAdded(false);
    try {
      const data = await api.importPlaylist(inviteToken, participantToken, trimmed);
      setImported(data);
    } catch (err) {
      setError({ code: err.code, message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleAddAll = async () => {
    if (!imported?.items?.length) return;
    const res = await onAddBatch(imported.items, false);
    if (res?.ok) {
      setAdded(true);
    }
  };

  return (
    <div>
      {!youtubeConfigured && <ApiNoticeBanner />}

      <form className="search-form" onSubmit={handleImport}>
        <input
          type="text"
          className="input"
          placeholder="Paste a public YouTube playlist URL (youtube.com/playlist?list=...)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !url.trim()}>
          {loading ? <Loader2 size={16} className="spin" /> : <ListPlus size={16} />}
          Import Playlist
        </button>
      </form>

      {error && error.code !== 'YOUTUBE_API_NOT_CONFIGURED' && (
        <div className="form-error">{error.message}</div>
      )}
      {error && error.code === 'YOUTUBE_API_NOT_CONFIGURED' && youtubeConfigured && (
        <ApiNoticeBanner message={error.message} />
      )}

      {!imported && !loading && !error && (
        <div className="empty-state">
          Supports publicly accessible YouTube &amp; YouTube Music playlists with automatic
          pagination. Private, deleted, or non-embeddable videos are gracefully skipped.
        </div>
      )}

      {imported && (
        <div>
          <div className="playlist-summary">
            <div>
              <strong style={{ display: 'block', fontSize: '0.96rem' }}>
                {imported.playlistTitle}
              </strong>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                {imported.playableCount} playable · {imported.unavailableCount} skipped
                {imported.truncated ? ' · truncated at import limit' : ''}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleAddAll}
              disabled={!imported.items.length || added}
            >
              {added ? <Check size={14} /> : <Plus size={14} />}
              {added ? 'Added to Queue' : `Add All (${imported.playableCount})`}
            </button>
          </div>

          {imported.unavailableCount > 0 && (
            <div className="api-notice" style={{ marginBottom: 12 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                Skipped {imported.unavailableCount}{' '}
                {imported.unavailableCount === 1 ? 'video' : 'videos'} that were deleted, private,
                or unavailable for embedded playback.
              </div>
            </div>
          )}

          {imported.items.length === 0 ? (
            <div className="empty-state">
              This playlist contains no publicly playable videos.
            </div>
          ) : (
            <div className="track-list">
              {imported.items.map((item) => (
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
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onAddBatch([item], false)}
                  >
                    <Plus size={14} /> Queue
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
