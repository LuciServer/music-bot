import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { findTrackFile } from './music-files.ts';

test('findTrackFile matches normalized artist - title files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-files-'));
  const track = path.join(
    dir,
    'Artist A',
    'Album B',
    'Artist A - Song Name.m4a'
  );
  fs.mkdirSync(path.dirname(track), { recursive: true });
  fs.writeFileSync(track, 'x');
  const previous = process.env.MUSIC_DIR;
  process.env.MUSIC_DIR = dir;
  try {
    const found = findTrackFile('Song Name', 'Artist A', { refresh: true });
    assert.equal(found?.filename, 'Artist A - Song Name.m4a');
    assert.equal(
      findTrackFile('song: name!', 'artist a', { refresh: true })?.filename,
      'Artist A - Song Name.m4a'
    );
    assert.equal(findTrackFile('Missing', 'Artist A', { refresh: true }), null);
  } finally {
    if (previous === undefined) delete process.env.MUSIC_DIR;
    else process.env.MUSIC_DIR = previous;
  }
});
