import { Crown, Shield, UserX, Users } from 'lucide-react';
import { useState } from 'react';

const PERM_META = [
  { key: 'playback', label: 'Play', title: 'Play, pause & seek' },
  { key: 'skip', label: 'Skip', title: 'Skip / restart songs' },
  { key: 'add', label: 'Add', title: 'Search, import & add songs' },
  { key: 'manageQueue', label: 'Edit', title: 'Remove & reorder queue' }
];

export function ParticipantsPanel({
  participants,
  maxParticipants,
  youId,
  isHost,
  onTogglePermission,
  onKickParticipant
}) {
  const [confirmKickId, setConfirmKickId] = useState(null);

  return (
    <div className="card participants-card">
      <div className="panel-heading">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Users size={14} /> Listeners
        </span>
        <span style={{ fontFamily: 'var(--font-mono)' }}>
          {participants.length}/{maxParticipants || 5}
        </span>
      </div>

      <div className="participants-list">
        {participants.map((p) => {
          const initials = (p.displayName || '?')
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() || '')
            .join('');
          const isOnline = p.connectionState === 'online';
          const isSelf = p.id === youId;
          const isMemberHost = p.role === 'host';
          const perms = p.permissions || {};
          const confirming = confirmKickId === p.id;

          const statusText = !isOnline
            ? isMemberHost
              ? 'Host reconnecting…'
              : 'Reconnecting…'
            : p.playerState === 'buffering'
              ? 'Buffering…'
              : p.playerState === 'playing'
                ? 'Listening'
                : 'Connected';

          return (
            <div key={p.id} className="participant-card-item">
              <div className="participant-row">
                <div
                  className="avatar"
                  style={{
                    background: p.avatarColor || '#7dd3fc',
                    opacity: isOnline ? 1 : 0.5
                  }}
                >
                  {initials}
                </div>
                <div className="participant-info">
                  <div className="participant-name">
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {p.displayName}
                      {isSelf ? ' (you)' : ''}
                    </span>
                    {isMemberHost && (
                      <Crown size={13} color="#fcd34d" title="Room Host" style={{ flexShrink: 0 }} />
                    )}
                  </div>
                  <div className="participant-status">{statusText}</div>
                </div>

                <span
                  className={`status-dot ${isOnline ? '' : 'reconnecting'}`}
                  title={isOnline ? 'Online' : 'Reconnecting'}
                />

                {isHost && !isMemberHost && !isSelf && (
                  confirming ? (
                    <div className="kick-confirm-group">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        onClick={() => {
                          setConfirmKickId(null);
                          onKickParticipant?.(p.id);
                        }}
                      >
                        Kick
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 7px', fontSize: '0.72rem' }}
                        onClick={() => setConfirmKickId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon kick-trigger"
                      title={`Remove ${p.displayName} from room`}
                      aria-label={`Kick ${p.displayName}`}
                      onClick={() => setConfirmKickId(p.id)}
                    >
                      <UserX size={15} />
                    </button>
                  )
                )}
              </div>

              {/* Host sees live permission toggles per guest; guests see their active badges */}
              {!isMemberHost && isHost && (
                <div className="perm-chip-row" role="group" aria-label={`Permissions for ${p.displayName}`}>
                  <Shield size={11} style={{ opacity: 0.65, marginRight: 2 }} />
                  {PERM_META.map((perm) => {
                    const granted = Boolean(perms[perm.key]);
                    return (
                      <button
                        key={perm.key}
                        type="button"
                        className={`perm-chip ${granted ? 'active' : ''}`}
                        title={perm.title}
                        aria-pressed={granted}
                        onClick={() =>
                          onTogglePermission?.(p.id, { [perm.key]: !granted })
                        }
                      >
                        {perm.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {!isMemberHost && !isHost && isSelf && (
                <div className="perm-summary-row">
                  {PERM_META.filter((perm) => perms[perm.key]).length === 0 ? (
                    <span>Chat only</span>
                  ) : (
                    PERM_META.filter((perm) => perms[perm.key]).map((perm) => (
                      <span key={perm.key} className="perm-badge">
                        {perm.label}
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
