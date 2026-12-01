const hits = new Map<string, number[]>();

/**
 * Sliding-window limiter, in memory. Fine for one instance; behind several instances use a shared
 * store such as Redis instead.
 */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterMs: number } {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterMs: windowMs - (now - recent[0]!) };
  }
  recent.push(now);
  hits.set(key, recent);
  return { ok: true, retryAfterMs: 0 };
}

export function resetRateLimits() {
  hits.clear();
}
