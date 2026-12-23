import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { findTrackFile } from '../music-files.ts';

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

test('findTrackFile handles missing dirs, late files, and broken links', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-files2-'));
  const previous = process.env.MUSIC_DIR;
  try {
    process.env.MUSIC_DIR = path.join(dir, 'missing');
    assert.equal(findTrackFile('A', 'B', { refresh: true }), null);

    process.env.MUSIC_DIR = dir;
    assert.equal(findTrackFile('Late', 'Artist', { refresh: true }), null);
    fs.writeFileSync(path.join(dir, 'Artist - Late.m4a'), 'x');
    const late = findTrackFile('Late', 'Artist');
    assert.equal(late?.filename, 'Artist - Late.m4a');

    fs.writeFileSync(path.join(dir, 'Song Only.m4a'), 'x');
    const fallback = findTrackFile('Song Only', 'Someone Else', {
      refresh: true,
    });
    assert.equal(fallback?.filename, 'Song Only.m4a');

    fs.symlinkSync(
      '/definitely-missing-target',
      path.join(dir, 'Artist - Broken.m4a')
    );
    assert.equal(findTrackFile('Broken', 'Artist', { refresh: true }), null);

    fs.mkdirSync(path.join(dir, 'target-dir'));
    fs.symlinkSync(
      path.join(dir, 'target-dir'),
      path.join(dir, 'Artist - LinkDir.m4a')
    );
    assert.equal(findTrackFile('LinkDir', 'Artist', { refresh: true }), null);

    fs.writeFileSync(path.join(dir, '.hidden.m4a'), 'x');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
  } finally {
    if (previous === undefined) delete process.env.MUSIC_DIR;
    else process.env.MUSIC_DIR = previous;
  }
});
