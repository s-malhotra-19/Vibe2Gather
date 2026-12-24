import { getBrowserClientId } from './storage.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const DEFAULT_TIMEOUT_MS = 12000;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, token, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = {
    Accept: 'application/json',
    'X-Client-Id': getBrowserClientId()
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['X-Participant-Token'] = token;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Server took too long to respond. Please try again.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach server. Check your connection.');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const code = data?.error?.code || 'REQUEST_FAILED';
    const message = data?.error?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }

  return data;
}

export const api = {
  getHealth: () => request('/api/health'),
  getGenres: () => request('/api/genres'),
  createRoom: ({ displayName, roomName, genre }) =>
    request('/api/rooms', {
      method: 'POST',
      body: { displayName, roomName, genre, clientId: getBrowserClientId() }
    }),
  lookupRoom: (identifier) =>
    request(`/api/rooms/lookup/${encodeURIComponent(identifier)}`),
  joinRoom: (inviteToken, displayName, existingParticipantToken = '') =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/join`, {
      method: 'POST',
      token: existingParticipantToken || undefined,
      body: {
        displayName,
        clientId: getBrowserClientId(),
        existingParticipantToken: existingParticipantToken || undefined
      }
    }),
  getRoomState: (inviteToken, token) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/state`, { token }),
  sendChatMessage: (inviteToken, token, body, clientMessageId) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/chat`, {
      method: 'POST',
      token,
      body: { body, clientMessageId },
      timeoutMs: 10000
    }),
  leaveRoom: (inviteToken, token) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/leave`, { method: 'POST', token }),
  searchYouTube: (inviteToken, token, query) =>
    request(
      `/api/rooms/${encodeURIComponent(inviteToken)}/youtube/search?q=${encodeURIComponent(query)}`,
      { token }
    ),
  importPlaylist: (inviteToken, token, url) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/youtube/playlist`, {
      method: 'POST',
      token,
      body: { url }
    }),
  getRecommendations: (inviteToken, token, genre, refresh = false) =>
    request(
      `/api/rooms/${encodeURIComponent(inviteToken)}/youtube/recommendations?genre=${encodeURIComponent(
        genre
      )}${refresh ? '&refresh=1' : ''}`,
      { token }
    )
};
