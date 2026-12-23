const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_KEYS = 10_000;

interface AttemptEntry {
  count: number;
  resetAt: number;
}

type GlobalRateLimit = typeof globalThis & {
  __musicLoginAttempts?: Map<string, AttemptEntry>;
};

// Process-local store: resets on server restart and isn't shared across
// multiple Next instances (fine for the single-process deployment).
function store(): Map<string, AttemptEntry> {
  return ((globalThis as GlobalRateLimit).__musicLoginAttempts ??= new Map<
    string,
    AttemptEntry
  >());
}

function prune(now: number): void {
  const map = store();
  for (const [key, entry] of map) {
    if (entry.resetAt <= now) map.delete(key);
  }
  while (map.size > MAX_KEYS) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function checkLoginRateLimit(
  key: string,
  now = Date.now(),
  maxAttempts = MAX_ATTEMPTS
): { allowed: boolean; retryAfterSeconds: number } {
  const entry = store().get(key);
  if (!entry || entry.resetAt <= now || entry.count < maxAttempts) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

export function recordLoginFailure(key: string, now = Date.now()): void {
  prune(now);
  const entry = store().get(key);
  if (!entry || entry.resetAt <= now) {
    store().set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function clearLoginFailures(key: string): void {
  store().delete(key);
}
