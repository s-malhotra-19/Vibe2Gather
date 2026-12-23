import { ArrowDown, ArrowUp, ListMusic, Play, Trash2 } from 'lucide-react';
import { formatDuration, formatTrackIndex, getGenreMeta } from '../constants/genres.js';

export function QueuePanel({
  genre,
  queue,
  currentQueueItemId,
  isHost,
  canPlayback,
  canManageQueue,
  onPlayItem,
  onRemoveItem,
  onReorder,
  onClear
}) {
  const genreMeta = getGenreMeta(genre);

  const moveItem = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= queue.length) return;
    const ids = queue.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    onReorder(ids);
  };

  return (
    <div className="queue-panel">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          marginBottom: 12,
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="queue-world-label">{genreMeta.queueLabel}</span>
          {queue.length > 0 && (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              {queue.length} {queue.length === 1 ? 'track' : 'tracks'}
            </span>
          )}
        </div>

        {isHost && queue.length > 0 && (
          <button type="button" className="btn btn-danger btn-sm" onClick={onClear}>
            <Trash2 size={14} /> Clear Queue
          </button>
        )}
      </div>

      {queue.length === 0 ? (
        <div className="empty-state">
          <ListMusic size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
          <div>The queue is empty.</div>
          <div style={{ marginTop: 4, fontSize: '0.8rem' }}>
            Finished and skipped songs move to Last Played automatically.
          </div>
        </div>
      ) : (
        <div className="track-list">
          {queue.map((item, idx) => {
            const isCurrent = item.id === currentQueueItemId;
            return (
              <div
                key={item.id}
                className={`track-row queue-item-enter ${isCurrent ? 'active' : ''}`}
                aria-current={isCurrent ? 'true' : undefined}
              >
                <span className="track-index">
                  {isCurrent ? '▶' : formatTrackIndex(idx, genreMeta.numeralStyle)}
                </span>
                <img src={item.thumbnailUrl} alt="" className="track-thumb" loading="lazy" />
                <div className="track-meta">
                  <div className="track-title" title={item.title}>
                    {item.title}
                  </div>
                  <div className="track-sub">
                    <span>{item.channelTitle}</span>
                    {item.durationSec > 0 && <span>· {formatDuration(item.durationSec)}</span>}
                    {item.addedByName && <span>· by {item.addedByName}</span>}
                  </div>
                </div>

                {(canPlayback || canManageQueue) && (
                  <div className="track-actions">
                    {canPlayback && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => onPlayItem(item.id)}
                        title="Play now"
                        aria-label={`Play ${item.title}`}
                      >
                        <Play size={15} />
                      </button>
                    )}
                    {canManageQueue && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          title="Move up"
                          aria-label="Move up"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === queue.length - 1}
                          title="Move down"
                          aria-label="Move down"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => onRemoveItem(item.id)}
                          title="Remove from queue"
                          aria-label={`Remove ${item.title}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
