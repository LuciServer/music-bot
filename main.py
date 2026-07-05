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

import time

def run_amdl(url, say, client, channel_id, ts):
    try:
        # Run amdl asynchronously, stream stdout
        process = subprocess.Popen(
            ["amdl", url],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1
        )
        
        last_update_time = time.time()
        output_buffer = []
        last_progress = -1
        
        for line in iter(process.stdout.readline, ''):
            output_buffer.append(line)
            
            # Try to extract progress, e.g., "55%"
            match = re.search(r'(\d+)%', line)
            if match:
                progress = int(match.group(1))
                now = time.time()
                if progress != last_progress and (now - last_update_time > 2.0):
                    client.chat_update(
                        channel=channel_id,
                        ts=ts,
                        text=f"Starting download... [ {progress}% ]"
                    )
                    last_update_time = now
                    last_progress = progress
                    
        process.stdout.close()
        return_code = process.wait()
        
        full_output = "".join(output_buffer)
        
        if return_code == 0:
            client.chat_update(
                channel=channel_id,
                ts=ts,
                text=f"Download complete! Files are available in the shared Music folder.\nOutput:\n```{full_output}```"
            )
        else:
            client.chat_update(
                channel=channel_id,
                ts=ts,
                text=f"Error during download:\n```{full_output}```"
            )
    except Exception as e:
        client.chat_update(
            channel=channel_id,
            ts=ts,
            text=f"An unexpected error occurred: {e}"
        )

@app.event("app_mention")
def handle_app_mentions(body, say, logger, client):
    event = body.get("event", {})
    text = event.get("text", "")
    channel = event.get("channel")
    logger.info(f"Received mention with text: {text}")

    # Look for "download <url>" pattern
    match = re.search(r"download\s+<?(https?://[^\s>]+)>?", text, re.IGNORECASE)
    
    if match:
        url = match.group(1)
        response = say("Starting download... [ 0% ]")
        message_ts = response["ts"]
        channel_id = response["channel"]
        
        # Start download in a background thread so we don't block the event loop
        thread = threading.Thread(target=run_amdl, args=(url, say, client, channel_id, message_ts))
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
