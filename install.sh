#!/bin/bash

# Ensure the script is run as root
if [ "$EUID" -ne 0 ]; then
  echo "Please run as root (use sudo)"
  exit
fi

# Get the directory where the script is located
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
USER_HOME=$(eval echo ~${SUDO_USER:-$USER})

echo "Installing MusicBot Systemd Service..."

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
