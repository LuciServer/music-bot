interface CacheEntry<T> {
  value: T;
  expires: number;
}

type GlobalCache = typeof globalThis & {
  __musicWebCache?: Map<string, CacheEntry<unknown>>;
  __musicWebInflight?: Map<string, Promise<unknown>>;
};

const MAX_ENTRIES = 5000;

const store = () =>
  ((globalThis as GlobalCache).__musicWebCache ??= new Map<
    string,
    CacheEntry<unknown>
  >());

const inflight = () =>
  ((globalThis as GlobalCache).__musicWebInflight ??= new Map<
    string,
    Promise<unknown>
  >());

export function cacheGet<T = unknown>(key: string): T | undefined {
  const entry = store().get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    store().delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs: number): void {
  const map = store();
  const now = Date.now();
  for (const [cachedKey, entry] of map) {
    if (entry.expires <= now) map.delete(cachedKey);
  }
  map.set(key, { value, expires: now + ttlMs });
  while (map.size > MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function cacheDelete(key: string): void {
  store().delete(key);
}

export async function withCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  refresh = false
): Promise<T> {
  if (refresh) {
    const value = await loader();
    cacheSet(key, value, ttlMs);
    return value;
  }
  const hit = cacheGet<T>(key);
  if (hit !== undefined) return hit;
  const pending = inflight().get(key) as Promise<T> | undefined;
  if (pending) return pending;
  const promise = (async () => {
    try {
      const value = await loader();
      cacheSet(key, value, ttlMs);
      return value;
    } finally {
      inflight().delete(key);
    }
  })();
  inflight().set(key, promise);
  return promise;
}

export function invalidateCache(prefix: string): void {
  for (const key of store().keys()) {
    if (key.startsWith(prefix)) store().delete(key);
  }
}
