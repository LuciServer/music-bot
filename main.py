import logging
import os
import re
import threading
import subprocess

from dotenv import load_dotenv
from slack_bolt import App
from slack_bolt.adapter.socket_mode import SocketModeHandler

# Load environment variables first
from dotenv import load_dotenv
load_dotenv()

# Configure logging dynamically
log_level = (os.environ.get("LOG_LEVEL") or "INFO").upper()
logging.basicConfig(level=getattr(logging, log_level, logging.INFO))
logger = logging.getLogger(__name__)

# Initialize the app with the bot token
app = App(token=os.environ.get("SLACK_BOT_TOKEN"))

import time

def run_amdl(url, say, client, channel_id, ts):
    try:
        import shutil
        import os
        
        amdl_env_path = os.environ.get("AMDL_EXECUTABLE_PATH")
        if amdl_env_path:
            amdl_path = amdl_env_path
        else:
            amdl_path = shutil.which("amdl") or os.path.expanduser("~/.local/bin/amdl")
        
        # Run amdl asynchronously, stream stdout
        process = subprocess.Popen(
            [amdl_path, url],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1
        )
        
        last_update_time = time.time()
        output_buffer = []
        last_progress = -1
        current_state = "Starting..."
        
        for line in iter(process.stdout.readline, ''):
            output_buffer.append(line)
            lower_line = line.lower()
            
            # Update state based on keywords
            if "downloading" in lower_line:
                current_state = "Downloading"
            elif "decrypting" in lower_line:
                current_state = "Decrypting"
            elif "muxing" in lower_line or "merging" in lower_line:
                current_state = "Muxing"
            
            # Catch critical amdl errors that cause it to hang
            if "unavailable" in lower_line or "exception:" in lower_line or "invalid ckc" in lower_line:
                process.kill()
                try:
                    client.chat_update(
                        channel=channel_id,
                        ts=ts,
                        text=f"❌ Download failed! (Bot caught a fatal error)\nReason: `{line.strip()}`"
                    )
                except Exception:
                    pass
                return
                
            # Try to extract progress, e.g., "55%"
            match = re.search(r'(\d+)%', line)
            if match:
                progress = int(match.group(1))
                now = time.time()
                if progress != last_progress and (now - last_update_time > 2.0):
                    try:
                        client.chat_update(
                            channel=channel_id,
                            ts=ts,
                            text=f"{current_state}... [ {progress}% ]"
                        )
                    except Exception:
                        pass # Ignore intermittent network/rate limit errors
                    last_update_time = now
                    last_progress = progress
                    
        process.stdout.close()
        return_code = process.wait()
        
        full_output = "".join(output_buffer)
        # Truncate to avoid Slack's 4000 character limit
        if len(full_output) > 2500:
            full_output = "...(truncated)...\n" + full_output[-2500:]
            
        if return_code == 0 and "Errors: 0" in full_output:
            client.chat_update(
                channel=channel_id,
                ts=ts,
                text=f"✅ Download complete! Files are available in the shared Music folder."
            )
        else:
            client.chat_update(
                channel=channel_id,
                ts=ts,
                text=f"❌ Download failed!\nOutput:\n```{full_output}```"
            )
    except Exception as e:
        client.chat_update(
            channel=channel_id,
            ts=ts,
            text=f"An unexpected error occurred: {str(e)[:500]}"
        )

import urllib.request
import urllib.parse
import json

def perform_search(query, say):
    try:
        search_limit = int(os.environ.get("SEARCH_RESULT_LIMIT") or 10)
        url = f"https://itunes.apple.com/search?term={urllib.parse.quote(query)}&limit={search_limit}&media=music"
        with urllib.request.urlopen(url) as response:
            data = json.loads(response.read().decode())
        
        results = data.get("results", [])
        if not results:
            say(f"No results found for '{query}'.")
            return
            
        options = []
        seen_texts = set()
        
        for item in results:
            # Prefer album names, fallback to track name
            name = item.get("collectionName") or item.get("trackName") or "Unknown"
            artist = item.get("artistName", "Unknown")
            # Prefer trackViewUrl, fallback to collectionViewUrl
            item_url = item.get("trackViewUrl") or item.get("collectionViewUrl")
            
            if item_url and len(options) < search_limit:
                text = f"{name} - {artist}"
                # Slack block text limit is 75 chars for select options
                if len(text) > 75:
                    text = text[:72] + "..."
                    
                if text not in seen_texts:
                    seen_texts.add(text)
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
@app.event("message")
def handle_app_mentions(body, say, logger, client):
    event = body.get("event", {})
    text = event.get("text", "")
    channel = event.get("channel")
    
    # Ignore message edit/delete events or bot's own messages
    if event.get("subtype") or event.get("bot_id"):
        return
        
    logger.info(f"Received message with text: {text}")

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
