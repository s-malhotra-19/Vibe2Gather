import { MessageSquare, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatClockTime, getGenreMeta } from '../constants/genres.js';

export function ChatPanel({ genre, messages, reactions = [], youId, onSendMessage, onSendReaction }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const endRef = useRef(null);
  const genreMeta = getGenreMeta(genre);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    const clientMessageId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    setSending(true);
    setSendError('');
    setDraft('');
    const res = await onSendMessage(trimmed, clientMessageId);
    if (!res?.ok) {
      setDraft((current) => current || trimmed);
      setSendError(res?.error?.message || 'Message could not be sent. Please try again.');
    }
    setSending(false);
  };

  return (
    <section className="chat-panel" data-genre={genre} aria-label="Live party chat">
      <div className="chat-header">
        <div>
          <h2 className="chat-title">
            <MessageSquare size={17} style={{ color: 'var(--theme-accent)' }} />
            {genreMeta.chatTitle || 'Live Chat'}
          </h2>
          <div style={{ fontSize: '0.7rem', color: 'var(--theme-muted)', marginTop: 1 }}>
            {genreMeta.setting}
          </div>
        </div>
        <span className="chat-theme-tag">{genreMeta.label}</span>
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="chat-system">Say hello to start the party chat.</div>
        ) : (
          messages.map((msg) => {
            if (msg.type === 'system') {
              return (
                <div key={msg.id} className="chat-system">
                  {msg.body}
                </div>
              );
            }
            const isSelf = msg.participantId && msg.participantId === youId;
            return (
              <div key={msg.id} className={`chat-bubble-wrap chat-msg-enter ${isSelf ? 'self' : ''}`}>
                <div className="chat-sender-row">
                  <strong style={{ color: 'var(--theme-accent)', fontWeight: 600 }}>
                    {isSelf ? 'You' : msg.senderName}
                    {msg.senderRole === 'host' ? ' · Host' : ''}
                  </strong>
                  <span>{formatClockTime(msg.createdAtMs)}</span>
                </div>
                <div className="chat-bubble">{msg.body}</div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <div className="reaction-tray" aria-hidden="true">
        {reactions.map((r) => (
          <span key={r.id} className="reaction-float" style={{ left: `${r.leftPct}%` }}>
            <span>{r.emoji}</span>
            <span style={{ fontSize: '0.7rem', color: 'var(--theme-muted)' }}>{r.senderName}</span>
          </span>
        ))}
      </div>

      {onSendReaction && (
        <div className="reaction-bar" role="group" aria-label="Quick reactions">
          {genreMeta.reactions.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="reaction-btn"
              onClick={() => onSendReaction(emoji)}
              aria-label={`React with ${emoji}`}
              title={`Send ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {sendError && (
        <div
          role="alert"
          style={{
            padding: '6px 12px',
            fontSize: '0.75rem',
            color: '#fecaca',
            background: 'rgba(185, 28, 28, 0.25)',
            borderTop: '1px solid rgba(248, 113, 113, 0.3)'
          }}
        >
          {sendError}
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="chat-input"
          placeholder={genreMeta.inputPlaceholder || `Message the ${genreMeta.label.toLowerCase()} room…`}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (sendError) setSendError('');
          }}
          maxLength={500}
        />
        <button
          type="submit"
          className="chat-send-btn"
          disabled={!draft.trim() || sending}
          aria-label="Send message"
          title="Send message"
        >
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
