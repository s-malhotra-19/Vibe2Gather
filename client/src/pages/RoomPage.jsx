import {
  AlertTriangle,
  ArrowLeft,
  Headphones,
  ListMusic,
  ListPlus,
  Loader2,
  MessageSquare,
  Radio,
  Search,
  Sparkles
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChatPanel } from '../components/ChatPanel.jsx';
import { GenreRecommendationsPanel } from '../components/GenreRecommendationsPanel.jsx';
import { Header } from '../components/Header.jsx';
import { ParticipantsPanel } from '../components/ParticipantsPanel.jsx';
import { PlaybackControls } from '../components/PlaybackControls.jsx';
import { PlaylistImportPanel } from '../components/PlaylistImportPanel.jsx';
import { QueuePanel } from '../components/QueuePanel.jsx';
import { SearchPanel } from '../components/SearchPanel.jsx';
import { ThemeScene } from '../components/ThemeScene.jsx';
import { ToastStack } from '../components/Toast.jsx';
import { YouTubePlayerStage } from '../components/YouTubePlayerStage.jsx';
import { getGenreMeta } from '../constants/genres.js';
import { useRoom } from '../hooks/useRoom.js';
import { useYouTubePlayer } from '../hooks/useYouTubePlayer.js';
import { api } from '../services/api.js';
import {
  clearRoomSession,
  loadRoomSession,
  loadSavedDisplayName,
  saveRoomSession
} from '../services/storage.js';

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  const el = document.createElement('textarea');
  el.value = text;
  document.body.appendChild(el);
  el.select();
  document.execCommand('copy');
  el.remove();
  return Promise.resolve();
}

