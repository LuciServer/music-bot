# Slack Apple Music Downloader Bot

A dedicated Slack bot that automates the downloading of Apple Music tracks, albums, or playlists using the `amdl` (Apple Music Downloader) backend. The bot acts as a bridge between Slack users and the local `amdl` binary on the server.

## Features

- **Direct Downloads:** Provide an Apple Music URL to start downloading immediately.
- **Search:** Search for music directly within Slack and select interactive results.
- **Live Progress:** View real-time download progress directly in the Slack message.
- **Asynchronous Execution:** Handles multiple downloads smoothly in the background.

## Prerequisites

- **Python:** 3.9 or higher
- **Backend Downloader:** The Go-based `apple-music-downloader` binary must be installed and configured for the `lucikritz` user.
- **Slack App Tokens:** 
  - An App-Level Token (`xapp-...`) with `connections:write` (Socket Mode).
  - A Bot Token (`xoxb-...`) with `chat:write` and `app_mentions:read` scopes.

## Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd music-bot
   ```

2. **Set up the virtual environment:**
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```

3. **Configure Environment Variables:**
   Create a `.env` file in the root directory:
   ```env
   SLACK_APP_TOKEN=xapp-...
   SLACK_BOT_TOKEN=xoxb-...
   ```

4. **Systemd Service Setup:**
   The bot is designed to run as a background service under the `lucikritz` user to access the user's `amdl` configuration.
   Create a systemd service file (e.g., `/etc/systemd/system/musicbot.service`):
   ```ini
   [Unit]
   Description=Slack Music Bot
   After=network.target

   [Service]
   User=lucikritz
   WorkingDirectory=/opt/musicbot
   ExecStart=/opt/musicbot/venv/bin/python main.py
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```
   Enable and start the service:
   ```bash
   sudo systemctl enable musicbot
   sudo systemctl start musicbot
   ```

## Usage

Tag the bot in any channel it has been invited to:

- **To download via URL:**
  `@MusicBot download https://music.apple.com/...`
- **To search for music:**
  `@MusicBot search <query>`

Files will be downloaded to the shared network storage (`/mnt/SharedMusic`).
