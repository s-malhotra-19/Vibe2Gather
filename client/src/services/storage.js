const SESSION_PREFIX = 'syncsound_session_';
const NAME_KEY = 'syncsound_display_name';
const BROWSER_ID_KEY = 'syncsound_browser_id';

function generateBrowserId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `br_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `br_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Returns a stable random ID for this browser stored in localStorage.
 * Used per room so refreshes, reconnects, and multiple tabs resolve to 1 member.
 */
export function getBrowserClientId() {
  try {
    let existing = localStorage.getItem(BROWSER_ID_KEY);
    if (!existing || existing.length < 8) {
      existing = generateBrowserId();
      localStorage.setItem(BROWSER_ID_KEY, existing);
    }
    return existing;
  } catch {
    return generateBrowserId();
  }
}

export function saveRoomSession(inviteToken, { participantToken, participantId, role, displayName }) {
  try {
    localStorage.setItem(
      `${SESSION_PREFIX}${inviteToken}`,
      JSON.stringify({
        participantToken,
        participantId,
        role,
        displayName,
        clientId: getBrowserClientId(),
        savedAt: Date.now()
      })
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
