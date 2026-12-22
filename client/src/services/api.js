import { getBrowserClientId } from './storage.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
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

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach SyncSound server. Check your connection.');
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
  joinRoom: (inviteToken, displayName) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/join`, {
      method: 'POST',
      body: { displayName, clientId: getBrowserClientId() }
    }),
  getRoomState: (inviteToken, token) =>
    request(`/api/rooms/${encodeURIComponent(inviteToken)}/state`, { token }),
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
