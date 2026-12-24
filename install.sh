#!/bin/bash

# Ensure the script is run as root
if [ "$EUID" -ne 0 ]; then
  echo "Please run as root (use sudo)"
  exit 1
fi

# Get the directory where the script is located
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
USER_HOME=$(eval echo ~${SUDO_USER:-$USER})

echo "Checking prerequisites..."

# 1. Check if uv is installed for the user
if ! sudo -u "${SUDO_USER:-$USER}" bash -c 'command -v uv >/dev/null 2>&1 || [ -f "$HOME/.local/bin/uv" ]'; then
  echo "❌ Error: 'uv' is not installed."
  echo "Please install uv: curl -LsSf https://astral.sh/uv/install.sh | sh"
  exit 1
fi

# 2. Check if hiro is installed
if ! sudo -u "${SUDO_USER:-$USER}" bash -c 'command -v hiro >/dev/null 2>&1 || [ -f "$HOME/.local/bin/hiro" ]'; then
  echo "❌ Error: 'hiro' is not installed or not in PATH."
  echo "Please install it: pipx install git+https://github.com/SyngUp/Hiro"
  exit 1
fi

# 3. Create the shared music folder and hand it to the service user
mkdir -p /srv/music
chown "${SUDO_USER:-$USER}": /srv/music

# Warn if hiro has no logged-in session yet
if [ ! -f "$USER_HOME/.hiro/state/session.json" ]; then
  echo "⚠️  hiro is not logged in yet. Run: hiro login --email <your Apple ID>"
fi

# 4. Check if .env exists
if [ ! -f "$DIR/.env" ]; then
  echo "❌ Error: .env file not found in $DIR!"
  echo "Please copy .env.example to .env and configure your Slack tokens."
  exit 1
fi

echo "✅ All prerequisites met! Installing MusicBot Systemd Service..."

# Create the systemd service file
cat <<EOF > /etc/systemd/system/music-bot.service
[Unit]
Description=MusicBot Slack Service
After=network.target

[Service]
Type=simple
User=${SUDO_USER:-$USER}
WorkingDirectory=$DIR
# Assuming uv is installed in ~/.local/bin/uv (default script install)
ExecStart=$USER_HOME/.local/bin/uv run main.py
Restart=always
RestartSec=5
# Load environment variables
EnvironmentFile=$DIR/.env

[Install]
WantedBy=multi-user.target
EOF

# Reload systemd, enable, and start the service
echo "Reloading systemd daemon..."
systemctl daemon-reload

echo "Enabling music-bot to start on boot..."
systemctl enable music-bot

echo "Starting music-bot service..."
systemctl start music-bot

echo ""
echo "✅ MusicBot installed and running in the background!"
echo "Check status anytime with: sudo systemctl status music-bot"
echo "View live logs with: sudo journalctl -fu music-bot"
