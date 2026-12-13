export function ttlCache() {
  const map = new Map();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return null;
      return { value: hit.value, fresh: hit.expires > Date.now() };
    },
    set(key, value, ttlMs) {
      map.set(key, { value, expires: Date.now() + ttlMs });
    },
  };
}

/** Hämtar via fn, annars senaste lyckade värde. */
export async function cached(cache, key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit?.fresh) return hit.value;
  try {
    const value = await fn();
    cache.set(key, value, ttlMs);
    return value;
  } catch (error) {
    if (hit) return hit.value;
    throw error;
  }
}
