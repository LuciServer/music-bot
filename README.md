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

To install from Slack's consent screen instead, set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and `SLACK_APP_TOKEN`. The bot binds the Tailscale IP (`tailscale ip -4`) on `SLACK_OAUTH_PORT` (default `27821`), fetches/renews its TLS certificate with `tailscale cert` (run `sudo tailscale set --operator=$USER` once), and serves `https://<tailscale-fqdn>:27821/slack/install` and `/slack/oauth_redirect`. It stores each workspace's bot token in `SLACK_INSTALLATIONS_FILE` (`~/.config/music-bot/installations.json`, mode 0600), and `_authorize` resolves it by `team_id`. Register `https://<tailscale-fqdn>:27821/slack/oauth_redirect` as a Redirect URL and enable distribution in the Slack app. `SLACK_OAUTH_HOST`, `SLACK_OAUTH_CERT`, `SLACK_OAUTH_KEY`, and `SLACK_REDIRECT_URI` are optional overrides.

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
