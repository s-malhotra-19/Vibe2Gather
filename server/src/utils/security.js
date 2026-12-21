import crypto from 'node:crypto';

// Excludes visually ambiguous characters (0, O, I, 1, L)
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const AVATAR_COLORS = [
  '#ff5c8a',
  '#38bdf8',
  '#a78bfa',
  '#f59e0b',
  '#34d399',
  '#fb7185',
  '#22d3ee',
  '#e879f9',
  '#facc15',
  '#60a5fa'
];

export function generateId() {
  return crypto.randomUUID();
}

export function generateRoomCode(length = 8) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== 8) return '';
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
}

export function generateInviteToken() {
  return crypto.randomBytes(24).toString('base64url');
}

export function generateParticipantToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function pickAvatarColor(seed) {
  const hash = crypto.createHash('sha256').update(String(seed || '')).digest();
  return AVATAR_COLORS[hash[0] % AVATAR_COLORS.length];
}
