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

import urllib.request
import urllib.parse
import json

def perform_search(query, say):
    try:
        url = f"https://itunes.apple.com/search?term={urllib.parse.quote(query)}&limit=10"
        with urllib.request.urlopen(url) as response:
            data = json.loads(response.read().decode())
        
        results = data.get("results", [])
        if not results:
            say(f"No results found for '{query}'.")
            return
            
        options = []
        for item in results:
            # Prefer album names, fallback to track name
            name = item.get("collectionName") or item.get("trackName") or "Unknown"
            artist = item.get("artistName", "Unknown")
            # Prefer trackViewUrl, fallback to collectionViewUrl
            item_url = item.get("trackViewUrl") or item.get("collectionViewUrl")
            
            if item_url and len(options) < 10:
                text = f"{name} - {artist}"
                # Slack block text limit is 75 chars for select options
                if len(text) > 75:
                    text = text[:72] + "..."
                options.append({
                    "text": {
                        "type": "plain_text",
                        "text": text
                    },
                    "value": item_url
                })
                
        if not options:
            say("Could not find any downloadable links for that query.")
            return

        blocks = [
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"Found results for *{query}*. Please select one to download:"
                }
            },
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "static_select",
                        "placeholder": {
                            "type": "plain_text",
                            "text": "Select an item",
                        },
                        "options": options,
                        "action_id": "select_search_result"
                    }
                ]
            }
        ]
        say(blocks=blocks, text="Search results")
    except Exception as e:
        logger.error(f"Search error: {e}")
        say(f"Error performing search: {e}")

@app.action("select_search_result")
def handle_search_selection(ack, body, say, client):
    ack()
    
    # Extract the selected URL
    action = body["actions"][0]
    url = action["selected_option"]["value"]
    
    # Remove the interactive blocks and replace with downloading text
    channel_id = body["container"]["channel_id"]
    message_ts = body["container"]["message_ts"]
    
    client.chat_update(
        channel=channel_id,
        ts=message_ts,
        text="Starting download... [ 0% ]",
        blocks=[]  # Clear blocks
    )
    
    # Start download
    thread = threading.Thread(target=run_amdl, args=(url, say, client, channel_id, message_ts))
    thread.start()

@app.event("app_mention")
def handle_app_mentions(body, say, logger, client):
    event = body.get("event", {})
    text = event.get("text", "")
    channel = event.get("channel")
    logger.info(f"Received mention with text: {text}")

    download_match = re.search(r"download\s+<?(https?://[^\s>]+)>?", text, re.IGNORECASE)
    search_match = re.search(r"search\s+(.+)", text, re.IGNORECASE)
    
    if download_match:
        url = download_match.group(1)
        response = say("Starting download... [ 0% ]")
        message_ts = response["ts"]
        channel_id = response["channel"]
        
        # Start download in a background thread so we don't block the event loop
        thread = threading.Thread(target=run_amdl, args=(url, say, client, channel_id, message_ts))
        thread.start()
    elif search_match:
        query = search_match.group(1).strip()
        # Clean up < > brackets if slack auto-linked anything in the query
        query = re.sub(r'<[^>]+>|@MusicBot', '', query).strip()
        perform_search(query, say)
    else:
        say("Hi there! I didn't recognize that command. Try `@MusicBot download <url>` or `@MusicBot search <query>`")

if __name__ == "__main__":
    # Initialize SocketModeHandler with the app-level token
    app_token = os.environ.get("SLACK_APP_TOKEN")
    if not app_token:
        logger.error("SLACK_APP_TOKEN is not set.")
        exit(1)

    logger.info("Starting Socket Mode Handler...")
    handler = SocketModeHandler(app, app_token)
    handler.start()
