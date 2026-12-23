import { Clock, RotateCcw } from 'lucide-react';
import { formatClockTime, formatDuration } from '../constants/genres.js';

export function HistoryPanel({ history = [], canAdd, onPlayAgain }) {
  if (!history.length) {
    return (
      <div className="empty-state">
        <Clock size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
        <div>No recently played songs yet.</div>
        <div style={{ marginTop: 4, fontSize: '0.8rem' }}>
          Finished and skipped songs appear here (last 10, newest first).
        </div>
      </div>
    );
  }

  return (
    <div className="track-list">
      {history.map((item) => (
        <div key={item.id} className="track-row history-row">
          <img src={item.thumbnailUrl} alt="" className="track-thumb" loading="lazy" />
          <div className="track-meta">
            <div className="track-title" title={item.title}>
              {item.title}
            </div>
            <div className="track-sub">
              <span>{item.channelTitle}</span>
              {item.durationSec > 0 && <span>· {formatDuration(item.durationSec)}</span>}
              <span>· {formatClockTime(item.playedAtMs)}</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAdd}
            title={canAdd ? 'Add back to queue' : 'Ask host for "Add songs" permission'}
            onClick={() =>
              onPlayAgain({
                videoId: item.videoId,
                title: item.title,
                channelTitle: item.channelTitle,
                thumbnailUrl: item.thumbnailUrl,
                durationSec: item.durationSec,
                source: 'search'
              })
            }
          >
            <RotateCcw size={13} />
            Play again
          </button>
        </div>
      ))}
    </div>
  );
}
