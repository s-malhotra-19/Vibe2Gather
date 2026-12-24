import { io } from 'socket.io-client';

const SOCKET_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '') || undefined;

export function createRoomSocket() {
  return io(SOCKET_URL, {
    autoConnect: false,
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    timeout: 20000
  });
}

export function emitWithAck(socket, eventName, payload = {}, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({
          ok: false,
          error: { code: 'TIMEOUT', message: 'Connection is slow. Retrying…' }
        });
      }
    }, timeoutMs);

    socket.emit(eventName, payload, (res) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(res || { ok: true });
      }
    });
  });
}

/**
 * Estimates clock offset: estimatedServerNow = Date.now() + offsetMs
 */
export async function syncClockOffset(socket, sampleCount = 1) {
  const samples = [];
  for (let i = 0; i < sampleCount; i += 1) {
    const t0 = Date.now();
    const res = await emitWithAck(socket, 'sync-ping', { clientSentAtMs: t0 }, 3000);
    const t1 = Date.now();
    if (res && res.serverNowMs) {
      const rtt = t1 - t0;
      const offset = res.serverNowMs - (t0 + rtt / 2);
      samples.push({ rtt, offset });
    }
  }
  if (!samples.length) return { offsetMs: 0, rttMs: 0 };
  samples.sort((a, b) => a.rtt - b.rtt);
  return { offsetMs: samples[0].offset, rttMs: samples[0].rtt };
}
