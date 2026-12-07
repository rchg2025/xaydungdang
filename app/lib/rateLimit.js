// =============================================
// Bounded In-Memory Sliding-Window Rate Limiter
// Prevents unbounded Map memory growth across long uptimes.
// =============================================

export function getClientIp(request) {
  const xff = request?.headers?.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = request?.headers?.get('x-real-ip')?.trim();
  return xff || realIp || 'unknown';
}

export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 10, maxKeys = 2000 } = {}) {
  const buckets = new Map();

  function pruneExpired(now) {
    for (const [key, list] of buckets.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
    if (buckets.size > maxKeys) {
      const excess = buckets.size - maxKeys;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed += 1;
        if (removed >= excess) break;
      }
    }
  }

  return function allow(key) {
    const now = Date.now();
    if (buckets.size >= maxKeys) {
      pruneExpired(now);
    }
    const existing = buckets.get(key) || [];
    const list = existing.filter((ts) => now - ts < windowMs);
    if (list.length >= max) {
      buckets.set(key, list);
      return false;
    }
    list.push(now);
    buckets.set(key, list);
    return true;
  };
}
