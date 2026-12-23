import path from 'node:path';
import type { Readable } from 'node:stream';
import type { PlaylistDetail } from '@/types/music';
import { findTrackFile } from '@/lib/music-files';
import { createZipStream, type ZipInputEntry } from '@/lib/zip';

const ILLEGAL_FILENAME = /[<>:"/\\|?*\x00-\x1f]/g;

export function sanitizeFilenamePart(name: string): string {
  const cleaned = String(name || '')
    .replace(ILLEGAL_FILENAME, '_')
    .trim();
  return cleaned || 'playlist';
}

function cleanLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export interface PlaylistZipResult {
  filename: string;
  m3u8Name: string;
  found: number;
  missing: string[];
  stream: Readable | null;
}

export function buildPlaylistZip(playlist: PlaylistDetail): PlaylistZipResult {
  const base = sanitizeFilenamePart(playlist.title);
  const m3u8Name = `${base}.m3u8`;
  const filename = `${base}.zip`;
  const usedNames = new Set<string>();
  const entryByPath = new Map<string, string>();
  const audioEntries: ZipInputEntry[] = [];
  const m3u8Lines = ['#EXTM3U'];
  const missing: string[] = [];
  let found = 0;

  for (const track of playlist.tracks) {
    const display = cleanLine(
      [track.artist, track.title].filter(Boolean).join(' - ') ||
        track.title ||
        'Unknown'
    );
    const file = findTrackFile(track.title, track.artist);
    if (!file) {
      missing.push(display);
      continue;
    }
    found += 1;
    let entryName = entryByPath.get(file.absolutePath);
    if (!entryName) {
      entryName = cleanLine(path.basename(file.filename));
      if (usedNames.has(entryName)) {
        const ext = path.extname(entryName);
        const stem = entryName.slice(0, entryName.length - ext.length);
        let counter = 2;
        while (usedNames.has(`${stem} (${counter})${ext}`)) counter += 1;
        entryName = `${stem} (${counter})${ext}`;
      }
      usedNames.add(entryName);
      entryByPath.set(file.absolutePath, entryName);
      audioEntries.push({
        name: entryName,
        source: { kind: 'file', absolutePath: file.absolutePath },
      });
    }
    const seconds = track.durationMs ? Math.round(track.durationMs / 1000) : -1;
    m3u8Lines.push(`#EXTINF:${seconds},${display}`);
    m3u8Lines.push(entryName);
  }

  if (found === 0) {
    return { filename, m3u8Name, found: 0, missing, stream: null };
  }

  const entries: ZipInputEntry[] = [
    {
      name: m3u8Name,
      source: { kind: 'buffer', data: `${m3u8Lines.join('\n')}\n` },
    },
    ...audioEntries,
  ];
  if (missing.length > 0) {
    entries.push({
      name: 'missing.txt',
      source: {
        kind: 'buffer',
        data: `Missing from server:\n${missing.map(line => `- ${line}`).join('\n')}\n`,
      },
    });
  }

  return {
    filename,
    m3u8Name,
    found,
    missing,
    stream: createZipStream(entries),
  };
}
