import { AppError } from '../utils/validation.js';

/**
 * Simple sliding-window in-memory rate limiter keyed by IP + bucket.
 */
export function createRateLimiter({ windowMs, max, message = 'Too many requests. Please slow down.' }) {
  const hits = new Map();

  function sweep(now) {
    if (hits.size < 500) return;
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }

  return (req, _res, next) => {
    const now = Date.now();
    sweep(now);
    const key = `${req.ip || req.socket?.remoteAddress || 'anon'}:${req.baseUrl}`;
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return next(new AppError(429, 'RATE_LIMITED', message));
    }
    return next();
  };
}

export function createSocketRateLimiter({ windowMs, max }) {
  const hits = new Map();
  function sweep(now) {
    if (hits.size < 500) return;
    for (const [k, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(k);
      }
    }
  }
  return function checkLimit(key) {
    const now = Date.now();
    sweep(now);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= max;
  };
}
