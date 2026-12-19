# Slack Apple Music Downloader Bot

A Slack bot that allows users to seamlessly search and download tracks and albums from Apple Music directly via Slack mentions. It streams live download progress back to Slack!

## Features
- **Search**: Interactive Slack Block Kit menu powered by the iTunes API (`@MusicBot search Daft Punk`). It includes built-in deduplication for clean results.
- **Download**: Parses Apple Music URLs and initiates background downloads (`@MusicBot download <url>`).
- **Live Progress**: Replaces the Slack message with an active, real-time downloading progress bar. It dynamically updates states (e.g., Downloading, Decrypting, Muxing).
- **Graceful Error Handling**: Reports failed tracks and backend errors from hiro's JSON result to Slack, avoiding API rate limits.

## Prerequisites

- **Python**: 3.10 or higher.
- **Package Manager**: [uv](https://docs.astral.sh/uv/) for fast dependency management.
- **Backend Downloader**: [Hiro](https://github.com/SyngUp/Hiro) installed and logged in (`hiro login --email <your Apple ID>`). No ffmpeg/gpac needed. Download tuning lives in `hiro.toml`; the output root is `MUSIC_DIR`.
- **Slack App Tokens**: 
  - An App-Level Token (`xapp-...`) with `connections:write` (Socket Mode).
  - A Bot Token (`xoxb-...`) with `chat:write` and `app_mentions:read` scopes.

## Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd music-bot
   ```

2. **Configure Environment Variables:**
   Copy the example environment file and fill in your Slack App tokens:
   ```bash
   cp .env.example .env
   ```

### Environment Variables

The bot is highly configurable via the `.env` file. Only the Slack tokens are strictly required.

| Variable | Description | Default |
|----------|-------------|---------|
| `SLACK_APP_TOKEN` | App-Level Token (`xapp-...`) used for Socket Mode. | **Required** |
| `SLACK_BOT_TOKEN` | Bot User OAuth Token (`xoxb-...`) used to call Slack web APIs. | **Required** |
| `LOG_LEVEL` | Logging verbosity (e.g., `INFO`, `DEBUG`). | `INFO` |
| `SEARCH_RESULT_LIMIT` | Max number of items returned in the Slack search dropdown menu. | `10` |
| `HIRO_EXECUTABLE_PATH` | Absolute path to the `hiro` binary. Overrides the automatic PATH search. | Auto-detected |
| `MUSIC_DIR` | Shared music library root (passed to hiro as `-o`). | `/srv/music` |

To serve multiple Slack apps, add more token pairs with `_2`, `_3`, … suffixes (`SLACK_BOT_TOKEN_2` / `SLACK_APP_TOKEN_2`). Each pair gets its own Socket Mode connection; the download queue and library are shared.

For one Slack app installed in multiple workspaces, set one `SLACK_APP_TOKEN` and one `SLACK_BOT_TOKEN_T<team_id>` per workspace (e.g. `SLACK_BOT_TOKEN_T01234567=xoxb-...`). Bolt resolves the right bot token per event via `team_id`.

To install from Slack's consent screen instead, set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_APP_TOKEN`, and `SLACK_REDIRECT_URI`. The bot then serves `/slack/install` and `/slack/oauth_redirect` on `127.0.0.1:SLACK_OAUTH_PORT` (default `27821`), stores each workspace's bot token in `SLACK_INSTALLATIONS_FILE` (`~/.config/music-bot/installations.json`, mode 0600), and `_authorize` resolves it by `team_id`. Expose that port over HTTPS, register `https://<host>/slack/oauth_redirect` as a Redirect URL, and enable distribution in the Slack app. To serve HTTPS directly without a reverse proxy, set `SLACK_OAUTH_HOST` (e.g. your Tailscale IP) plus `SLACK_OAUTH_CERT` and `SLACK_OAUTH_KEY` (from `tailscale cert <host>`).

3. **Install Dependencies (Development):**
   You can run the bot directly during development using `uv`:
   ```bash
   uv run main.py
   ```

## Production Deployment (Systemd)

We provide a convenient bash script to automatically configure and start the bot as an independent background service on Linux using Systemd.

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

- **To download via URL:**
  `@MusicBot download https://music.apple.com/...`
- **To search for music:**
  `@MusicBot search <query>`
