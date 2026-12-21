import fs from "node:fs";
import path from "node:path";

const AUDIO_EXTENSIONS = new Set([
  ".m4a",
  ".alac",
  ".mp3",
  ".flac",
  ".aac",
  ".wav",
]);
const INDEX_TTL_MS = 30_000;

interface IndexEntry {
  rel: string;
  key: string;
}

interface IndexCache {
  expires: number;
  entries: IndexEntry[];
}

let cache: IndexCache | null = null;

function musicDir(): string {
  return process.env.MUSIC_DIR || "/srv/music";
}

function normalize(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function walk(dir: string, root: string, out: IndexEntry[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, root, out);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!AUDIO_EXTENSIONS.has(ext)) continue;
    const stem = path.basename(entry.name, path.extname(entry.name));
    out.push({ rel: path.relative(root, full), key: normalize(stem) });
  }
}

function buildIndex(): IndexEntry[] {
  const root = musicDir();
  const entries: IndexEntry[] = [];
  walk(root, root, entries);
  return entries;
}

function lookup(
  entries: IndexEntry[],
  title: string,
  artist: string,
): IndexEntry | null {
  const key = normalize(`${artist} - ${title}`);
  if (!key) return null;
  const exact = entries.find((entry) => entry.key === key);
  if (exact) return exact;
  const titleKey = normalize(title);
  if (!titleKey) return null;
  const matches = entries.filter(
    (entry) => entry.key === titleKey || entry.key.endsWith(` ${titleKey}`),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function findTrackFile(
  title: string,
  artist: string,
  { refresh = false }: { refresh?: boolean } = {},
): { absolutePath: string; filename: string } | null {
  const now = Date.now();
  if (refresh || !cache || cache.expires <= now) {
    cache = { expires: now + INDEX_TTL_MS, entries: buildIndex() };
  }
  let match = lookup(cache.entries, title, artist);
  if (!match && !refresh) {
    cache = { expires: now + INDEX_TTL_MS, entries: buildIndex() };
    match = lookup(cache.entries, title, artist);
  }
  if (!match) return null;
  const root = path.resolve(musicDir());
  const absolutePath = path.resolve(root, match.rel);
  if (!absolutePath.startsWith(root + path.sep)) return null;
  try {
    if (!fs.statSync(absolutePath).isFile()) return null;
  } catch {
    return null;
  }
  return { absolutePath, filename: path.basename(absolutePath) };
}
