const SESSION_PREFIX = 'syncsound_session_';
const NAME_KEY = 'syncsound_display_name';

export function saveRoomSession(inviteToken, { participantToken, participantId, role, displayName }) {
  try {
    localStorage.setItem(
      `${SESSION_PREFIX}${inviteToken}`,
      JSON.stringify({ participantToken, participantId, role, displayName, savedAt: Date.now() })
    );
    if (displayName) {
      localStorage.setItem(NAME_KEY, displayName);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRoomSession(inviteToken) {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${inviteToken}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.participantToken ? parsed : null;
  } catch {
    return null;
  }
}

export function clearRoomSession(inviteToken) {
  try {
    localStorage.removeItem(`${SESSION_PREFIX}${inviteToken}`);
  } catch {
    // Ignore
  }
}

export function loadSavedDisplayName() {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Ignore
  }
}
