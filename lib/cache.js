const store = () =>
  (globalThis.__musicWebCache || (globalThis.__musicWebCache = new Map()));

export function cacheGet(key) {
  const entry = store().get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    store().delete(key);
    return undefined;
  }
  return entry.value;
}

export function cacheSet(key, value, ttlMs) {
  store().set(key, { value, expires: Date.now() + ttlMs });
}

export function cacheDelete(key) {
  store().delete(key);
}

export async function withCache(key, ttlMs, loader, refresh = false) {
  if (!refresh) {
    const hit = cacheGet(key);
    if (hit !== undefined) return hit;
  }
  const value = await loader();
  cacheSet(key, value, ttlMs);
  return value;
}

export function invalidateCache(prefix) {
  for (const key of store().keys()) {
    if (key.startsWith(prefix)) store().delete(key);
  }
}
