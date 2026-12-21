import { Loader2, Play, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { formatDuration } from '../constants/genres.js';
import { api } from '../services/api.js';
import { ApiNoticeBanner } from './ApiNoticeBanner.jsx';

export function SearchPanel({ inviteToken, participantToken, youtubeConfigured, onAddTrack }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(null);

  const handleSearch = async (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const data = await api.searchYouTube(inviteToken, participantToken, trimmed);
      setResults(data.items || []);
    } catch (err) {
      setResults([]);
      setError({ code: err.code, message: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {!youtubeConfigured && <ApiNoticeBanner />}

      <form className="search-form" onSubmit={handleSearch}>
        <input
          type="text"
          className="input"
          placeholder="Search songs, artists, albums, or music videos…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={120}
        />
        <button type="submit" className="btn btn-primary" disabled={loading || !query.trim()}>
          {loading ? <Loader2 size={16} className="spin" /> : <Search size={16} />}
          Search
        </button>
      </form>

      {error && error.code !== 'YOUTUBE_API_NOT_CONFIGURED' && (
        <div className="form-error">{error.message}</div>
      )}
      {error && error.code === 'YOUTUBE_API_NOT_CONFIGURED' && youtubeConfigured && (
        <ApiNoticeBanner message={error.message} />
      )}

      {!loading && searched && !error && results.length === 0 && (
        <div className="empty-state">No embeddable YouTube music results matched “{query}”.</div>
      )}

      {!searched && !loading && (
        <div className="empty-state">
          Search YouTube via the backend API and add songs straight to the shared queue.
        </div>
      )}

      {results.length > 0 && (
        <div className="track-list">
          {results.map((item) => (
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
                  title="Add to queue"
                >
                  <Plus size={14} /> Queue
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onAddTrack(item, true)}
                  title="Play immediately"
                >
                  <Play size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
