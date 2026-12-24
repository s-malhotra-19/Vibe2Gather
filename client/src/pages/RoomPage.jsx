import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Headphones,
  ListMusic,
  ListPlus,
  Loader2,
  MessageSquare,
  Radio,
  Search,
  Sparkles
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChatPanel } from '../components/ChatPanel.jsx';
import { GenreRecommendationsPanel } from '../components/GenreRecommendationsPanel.jsx';
import { Header } from '../components/Header.jsx';
import { HistoryPanel } from '../components/HistoryPanel.jsx';
import { LockScreenOverlay } from '../components/LockScreenOverlay.jsx';
import { ParticipantsPanel } from '../components/ParticipantsPanel.jsx';
import { PlaybackControls } from '../components/PlaybackControls.jsx';
import { PlaylistImportPanel } from '../components/PlaylistImportPanel.jsx';
import { QueuePanel } from '../components/QueuePanel.jsx';
import { SearchPanel } from '../components/SearchPanel.jsx';
import { ThemeScene } from '../components/ThemeScene.jsx';
import { ToastStack } from '../components/Toast.jsx';
import { YouTubePlayerStage } from '../components/YouTubePlayerStage.jsx';
import { getGenreMeta } from '../constants/genres.js';
import { useBeatSync } from '../hooks/useBeatSync.js';
import { useRoom } from '../hooks/useRoom.js';
import { useYouTubePlayer } from '../hooks/useYouTubePlayer.js';
import { api } from '../services/api.js';
import {
  clearRoomSession,
  loadRoomSession,
  loadSavedDisplayName,
  saveRoomSession
} from '../services/storage.js';

const ROMANTIC_SCENES = [
  { id: 'rose-moon', label: 'Rose Moon' },
  { id: 'paris-rain', label: 'Paris Rain' },
  { id: 'lantern-sky', label: 'Lantern Sky' },
  { id: 'beach-bonfire', label: 'Beach Bonfire' }
];

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy (mobile / HTTP / in-app webviews)
    }
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    el.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    el.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function RoomPage() {
  const { inviteToken } = useParams();
  return <RoomPageInner key={inviteToken} inviteToken={inviteToken} />;
}

