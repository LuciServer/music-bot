import logging
import os
import re
import threading
import subprocess

from dotenv import load_dotenv
from slack_bolt import App
from slack_bolt.adapter.socket_mode import SocketModeHandler

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Load environment variables
load_dotenv()

# Initialize the app with the bot token
app = App(token=os.environ.get("SLACK_BOT_TOKEN"))

def run_amdl(url, say):
    try:
        # Run amdl asynchronously
        process = subprocess.run(
            ["amdl", url],
            capture_output=True,
            text=True,
            check=True
        )
        say(f"Download complete! Files are available in the shared Music folder.\nOutput:\n```{process.stdout}```")
    except subprocess.CalledProcessError as e:
        say(f"Error during download:\n```{e.stderr}```")
    except Exception as e:
        say(f"An unexpected error occurred: {e}")

@app.event("app_mention")
def handle_app_mentions(body, say, logger):
    event = body.get("event", {})
    text = event.get("text", "")
    logger.info(f"Received mention with text: {text}")

    # Look for "download <url>" pattern
    match = re.search(r"download\s+<?(https?://[^\s>]+)>?", text, re.IGNORECASE)
    
    if match:
        url = match.group(1)
        say("Starting download...")
        # Start download in a background thread so we don't block the event loop
        thread = threading.Thread(target=run_amdl, args=(url, say))
        thread.start()
    else:
        say("Hi there! I didn't recognize that command. Try `@MusicBot download <apple-music-url>`")

if __name__ == "__main__":
    # Initialize SocketModeHandler with the app-level token
    app_token = os.environ.get("SLACK_APP_TOKEN")
    if not app_token:
        logger.error("SLACK_APP_TOKEN is not set.")
        exit(1)

    logger.info("Starting Socket Mode Handler...")
    handler = SocketModeHandler(app, app_token)
    handler.start()
