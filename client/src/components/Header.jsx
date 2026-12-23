import { Check, Copy, Link2, LogOut, Radio } from 'lucide-react';
import { useState } from 'react';
import { getGenreMeta } from '../constants/genres.js';

export function Header({
  room,
  connectionStatus,
  rttMs,
  onCopyCode,
  onCopyLink,
  onLeave
}) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const genreMeta = getGenreMeta(room?.genre);

  const handleCopyCode = async () => {
    const ok = await onCopyCode();
    if (ok !== false) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyLink = async () => {
    const ok = await onCopyLink();
    if (ok !== false) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const statusLabel =
    connectionStatus === 'online'
      ? rttMs > 0
        ? `Synced · ${rttMs}ms`
        : 'Synced'
      : connectionStatus === 'reconnecting'
        ? 'Reconnecting...'
        : 'Connecting...';

  return (
    <header className="room-header">
      <div className="header-left">
        <div className="brand-mark">
          <div className="brand-icon" aria-hidden="true">
            <Radio size={20} />
          </div>
          <span className="hide-sm">SyncSound</span>
        </div>

        <div className="room-title-group">
          <h1 className="room-title">{genreMeta.headerTitle || room?.name || 'Listening Party'}</h1>
          <div className="room-meta-row">
            <span className="genre-pill">{genreMeta.label}</span>
            {room?.name && <span className="hide-sm" style={{ opacity: 0.8 }}>{room.name}</span>}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                className={`status-dot ${
                  connectionStatus === 'online'
                    ? ''
                    : connectionStatus === 'reconnecting'
                      ? 'reconnecting'
                      : 'offline'
                }`}
              />
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div className="header-right">
        {room?.roomCode && (
          <button
            type="button"
            className="code-chip"
            onClick={handleCopyCode}
            title="Copy room code"
          >
            <span>{room.roomCode}</span>
            {copiedCode ? <Check size={14} /> : <Copy size={14} />}
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleCopyLink}
          title="Copy shareable invitation link"
        >
          {copiedLink ? <Check size={15} /> : <Link2 size={15} />}
          <span className="hide-sm">{copiedLink ? 'Link Copied' : 'Invite'}</span>
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onLeave}
          title="Leave room"
        >
          <LogOut size={15} />
          <span className="hide-sm">Leave</span>
        </button>
      </div>
    </header>
  );
}
