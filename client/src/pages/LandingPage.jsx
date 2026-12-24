import { ArrowRight, Headphones, Loader2, Music2, Palette, Radio, Users } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GENRES } from '../constants/genres.js';
import { api } from '../services/api.js';
import { loadSavedDisplayName, saveDisplayName, saveRoomSession } from '../services/storage.js';

export function LandingPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState('create');
  const [displayName, setDisplayName] = useState(loadSavedDisplayName());
  const [roomName, setRoomName] = useState('');
  const [genre, setGenre] = useState('chill');
  const [roomCode, setRoomCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError('Please enter your display name.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await api.createRoom({
        displayName: cleanName,
        roomName: roomName.trim(),
        genre
      });
      saveRoomSession(data.room.inviteToken, {
        participantToken: data.participantToken,
        participantId: data.participant.id,
        role: data.participant.role,
        displayName: data.participant.displayName
      });
      navigate(`/room/${data.room.inviteToken}`);
    } catch (err) {
      setError(err.message || 'Could not create room.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    const cleanCode = roomCode.trim();
    if (!cleanName) {
      setError('Please enter your display name.');
      return;
    }
    if (!cleanCode) {
      setError('Please enter a room code or paste an invitation link.');
      return;
    }

    // Allow users to paste a full invitation link into the room code field too
    let identifier = cleanCode.replace(/[#?].*$/, '').replace(/\/+$/, '');
    const match = identifier.match(/\/room\/([A-Za-z0-9_-]+)/i);
    if (match) {
      identifier = match[1];
    }

    setLoading(true);
    setError('');
    try {
      saveDisplayName(cleanName);
      const info = await api.lookupRoom(identifier);
      if (info.isKicked) {
        setError('You were removed from this room by the host and cannot rejoin.');
        return;
      }
      if (info.isFull) {
        setError(
          `This room is currently full (${info.participantCount}/${info.maxParticipants} listeners).`
        );
        return;
      }
      const joined = await api.joinRoom(info.inviteToken, cleanName);
      saveRoomSession(joined.room.inviteToken, {
        participantToken: joined.participantToken,
        participantId: joined.participant.id,
        role: joined.participant.role,
        displayName: joined.participant.displayName
      });
      navigate(`/room/${joined.room.inviteToken}`);
    } catch (err) {
      setError(err.message || 'Could not join room.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="landing-shell" data-genre={mode === 'create' ? genre : 'chill'}>
      <div className="landing-grid">
        <section className="landing-hero">
          <div className="brand-mark">
            <div className="brand-icon">
              <Radio size={20} />
            </div>
            <span>SyncSound</span>
          </div>

          <h1>
            Listen to YouTube <span>in perfect sync</span> with your crew.
          </h1>
          <p className="landing-lead">
            Spin up a private room for up to 5 friends — no accounts, no passwords. Search
            YouTube, import playlists, pick a genre vibe, and watch the live chat transform for
            everyone in real time.
          </p>

          <div className="feature-pills">
            <span className="feature-pill">
              <Users size={15} /> Up to 5 listeners
            </span>
            <span className="feature-pill">
              <Music2 size={15} /> Official YouTube Player
            </span>
            <span className="feature-pill">
              <Palette size={15} /> 10 Dynamic Chat Themes
            </span>
            <span className="feature-pill">
              <Headphones size={15} /> Zero Login Required
            </span>
          </div>
        </section>

        <section className="landing-card">
          <div className="seg-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'create'}
              className={`seg-tab ${mode === 'create' ? 'active' : ''}`}
              onClick={() => {
                setMode('create');
                setError('');
              }}
            >
              Create Room
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'join'}
              className={`seg-tab ${mode === 'join' ? 'active' : ''}`}
              onClick={() => {
                setMode('join');
                setError('');
              }}
            >
              Join Room
            </button>
          </div>

          {error && <div className="form-error">{error}</div>}

          {mode === 'create' ? (
            <form onSubmit={handleCreate}>
              <div className="field">
                <label htmlFor="create-name">Your Display Name</label>
                <input
                  id="create-name"
                  className="input"
                  placeholder="e.g. Alex"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={28}
                  autoComplete="nickname"
                />
              </div>

              <div className="field">
                <label htmlFor="create-room-name">Room Name (optional)</label>
                <input
                  id="create-room-name"
                  className="input"
                  placeholder="Friday Night Vibes"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={48}
                />
              </div>

              <div className="field">
                <label htmlFor="create-genre">Starting Vibe &amp; Chat Theme</label>
                <select
                  id="create-genre"
                  className="input"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                >
                  {GENRES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label} — {g.tagline}
                    </option>
                  ))}
                </select>
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? <Loader2 size={17} className="spin" /> : <Radio size={17} />}
                Create Private Room
                <ArrowRight size={16} />
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin}>
              <div className="field">
                <label htmlFor="join-name">Your Display Name</label>
                <input
                  id="join-name"
                  className="input"
                  placeholder="e.g. Sam"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={28}
                  autoComplete="nickname"
                />
              </div>

              <div className="field">
                <label htmlFor="join-code">Room Code or Invitation Link</label>
                <input
                  id="join-code"
                  className="input input-mono"
                  placeholder="XXXX-XXXX"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? <Loader2 size={17} className="spin" /> : <Headphones size={17} />}
                Join Listening Party
                <ArrowRight size={16} />
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
