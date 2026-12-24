# Slack Apple Music Downloader Bot

A Slack bot that allows users to seamlessly search and download tracks and albums from Apple Music
directly via Slack mentions. It streams live download progress back to Slack!

## Features

- **Search**: Interactive Slack Block Kit menu powered by the iTunes API
  (`@MusicBot search Daft Punk`). It includes built-in deduplication for clean results.
- **Download API**: HTTP API on your tailnet (`WEB_PORT`, default `27822`) used by the Next.js app
  for search and downloads.
- **Download**: Parses Apple Music URLs and initiates background downloads
  (`@MusicBot download <url>`).
- **Live Progress**: Replaces the Slack message with an active, real-time downloading progress bar.
  It dynamically updates states (e.g., Downloading, Decrypting, Muxing).
- **Graceful Error Handling**: Reports failed tracks and backend errors from hiro's JSON result to
  Slack, avoiding API rate limits.

## Prerequisites

- **Python**: 3.10 or higher.
- **Package Manager**: [uv](https://docs.astral.sh/uv/) for fast dependency management.
- **Backend Downloader**: [Hiro](https://github.com/SyngUp/Hiro) installed and logged in
  (`hiro login --email <your Apple ID>`). No ffmpeg/gpac needed. Download tuning lives in
  `hiro.toml`; the output root is `MUSIC_DIR`.
- **Slack App Tokens**:
  - An App-Level Token (`xapp-...`) with `connections:write` (Socket Mode).
  - A Bot Token (`xoxb-...`) with `chat:write`, `app_mentions:read`, and `im:write` (for
    session-expiry DMs) scopes.

## Installation & Setup

1. **Clone the repository:**

   ```bash
   git clone <repository-url>
   cd music-bot
   ```

2. **Configure Environment Variables:** Copy the example environment file and fill in your Slack App
   tokens:
   ```bash
   cp .env.example .env
   ```

### Environment Variables

The bot is highly configurable via the `.env` file. Only the Slack tokens are strictly required.

| Variable               | Description                                                                                                             | Default       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------- |
| `SLACK_APP_TOKEN`      | App-Level Token (`xapp-...`) used for Socket Mode.                                                                      | **Required**  |
| `SLACK_BOT_TOKEN`      | Bot User OAuth Token (`xoxb-...`) used to call Slack web APIs.                                                          | **Required**  |
| `LOG_LEVEL`            | Logging verbosity (e.g., `INFO`, `DEBUG`).                                                                              | `INFO`        |
| `SEARCH_RESULT_LIMIT`  | Max number of items returned in the Slack search dropdown menu.                                                         | `10`          |
| `HIRO_EXECUTABLE_PATH` | Absolute path to the `hiro` binary. Overrides the automatic PATH search.                                                | Auto-detected |
| `MUSIC_DIR`            | Shared music library root (passed to hiro as `-o`).                                                                     | `/srv/music`  |
| `SLACK_NOTIFY_USER`    | Slack member ID to DM when the amp-api session expires. Requires the bot `im:write` scope.                              | Unset         |
| `WEB_PORT`             | Port for the downloader HTTP API.                                                                                       | `27822`       |
| `WEB_HOST`             | Bind address for the downloader HTTP API. Defaults to the Tailscale IP, then `127.0.0.1`; set `0.0.0.0` for LAN access. | Auto-detected |
| `DOWNLOADER_TOKEN`     | Optional shared secret for the downloader HTTP API; when set, `/api/*` calls need `Authorization: Bearer <token>`.      | Unset         |
| `TRUST_PROXY`          | Set to `1` only behind a trusted reverse proxy that overwrites `x-forwarded-for`; enables per-client login rate limits. | `0`           |

To serve multiple Slack apps, add more token pairs with `_2`, `_3`, … suffixes (`SLACK_BOT_TOKEN_2`
/ `SLACK_APP_TOKEN_2`). Each pair gets its own Socket Mode connection; the download queue and
library are shared.

For one Slack app installed in multiple workspaces, set one `SLACK_APP_TOKEN` and one
`SLACK_BOT_TOKEN_T<team_id>` per workspace (e.g. `SLACK_BOT_TOKEN_T01234567=xoxb-...`). Bolt
resolves the right bot token per event via `team_id`.

To install from Slack's consent screen instead, set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and
`SLACK_APP_TOKEN`. The bot binds the Tailscale IP (`tailscale ip -4`) on `SLACK_OAUTH_PORT` (default
`27821`), fetches/renews its TLS certificate with `tailscale cert` (run
`sudo tailscale set --operator=$USER` once), and serves
`https://<tailscale-fqdn>:27821/slack/install` and `/slack/oauth_redirect`. It stores each
workspace's bot token in `SLACK_INSTALLATIONS_FILE` (`~/.config/music-bot/installations.json`, mode
0600), and `_authorize` resolves it by `team_id`. Register
`https://<tailscale-fqdn>:27821/slack/oauth_redirect` as a Redirect URL and enable distribution in
the Slack app. `SLACK_OAUTH_HOST`, `SLACK_OAUTH_CERT`, `SLACK_OAUTH_KEY`, and `SLACK_REDIRECT_URI`
are optional overrides.

3. **Install Dependencies (Development):** You can run the bot directly during development using
   `uv`:
   ```bash
   uv run main.py
   ```

## Production Deployment (Systemd)

We provide a convenient bash script to automatically configure and start the bot as an independent
background service on Linux using Systemd.

1. Run the installation script as root:

   ```bash
   sudo ./install.sh
   ```

2. The bot is now running in the background! You can manage it with:
   - **Check Status**: `sudo systemctl status music-bot`
   - **View Live Logs**: `sudo journalctl -fu music-bot`
   - **Stop Service**: `sudo systemctl stop music-bot`

## Usage

Tag the bot in any channel it has been invited to:

- **To download via URL:** `@MusicBot download https://music.apple.com/...`
- **To search for music:** `@MusicBot search <query>`

### Downloader API

The Python process exposes a small HTTP API for the Next.js app (no browser UI of its own; `/`
returns 404):

- On Tailscale: `https://<tailscale-fqdn>:27822` (uses the same `tailscale cert` TLS setup as the
  OAuth server, when available), or `http://127.0.0.1:27822` without Tailscale.
- Plain LAN without Tailscale: set `WEB_HOST=0.0.0.0` and open `http://<lan-ip>:27822`.

Endpoints: `GET /api/search?q=`, `POST /api/download` (`{url, id?}`), `GET /api/job/<id>`, and
`POST /api/notify` (Slack DM on Apple session expiry). Only `https://music.apple.com` URLs are
accepted. Set `DOWNLOADER_TOKEN` to require `Authorization: Bearer <token>` on `/api/*` (the Next
app sends it when its environment has the same value). Downloads share the same `MUSIC_DIR` and hiro
queue as Slack.

### Next.js web app (amp-api)

A Next.js 16 app (TypeScript + Tailwind CSS v4) in the repo root adds catalog search (songs/albums),
your Apple Music playlists, playlist creation/import, and adding tracks to playlists, using the same
undocumented web `amp-api` approach as gamdl. It proxies downloads to the Python service on `27822`
(same hiro queue/Slack bot stay untouched).

**Auth — gamdl-style cookies:**

1. Log in at `music.apple.com` and export cookies in Netscape format (Firefox "Export Cookies" or
   Chromium "Get cookies.txt LOCALLY").
2. Save as `config/cookies.txt` (folder is gitignored).
3. On first request the app extracts the `media-user-token` cookie, discovers the web-player
   developer token, and caches both in `config/apple-auth.json` (mode 0600, gitignored). Re-export
   `cookies.txt` if Apple rejects the session.

**Run:**

```bash
npm install
# .env: DOWNLOADER_URL=https://<tailscale-fqdn>:27822  (and optional APPLE_STOREFRONT=us)
npm run build
npm start            # add -H <tailscale-ip> -p 3000 to bind the tailnet
```

Routes: `/` (Home) catalog search for songs and albums plus Recommended (saved songs) with download
buttons; `/playlists` saved playlists plus playlist creation; `/playlists/<id>` playlist tracks, add
songs, and downloads. `npm test` runs the Node unit tests, `npm run test:browser` runs Vitest
browser component tests, and `npm run test:e2e` runs Playwright. See
[CONTRIBUTING.md](CONTRIBUTING.md) for test layout and naming rules.

Note: amp-api playlist mutations (`POST /v1/me/library/playlists`, `.../tracks`) are undocumented
and may need header tweaks if Apple changes them; library items only show a download button when a
catalog link/id is available.

Playlist sharing: admins see a **Share playlist** panel on a playlist page and can grant/revoke
access for any user (`GET/POST /api/playlists/<id>/access`). Shared users see/open/download that
playlist (read-only; add/delete remains owner/admin).

Playlist ZIP download: each playlist page has a **Download ZIP** button
(`GET /api/playlists/<id>/download`) that streams a zip containing the tracks available in
`MUSIC_DIR`, a `<playlist name>.m3u8` playlist file pointing at them, and `missing.txt` when some
tracks have not been downloaded yet.

Device download: a **Save** icon next to song download buttons streams the already-downloaded file
from `MUSIC_DIR` (`/mnt/storage/apple-music`) through authenticated `GET /api/file?title=&artist=`
as a browser attachment (resolved by normalized `artist - title` filename, rescanned on miss; 30s
index cache).

Spotify import: on `/playlists`, paste a public Spotify playlist link/URI/ID and pick **New
playlist** or an existing playlist; each Spotify track is matched via Apple catalog search and added
in batches (toast shows matched/total). Without `SPOTIFY_CLIENT_ID`/`SPOTIFY_CLIENT_SECRET` it reads
Spotify's public embed page (first 50 tracks); setting free Spotify Web API client credentials
enables full playlists up to 200 tracks. A playlist can be deleted from its detail page
(`DELETE /api/playlists/<id>`, confirmation required).

Caching: search/library/playlist API responses are cached in memory for `APPLE_CACHE_TTL_MS`
(default 5 min). The Playlists page has a **Sync** button that forces a refresh
(`/api/library?refresh=1`); creating a playlist or adding a track invalidates the library/playlist
cache automatically.

Multi-user auth (MongoDB): the Next app has app-level accounts (`admin` / `user`) over the single
shared Apple Music session. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` (6+ chars) in `.env` and run
`npm run seed-admin` to create/update the admin account (idempotent); admins manage other accounts
at `/admin/users`. Accounts created from the platform are always `user` role; admin accounts only
come from `.env` seeding and cannot be disabled, deleted, or role-changed from the UI/API. Playlists
created or imported via the web app are tagged with their owner in the `playlists` collection —
members only see/modify/delete their own playlists, while admins see all (untagged Apple playlists
are admin-only). Passwords use scrypt; sessions are random tokens stored hashed in Mongo with an
httpOnly cookie. Requires `MONGODB_URI` and `MONGODB_DB` in `.env`.

Login rate limiting: failed logins are throttled per username (20 failures / 15 min by default;
returns `429` with `Retry-After`). When the Next app runs behind a trusted reverse proxy that
overwrites `x-forwarded-for` with the real client IP (for example Tailscale Serve, nginx, or Caddy),
set `TRUST_PROXY=1` to additionally enforce per-client limits (5 failures per client+username, 20
per client per 15 min). Only enable `TRUST_PROXY` when a proxy sets and overwrites that header —
clients connecting directly can spoof `x-forwarded-for`.

Downloads tracking: downloads started from the web app are recorded in Mongo `downloads` (`jobId`,
owner, title/artist/kind, status) and shown at `/downloads` (users see their own, admins see all
with owner names); active jobs refresh from the Python downloader and completed songs offer
Save-to-device. Deleting a user also removes their `sharedWith` access from playlists. Password
management: click your username in the nav to change your own password (POST `/api/auth/password`);
admins can reset a user's password from `/admin/users`.

Session expiry: when amp-api returns 401/403, the Next app calls `POST /api/notify` on the Python
service, which DMs `SLACK_NOTIFY_USER` once per expired token. Set `SLACK_NOTIFY_USER` to your Slack
member ID (Slack profile → more → Copy member ID) and ensure the bot has `im:write` (reinstall via
`/slack/install` if using OAuth, or add the scope to the Slack app for static tokens).
