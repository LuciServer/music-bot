import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPlaylistZip, sanitizeFilenamePart } from './playlist-zip.ts';
import { parseStoredZip } from './test-zip-helpers.ts';
import type { PlaylistDetail } from '@/types/music';

async function collect(stream: AsyncIterable<unknown>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}

test('sanitizeFilenamePart strips illegal characters and trims', () => {
  assert.equal(sanitizeFilenamePart('My/Mix: 2024?'), 'My_Mix_ 2024_');
  assert.equal(sanitizeFilenamePart('  plain  '), 'plain');
  assert.equal(sanitizeFilenamePart(''), 'playlist');
  assert.equal(sanitizeFilenamePart('a\x00b\nc'), 'a_b_c');
});

test('buildPlaylistZip packs found tracks, m3u8, dedupes and lists missing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plzip-'));
  const previous = process.env.MUSIC_DIR;
  const songOne = path.join(
    dir,
    'Artist A',
    'Album',
    'Artist A - Song One.m4a'
  );
  const songTwo = path.join(dir, 'Artist B', 'Artist B - Song Two.m4a');
  fs.mkdirSync(path.dirname(songOne), { recursive: true });
  fs.mkdirSync(path.dirname(songTwo), { recursive: true });
  fs.writeFileSync(songOne, 'one-bytes');
  fs.writeFileSync(songTwo, 'two-bytes');
  process.env.MUSIC_DIR = dir;
  try {
    const playlist: PlaylistDetail = {
      id: 'p1',
      title: 'My/Mix: 2024?',
      description: '',
      artwork: '',
      tracks: [
        {
          id: 't1',
          title: 'Song One',
          artist: 'Artist A',
          artwork: '',
          url: null,
          durationMs: 185000,
        },
        {
          id: 't2',
          title: 'Song Two',
          artist: 'Artist B',
          artwork: '',
          url: null,
        },
        {
          id: 't3',
          title: 'Song One',
          artist: 'Artist A',
          artwork: '',
          url: null,
          durationMs: 185000,
        },
        {
          id: 't4',
          title: 'Missing',
          artist: 'Artist X',
          artwork: '',
          url: null,
        },
      ],
    };
    const result = buildPlaylistZip(playlist);
    assert.equal(result.filename, 'My_Mix_ 2024_.zip');
    assert.equal(result.m3u8Name, 'My_Mix_ 2024_.m3u8');
    assert.equal(result.found, 3);
    assert.deepEqual(result.missing, ['Artist X - Missing']);
    assert.ok(result.stream);

    const entries = parseStoredZip(await collect(result.stream));
    assert.equal(
      entries.get('My_Mix_ 2024_.m3u8')?.toString(),
      '#EXTM3U\n' +
        '#EXTINF:185,Artist A - Song One\nArtist A - Song One.m4a\n' +
        '#EXTINF:-1,Artist B - Song Two\nArtist B - Song Two.m4a\n' +
        '#EXTINF:185,Artist A - Song One\nArtist A - Song One.m4a\n'
    );
    assert.equal(
      entries.get('Artist A - Song One.m4a')?.toString(),
      'one-bytes'
    );
    assert.equal(entries.has('Artist A - Song One (2).m4a'), false);
    assert.equal(
      entries.get('Artist B - Song Two.m4a')?.toString(),
      'two-bytes'
    );
    assert.match(
      entries.get('missing.txt')?.toString() ?? '',
      /Artist X - Missing/
    );
    assert.equal(entries.has('Artist X - Missing.m4a'), false);
  } finally {
    if (previous === undefined) delete process.env.MUSIC_DIR;
    else process.env.MUSIC_DIR = previous;
  }
});

test('buildPlaylistZip returns no stream when no tracks are on the server', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plzip-empty-'));
  const previous = process.env.MUSIC_DIR;
  process.env.MUSIC_DIR = dir;
  try {
    const playlist: PlaylistDetail = {
      id: 'p2',
      title: '',
      description: '',
      artwork: '',
      tracks: [
        {
          id: 't1',
          title: 'Nope Nope',
          artist: 'No One',
          artwork: '',
          url: null,
        },
      ],
    };
    const result = buildPlaylistZip(playlist);
    assert.equal(result.filename, 'playlist.zip');
    assert.equal(result.m3u8Name, 'playlist.m3u8');
    assert.equal(result.found, 0);
    assert.equal(result.stream, null);
    assert.deepEqual(result.missing, ['No One - Nope Nope']);
  } finally {
    if (previous === undefined) delete process.env.MUSIC_DIR;
    else process.env.MUSIC_DIR = previous;
  }
});

test('buildPlaylistZip flattens newlines from metadata into m3u8 lines', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plzip-newline-'));
  const previous = process.env.MUSIC_DIR;
  const filePath = path.join(dir, 'Artist C', 'Artist C - Line Break.m4a');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, 'c-bytes');
  process.env.MUSIC_DIR = dir;
  try {
    const playlist: PlaylistDetail = {
      id: 'p3',
      title: 'Line Test',
      description: '',
      artwork: '',
      tracks: [
        {
          id: 't1',
          title: 'Line\nBreak',
          artist: 'Artist C',
          artwork: '',
          url: null,
          durationMs: 1000,
        },
      ],
    };
    const result = buildPlaylistZip(playlist);
    assert.equal(result.found, 1);
    const entries = parseStoredZip(await collect(result.stream!));
    assert.equal(
      entries.get('Line Test.m3u8')?.toString(),
      '#EXTM3U\n#EXTINF:1,Artist C - Line Break\nArtist C - Line Break.m4a\n'
    );
  } finally {
    if (previous === undefined) delete process.env.MUSIC_DIR;
    else process.env.MUSIC_DIR = previous;
  }
});