function RoomPageInner({ inviteToken }) {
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

  // Keep session synchronized across tabs of the same browser so token rotation
  // never causes a ping-pong disconnect loop between open tabs.
  useEffect(() => {
    const key = `syncsound_session_${inviteToken}`;
    const onStorage = (e) => {
      if (e.key !== key) return;
      if (!e.newValue) {
        setSession(null);
        return;
      }
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed?.participantToken) {
          setSession((prev) =>
            prev?.participantToken === parsed.participantToken ? prev : parsed
          );
        }
      } catch {
        // Ignore malformed storage entries
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [inviteToken]);

  const handleSessionInvalid = useCallback(
    (message, { showJoinForm = false } = {}) => {
      clearRoomSession(inviteToken);
      setSession(null);
      if (showJoinForm) {
        setLookupError('');
        setJoinError(message || 'Your session expired. Please rejoin the room.');
      } else {
        // Only show an error screen when an explicit reason was given;
        // empty string triggers seamless clientId auto-resume in the lookup effect!
        setLookupError(message || '');
      }
    },
    [inviteToken]
  );

  // If no active session token in this browser, check room metadata & auto-resume if within 2 min
  useEffect(() => {
    if (!session) {
      let cancelled = false;
      setLookupLoading(true);
      if (!lookupError) {
        api
          .lookupRoom(inviteToken)
          .then(async (info) => {
            if (cancelled) return;
            if (info.isKicked) {
              setLookupError('You were removed from this room by the host and cannot rejoin.');
              setLookupLoading(false);
              return;
            }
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
      } else {
        setLookupLoading(false);
      }

      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [inviteToken, session, lookupError]);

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
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setLookupError('');
                    setLookupLoading(true);
                  }}
                >
                  Try Again
                </button>
                <Link to="/" className="btn btn-secondary" style={{ flex: 1 }}>
                  <ArrowLeft size={16} /> Back to Home
                </Link>
              </div>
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
  const shellRef = useRef(null);
  const scrollByPaneRef = useRef({ player: 0, chat: 0 });
  const prevMsgCountRef = useRef(0);

  const [pocketLocked, setPocketLocked] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const {
    connectionStatus,
    rttMs,
    serverOffsetMs,
    room,
    you,
    participants,
    queue,
    history,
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
  const perms = you?.permissions || {};
  const canPlayback = isHost || Boolean(perms.playback);
  const canSkip = isHost || Boolean(perms.skip);
  const canAdd = isHost || Boolean(perms.add);
  const canManageQueue = isHost || Boolean(perms.manageQueue);

  const activeGenre = room?.genre || 'chill';
  const sceneVariant = room?.sceneVariant || 'rose-moon';

  const player = useYouTubePlayer({
    playback,
    serverOffsetMs,
    isHost,
    onSongEnded: (info) => actions.songEnded(info),
    onPlayerStateReport: reportPlayerState
  });

  // Drive beat-synced CSS variable (--beat-pulse) strictly from BPM + playback time
  const { animationsPaused } = useBeatSync({
    targetRef: shellRef,
    playback,
    serverOffsetMs,
    pausedByUser: pocketLocked,
    reducedMotion
  });

  // Track unread chat messages while user is on the Music tab on mobile
  useEffect(() => {
    const count = messages.length;
    if (prevMsgCountRef.current === 0) {
      prevMsgCountRef.current = count;
      return;
    }
    if (count > prevMsgCountRef.current && mobilePane === 'player') {
      const added = messages.slice(prevMsgCountRef.current).filter((m) => m.type === 'user').length;
      if (added > 0) {
        setUnreadChat((prev) => prev + added);
      }
    }
    prevMsgCountRef.current = count;
  }, [messages, mobilePane]);

  // Preserve scroll position when switching between Music and Chat panes on mobile
  const handleSwitchMobilePane = (nextPane) => {
    if (nextPane === mobilePane) return;
    scrollByPaneRef.current[mobilePane] = window.scrollY || 0;
    setMobilePane(nextPane);
    if (nextPane === 'chat') {
      setUnreadChat(0);
    }
    requestAnimationFrame(() => {
      window.scrollTo({ top: scrollByPaneRef.current[nextPane] || 0, behavior: 'auto' });
    });
  };

  // Redirect away from Search/Import if host revokes 'add' permission live
  useEffect(() => {
    if (!canAdd && (activeTab === 'search' || activeTab === 'import')) {
      setActiveTab('queue');
    }
  }, [canAdd, activeTab, setActiveTab]);

  // Load initial recommendations once when host opens Genres tab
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

  const handleCopyCode = async () => {
    if (!room?.roomCode) return false;
    const ok = await copyText(room.roomCode);
    if (ok) {
      addToast(`Copied room code ${room.roomCode}`, 'success');
    } else {
      addToast(`Could not copy automatically. Room code: ${room.roomCode}`, 'error', {
        durationMs: 6000
      });
    }
    return ok;
  };

  const handleCopyLink = async () => {
    const token = room?.inviteToken || inviteToken;
    const url = `${window.location.origin}/room/${token}`;
    const ok = await copyText(url);
    if (ok) {
      addToast('Invitation link copied to clipboard', 'success');
    } else {
      addToast(`Could not copy automatically. Share: ${url}`, 'error', { durationMs: 7000 });
    }
    return ok;
  };

  const handleLeave = async () => {
    await actions.leaveRoom();
    onLeft();
  };

  const handleAddTrack = async (track, playNow = false) => actions.addTrack(track, playNow);
  const handleAddBatch = async (tracks, playNow = false) => actions.addTracksBatch(tracks, playNow);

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
    <div
      ref={shellRef}
      className="room-shell"
      data-genre={activeGenre}
      data-scene={sceneVariant}
      data-anim-paused={animationsPaused ? 'true' : 'false'}
    >
      {/* Alive theme scene behind all panels (paused when song paused, hidden, locked, or reduced motion) */}
      <ThemeScene genre={activeGenre} sceneVariant={sceneVariant} paused={animationsPaused} />

      <Header
        room={room}
        connectionStatus={connectionStatus}
        rttMs={rttMs}
        onCopyCode={handleCopyCode}
        onCopyLink={handleCopyLink}
        onLeave={handleLeave}
      />

      {/* Romantic sub-scene pills (Rose Moon / Paris Rain / Lantern Sky / Beach Bonfire) */}
      {activeGenre === 'romantic' && (
        <div className="scene-pill-bar" role="group" aria-label="Romantic scene">
          {ROMANTIC_SCENES.map((sc) => {
            const active = sc.id === sceneVariant;
            return (
              <button
                key={sc.id}
                type="button"
                className={`scene-pill-btn ${active ? 'active' : ''}`}
                disabled={!isHost && !active}
                title={isHost ? `Switch scene to ${sc.label}` : `${sc.label} (host controls scene)`}
                onClick={() => isHost && actions.changeScene(sc.id)}
              >
                {sc.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Always-visible persistent sticky mobile Music / Chat tab bar */}
      <nav className="mobile-pane-switcher" aria-label="Mobile view switcher">
        <button
          type="button"
          className={`mobile-tab-btn ${mobilePane === 'player' ? 'active' : ''}`}
          aria-pressed={mobilePane === 'player'}
          onClick={() => handleSwitchMobilePane('player')}
        >
          <ListMusic size={16} />
          <span>Music</span>
        </button>
        <button
          type="button"
          className={`mobile-tab-btn ${mobilePane === 'chat' ? 'active' : ''}`}
          aria-pressed={mobilePane === 'chat'}
          onClick={() => handleSwitchMobilePane('chat')}
        >
          <MessageSquare size={16} />
          <span>Chat</span>
          {unreadChat > 0 && (
            <span className="unread-badge" aria-label={`${unreadChat} unread messages`}>
              {unreadChat > 9 ? '9+' : unreadChat}
            </span>
          )}
        </button>
      </nav>

      <main className="room-main">
        {/* Keep mounted via CSS class so the YouTube player never stops on tab switch */}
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
              canPlayback={canPlayback}
              canSkip={canSkip}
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
              onOpenLock={() => setPocketLocked(true)}
              onSetTempo={actions.setTempo}
            />
          </section>

          <div className="queue-shell">
            {activeGenre === 'romantic' && sceneVariant === 'rose-moon' && (
              <div
                className={`romantic-vinyl hide-sm ${animationsPaused ? 'paused' : ''}`}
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
                  aria-selected={activeTab === 'history'}
                  className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
                  onClick={() => setActiveTab('history')}
                >
                  <Clock size={15} />
                  Last Played
                </button>

                {canAdd && (
                  <>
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
                      <ListPlus size={15} /> Import
                    </button>
                  </>
                )}

                {isHost && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'genres'}
                    className={`tab-btn ${activeTab === 'genres' ? 'active' : ''}`}
                    onClick={() => setActiveTab('genres')}
                  >
                    <Sparkles size={15} /> Themes
                  </button>
                )}
              </div>

              <div className="tab-body tab-body-enter" key={activeTab}>
                {activeTab === 'queue' && (
                  <QueuePanel
                    genre={activeGenre}
                    queue={queue}
                    currentQueueItemId={playback?.currentQueueItemId}
                    isHost={isHost}
                    canPlayback={canPlayback}
                    canManageQueue={canManageQueue}
                    onPlayItem={(id) => actions.play(id)}
                    onRemoveItem={(id) => actions.removeTrack(id)}
                    onReorder={(ids) => actions.reorderQueue(ids)}
                    onClear={() => actions.clearQueue()}
                  />
                )}

                {activeTab === 'history' && (
                  <HistoryPanel
                    history={history}
                    canAdd={canAdd}
                    onPlayAgain={(track) => handleAddTrack(track, false)}
                  />
                )}

                {canAdd && activeTab === 'search' && (
                  <SearchPanel
                    inviteToken={inviteToken}
                    participantToken={session.participantToken}
                    youtubeConfigured={youtubeConfigured}
                    onAddTrack={handleAddTrack}
                  />
                )}

                {canAdd && activeTab === 'import' && (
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
            isHost={isHost}
            onTogglePermission={actions.updatePermissions}
            onKickParticipant={actions.kickParticipant}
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

      {/* Dedicated mobile scene strip so the animated background is always visible on phones */}
      <div className="mobile-scene-spacer" aria-hidden="true" />

      {/* Full-screen OLED Pocket Mode Lock Screen */}
      <LockScreenOverlay
        active={pocketLocked}
        songTitle={playback?.title || ''}
        onUnlock={() => setPocketLocked(false)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
