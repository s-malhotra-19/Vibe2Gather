import { Crown, Users } from 'lucide-react';

export function ParticipantsPanel({ participants, maxParticipants, youId }) {
  return (
    <div className="card participants-card">
      <div className="panel-heading">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Users size={14} /> Listeners
        </span>
        <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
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
          const statusText = !isOnline
            ? p.role === 'host'
              ? 'Host reconnecting…'
              : 'Reconnecting…'
            : p.playerState === 'buffering'
              ? 'Buffering…'
              : p.playerState === 'playing'
                ? 'Listening'
                : 'Connected';

          return (
            <div key={p.id} className="participant-row">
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
                    {p.id === youId ? ' (you)' : ''}
                  </span>
                  {p.role === 'host' && (
                    <Crown size={13} color="#fcd34d" title="Room Host" style={{ flexShrink: 0 }} />
                  )}
                </div>
                <div className="participant-status">{statusText}</div>
              </div>
              <span
                className={`status-dot ${isOnline ? '' : 'reconnecting'}`}
                title={isOnline ? 'Online' : 'Reconnecting'}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