export function RoomPage() {
  const { inviteToken } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(() => loadRoomSession(inviteToken));
  const [lookupInfo, setLookupInfo] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(!session);
  const [joinName, setJoinName] = useState(loadSavedDisplayName());
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  const [activeTab, setActiveTab] = useState('queue');
  const [mobilePane, setMobilePane] = useState('player');
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message, type = 'info', options = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = Number(options.durationMs || 3800);
    setToasts((prev) => [
      ...prev.slice(-3),
      {
        id,
        message,
        type,
        actionLabel: options.actionLabel || null,
        onAction: options.onAction || null
      }
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  const handleSessionInvalid = useCallback(
    (message) => {
      clearRoomSession(inviteToken);
      setSession(null);
      if (message) {
        setLookupError(message);
      }
    },
    [inviteToken]
  );

  // If no active session token in this browser, check room metadata & auto-resume if within 2 min
  useEffect(() => {
    if (session) return undefined;
    let cancelled = false;
    setLookupLoading(true);
    setLookupError('');

    api
      .lookupRoom(inviteToken)
      .then(async (info) => {
        if (cancelled) return;
        if (info.canResume && info.resumeName) {
          try {
            const resumed = await api.joinRoom(info.inviteToken, info.resumeName);
            const saved = {
              participantToken: resumed.participantToken,
              participantId: resumed.participant.id,
              role: resumed.participant.role,
              displayName: resumed.participant.displayName
            };
            saveRoomSession(resumed.room.inviteToken, saved);
            if (!cancelled) {
              setSession(saved);
              setLookupLoading(false);
            }
            return;
          } catch {
            // Fall through to normal join screen if resume fails
          }
        }
        setLookupInfo(info);
        setLookupLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setLookupError(err.message || 'This room could not be found.');
          setLookupLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [inviteToken, session]);

  const handleJoinViaInvite = async (e) => {
    e.preventDefault();
    const trimmed = joinName.trim();
    if (!trimmed) {
      setJoinError('Please enter your display name.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      const targetToken = lookupInfo?.inviteToken || inviteToken;
      const data = await api.joinRoom(targetToken, trimmed);
      const saved = {
        participantToken: data.participantToken,
        participantId: data.participant.id,
        role: data.participant.role,
        displayName: data.participant.displayName
      };
      saveRoomSession(targetToken, saved);
      setSession(saved);
      if (targetToken !== inviteToken) {
        navigate(`/room/${targetToken}`, { replace: true });
      }
    } catch (err) {
      setJoinError(err.message || 'Unable to join room.');
    } finally {
      setJoining(false);
    }
  };

  // Pre-room invite / error screen
  if (!session) {
    return (
      <main className="landing-shell" data-genre={lookupInfo?.genre || 'chill'}>
        <div className="landing-card" style={{ width: '100%', maxWidth: 440 }}>
          <div className="brand-mark" style={{ marginBottom: 20 }}>
            <div className="brand-icon">
              <Radio size={20} />
            </div>
            <span>SyncSound</span>
          </div>

          {lookupLoading ? (
            <div className="empty-state">
              <Loader2 size={26} className="spin" style={{ marginBottom: 10 }} />
              <div>Checking room availability…</div>
            </div>
          ) : lookupError ? (
            <div>
              <div className="form-error">
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>{lookupError}</span>
              </div>
              <Link to="/" className="btn btn-secondary btn-full">
                <ArrowLeft size={16} /> Back to Home
              </Link>
            </div>
          ) : (
            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: '1.35rem' }}>{lookupInfo?.name}</h2>
              <p
                style={{
                  margin: '0 0 18px',
                  color: 'var(--text-secondary)',
                  fontSize: '0.88rem'
                }}
              >
                Hosted by <strong>{lookupInfo?.hostName}</strong> ·{' '}
                {getGenreMeta(lookupInfo?.genre).label} vibe ·{' '}
                {lookupInfo?.participantCount}/{lookupInfo?.maxParticipants} listeners
              </p>

              {lookupInfo?.isFull ? (
                <div>
                  <div className="form-error">
                    This listening room has reached its 5-participant limit. Wait for someone to
                    leave or start a new room.
                  </div>
                  <Link to="/" className="btn btn-secondary btn-full">
                    <ArrowLeft size={16} /> Create Your Own Room
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleJoinViaInvite}>
                  {joinError && <div className="form-error">{joinError}</div>}
                  <div className="field">
                    <label htmlFor="invite-display-name">Enter Your Display Name</label>
                    <input
                      id="invite-display-name"
                      className="input"
                      placeholder="e.g. Jordan"
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      maxLength={28}
                      autoFocus
                    />
                  </div>
                  <button type="submit" className="btn btn-primary btn-full" disabled={joining}>
                    {joining ? <Loader2 size={17} className="spin" /> : <Headphones size={17} />}
                    Join Listening Party
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <ActiveRoomView
      inviteToken={inviteToken}
      session={session}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      mobilePane={mobilePane}
      setMobilePane={setMobilePane}
      toasts={toasts}
      addToast={addToast}
      dismissToast={dismissToast}
      onSessionInvalid={handleSessionInvalid}
      onLeft={() => {
        clearRoomSession(inviteToken);
        navigate('/');
      }}
    />
  );
}

function ActiveRoomView({
  inviteToken,
  session,
  activeTab,
  setActiveTab,
  mobilePane,
  setMobilePane,
  toasts,
  addToast,
  dismissToast,
  onSessionInvalid,
  onLeft
}) {
  const {
    connectionStatus,
    rttMs,
    serverOffsetMs,
    room,
    you,
    participants,
    queue,
    playback,
    messages,
    reactions,
    youtubeConfigured,
    recommendations,
    recsLoading,
    recsError,
    fetchRecommendations,
    reportPlayerState,
    resyncClock,
    actions
  } = useRoom({
    inviteToken,
    session,
    onSessionInvalid,
    onToast: addToast
  });

  const isHost = (you?.role || session.role) === 'host';
  const activeGenre = room?.genre || 'chill';

  const player = useYouTubePlayer({
    playback,
    serverOffsetMs,
    isHost,
    onSongEnded: (info) => actions.songEnded(info),
    onPlayerStateReport: reportPlayerState
  });

  // Load initial recommendations once when host opens the Genres tab
  useEffect(() => {
    if (
      isHost &&
      activeTab === 'genres' &&
      youtubeConfigured &&
      !recsLoading &&
      recommendations.length === 0 &&
      !recsError
    ) {
      fetchRecommendations(activeGenre, false);
    }
  }, [
    isHost,
    activeTab,
    activeGenre,
    youtubeConfigured,
    recsLoading,
    recommendations.length,
    recsError,
    fetchRecommendations
  ]);

  const handleCopyCode = () => {
    if (!room?.roomCode) return;
    copyText(room.roomCode);
    addToast(`Copied room code ${room.roomCode}`, 'success');
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/room/${inviteToken}`;
    copyText(url);
    addToast('Invitation link copied to clipboard', 'success');
  };

  const handleLeave = async () => {
    await actions.leaveRoom();
    onLeft();
  };

  const handleAddTrack = async (track, playNow = false) => {
    return actions.addTrack(track, playNow);
  };

  const handleAddBatch = async (tracks, playNow = false) => {
    return actions.addTracksBatch(tracks, playNow);
  };

  const handleResync = async () => {
    await resyncClock();
    player.resyncNow();
    addToast('Player synced to room clock', 'info');
  };

  const handleSelectGenre = async (nextGenre) => {
    const res = await actions.changeGenre(nextGenre, false);
    if (res?.ok) {
      addToast(`Switched room theme to ${getGenreMeta(nextGenre).label}`, 'success');
    }
  };

  return (
    <div className="room-shell" data-genre={activeGenre}>
      {/* Alive, slow theme background scene (includes exclusive bottom clouds for Romantic) */}
      <ThemeScene genre={activeGenre} />

      <Header
        room={room}
        connectionStatus={connectionStatus}
        rttMs={rttMs}
        onCopyCode={handleCopyCode}
        onCopyLink={handleCopyLink}
        onLeave={handleLeave}
      />

      <div className="mobile-pane-switcher">
        <button
          type="button"
          className={`tab-btn ${mobilePane === 'player' ? 'active' : ''}`}
          onClick={() => setMobilePane('player')}
          style={{ flex: 1, justifyContent: 'center' }}
        >
          <ListMusic size={15} /> Player &amp; Queue
        </button>
        <button
          type="button"
          className={`tab-btn ${mobilePane === 'chat' ? 'active' : ''}`}
          onClick={() => setMobilePane('chat')}
          style={{ flex: 1, justifyContent: 'center' }}
        >
          <MessageSquare size={15} /> Chat ({participants.length})
        </button>
      </div>

      <main className="room-main">
        <div className={`stage-col ${mobilePane === 'chat' ? 'mobile-hidden' : ''}`}>
          <section className="player-card">
            <YouTubePlayerStage
              containerRef={player.containerRef}
              playback={playback}
              isHost={isHost}
              isBuffering={player.isBuffering}
              autoplayBlocked={player.autoplayBlocked}
              playerError={player.playerError}
              onUnlockAndPlay={player.unlockAndPlay}
              onResync={handleResync}
            />
            <PlaybackControls
              playback={playback}
              localTimeSec={player.localTimeSec}
              isHost={isHost}
              queueCount={queue.length}
              volume={player.volume}
              muted={player.muted}
              onPlay={actions.play}
              onPause={actions.pause}
              onSeek={actions.seek}
              onNext={actions.next}
              onPrev={actions.prev}
              onVolumeChange={player.setVolume}
              onToggleMute={player.toggleMute}
              onResync={handleResync}
            />
          </section>

          <div className="queue-shell">
            {activeGenre === 'romantic' && (
              <div
                className={`romantic-vinyl hide-sm ${playback?.status === 'playing' ? '' : 'paused'}`}
                aria-hidden="true"
              />
            )}
            <section className="card queue-card" style={{ flex: 1, minWidth: 0 }}>
            <div className="tabs-bar" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'queue'}
                className={`tab-btn ${activeTab === 'queue' ? 'active' : ''}`}
                onClick={() => setActiveTab('queue')}
              >
                <ListMusic size={15} />
                Queue
                <span className="tab-count">{queue.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'search'}
                className={`tab-btn ${activeTab === 'search' ? 'active' : ''}`}
                onClick={() => setActiveTab('search')}
              >
                <Search size={15} /> Search
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'import'}
                className={`tab-btn ${activeTab === 'import' ? 'active' : ''}`}
                onClick={() => setActiveTab('import')}
              >
                <ListPlus size={15} /> Import Playlist
              </button>

              {isHost && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'genres'}
                  className={`tab-btn ${activeTab === 'genres' ? 'active' : ''}`}
                  onClick={() => setActiveTab('genres')}
                >
                  <Sparkles size={15} /> Genres &amp; Picks
                </button>
              )}
            </div>

            <div className="tab-body">
              {activeTab === 'queue' && (
                <QueuePanel
                  genre={activeGenre}
                  queue={queue}
                  currentQueueItemId={playback?.currentQueueItemId}
                  isHost={isHost}
                  onPlayItem={(id) => actions.play(id)}
                  onRemoveItem={(id) => actions.removeTrack(id)}
                  onReorder={(ids) => actions.reorderQueue(ids)}
                  onClear={() => actions.clearQueue()}
                />
              )}

              {activeTab === 'search' && (
                <SearchPanel
                  inviteToken={inviteToken}
                  participantToken={session.participantToken}
                  youtubeConfigured={youtubeConfigured}
                  onAddTrack={handleAddTrack}
                />
              )}

              {activeTab === 'import' && (
                <PlaylistImportPanel
                  inviteToken={inviteToken}
                  participantToken={session.participantToken}
                  youtubeConfigured={youtubeConfigured}
                  onAddBatch={handleAddBatch}
                />
              )}

              {isHost && activeTab === 'genres' && (
                <GenreRecommendationsPanel
                  activeGenre={activeGenre}
                  youtubeConfigured={youtubeConfigured}
                  recommendations={recommendations}
                  recsLoading={recsLoading}
                  recsError={recsError}
                  onSelectGenre={handleSelectGenre}
                  onRefreshRecs={() => fetchRecommendations(activeGenre, true)}
                  onAddTrack={handleAddTrack}
                />
              )}
            </div>
          </section>
          </div>
        </div>

        <aside className={`sidebar-col ${mobilePane === 'player' ? 'mobile-hidden' : ''}`}>
          <ParticipantsPanel
            participants={participants}
            maxParticipants={room?.maxParticipants || 5}
            youId={you?.id || session.participantId}
          />
          <ChatPanel
            genre={activeGenre}
            messages={messages}
            reactions={reactions}
            youId={you?.id || session.participantId}
            onSendMessage={actions.sendMessage}
            onSendReaction={actions.sendReaction}
          />
        </aside>
      </main>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
