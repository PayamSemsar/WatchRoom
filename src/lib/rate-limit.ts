// Simple in-memory sliding-window rate limiter.
// Good enough for a single Node process. For multi-instance deployments swap
// the Map for Redis while keeping the same interface.

interface Entry {
  timestamps: number[];
  /** Wall-clock time after which this entry can be dropped. */
  expiresAt: number;
}

const store = new Map<string, Entry>();
const MAX_KEYS = 10_000;

function pruneExpired(now: number): void {
  for (const [entryKey, entry] of store) {
    if (entry.expiresAt <= now) store.delete(entryKey);
  }
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): RateLimitResult {
  if (store.size > MAX_KEYS) {
    pruneExpired(now);
    // Still too many live keys: drop the oldest entries to cap memory.
    if (store.size > MAX_KEYS) {
      const excess = store.size - MAX_KEYS;
      let removed = 0;
      for (const entryKey of store.keys()) {
        store.delete(entryKey);
        removed += 1;
        if (removed >= excess) break;
      }
    }
  }

  const entry = store.get(key) ?? { timestamps: [], expiresAt: 0 };
  const cutoff = now - windowMs;
  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

  if (entry.timestamps.length >= limit) {
    const oldest = entry.timestamps[0] ?? now;
    entry.expiresAt = oldest + windowMs;
    store.set(key, entry);
    return {
      success: false,
      limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  entry.timestamps.push(now);
  entry.expiresAt = now + windowMs;
  store.set(key, entry);
  return {
    success: true,
    limit,
    remaining: Math.max(0, limit - entry.timestamps.length),
    retryAfterSeconds: 0,
  };
}

/** Removes all counter entries whose key starts with the given prefix. */
export function clearRateLimitPrefix(prefix: string): void {
  for (const entryKey of store.keys()) {
    if (entryKey.startsWith(prefix)) store.delete(entryKey);
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export const RATE_LIMITS = {
  createRoom: { limit: 10, windowMs: 10 * 60 * 1000 },
  joinRoom: { limit: 20, windowMs: 10 * 60 * 1000 },
  checkRoom: { limit: 60, windowMs: 60 * 1000 },
  closeRoom: { limit: 10, windowMs: 60 * 1000 },
  leaveRoom: { limit: 30, windowMs: 60 * 1000 },
  updateSettings: { limit: 20, windowMs: 60 * 1000 },
  manageMembers: { limit: 30, windowMs: 60 * 1000 },
  session: { limit: 120, windowMs: 60 * 1000 },
} as const;
