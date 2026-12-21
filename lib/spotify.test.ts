import test from 'node:test';
import assert from 'node:assert/strict';

import { parseSpotifyPlaylistId } from './spotify.ts';

const ID = '37i9dQZF1DXcBWIGoYBM5M';

test('parseSpotifyPlaylistId accepts URL, URI, and raw ID', () => {
  assert.equal(
    parseSpotifyPlaylistId(`https://open.spotify.com/playlist/${ID}?si=abc`),
    ID
  );
  assert.equal(parseSpotifyPlaylistId(`open.spotify.com/playlist/${ID}`), ID);
  assert.equal(parseSpotifyPlaylistId(`spotify:playlist:${ID}`), ID);
  assert.equal(parseSpotifyPlaylistId(ID), ID);
});

test('parseSpotifyPlaylistId rejects invalid input', () => {
  assert.equal(parseSpotifyPlaylistId(''), null);
  assert.equal(
    parseSpotifyPlaylistId('https://example.com/playlist/' + ID),
    null
  );
  assert.equal(
    parseSpotifyPlaylistId('https://open.spotify.com/album/' + ID),
    null
  );
  assert.equal(parseSpotifyPlaylistId('short'), null);
});
