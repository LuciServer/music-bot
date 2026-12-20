interface CacheEntry<T> {
  value: T;
  expires: number;
}

type GlobalCache = typeof globalThis & {
  __musicWebCache?: Map<string, CacheEntry<unknown>>;
};

const store = () =>
  ((globalThis as GlobalCache).__musicWebCache ??= new Map<
    string,
    CacheEntry<unknown>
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
  store().set(key, { value, expires: Date.now() + ttlMs });
}

export function cacheDelete(key: string): void {
  store().delete(key);
}

export async function withCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  refresh = false,
): Promise<T> {
  if (!refresh) {
    const hit = cacheGet<T>(key);
    if (hit !== undefined) return hit;
  }
  const value = await loader();
  cacheSet(key, value, ttlMs);
  return value;
}

export function invalidateCache(prefix: string): void {
  for (const key of store().keys()) {
    if (key.startsWith(prefix)) store().delete(key);
  }
}
