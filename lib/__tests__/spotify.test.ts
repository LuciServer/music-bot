import test from 'node:test';
import assert from 'node:assert/strict';

import { parseSpotifyPlaylistId, spotifyApiUrl } from '../spotify.ts';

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

test('spotifyApiUrl accepts only https api.spotify.com URLs', () => {
  assert.equal(
    spotifyApiUrl('https://api.spotify.com/v1/playlists/abc/tracks?offset=100'),
    'https://api.spotify.com/v1/playlists/abc/tracks?offset=100'
  );
  assert.equal(spotifyApiUrl('http://api.spotify.com/v1/x'), null);
  assert.equal(
    spotifyApiUrl('https://api.spotify.com.evil.example/v1/x'),
    null
  );
  assert.equal(spotifyApiUrl('https://example.com/v1/x'), null);
  assert.equal(spotifyApiUrl(null), null);
  assert.equal(spotifyApiUrl(123), null);
  assert.equal(spotifyApiUrl('not a url'), null);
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
  assert.equal(parseSpotifyPlaylistId('https://[bad'), null);
});
