import test from 'node:test';
import assert from 'node:assert/strict';

import { fetchSpotifyPlaylist } from '../spotify.ts';

test('api path reports Spotify authentication failures', async () => {
  const previous = {
    id: process.env.SPOTIFY_CLIENT_ID,
    secret: process.env.SPOTIFY_CLIENT_SECRET,
    accounts: process.env.SPOTIFY_ACCOUNTS_URL,
    api: process.env.SPOTIFY_API_URL,
  };
  process.env.SPOTIFY_CLIENT_ID = 'client-id';
  process.env.SPOTIFY_CLIENT_SECRET = 'client-secret';
  process.env.SPOTIFY_ACCOUNTS_URL = 'https://accounts.test';
  process.env.SPOTIFY_API_URL = 'https://api.test';
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error_description: 'bad creds' }), {
      status: 400,
    })) as typeof fetch;
  try {
    await assert.rejects(
      () => fetchSpotifyPlaylist('37i9dQZF1DXcBWIGoYBM5M'),
      /bad creds/
    );
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of Object.entries({
      SPOTIFY_CLIENT_ID: previous.id,
      SPOTIFY_CLIENT_SECRET: previous.secret,
      SPOTIFY_ACCOUNTS_URL: previous.accounts,
      SPOTIFY_API_URL: previous.api,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
