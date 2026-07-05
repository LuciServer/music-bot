import logging
import os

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

@app.event("app_mention")
def handle_app_mentions(body, say, logger):
    logger.info(body)
    say("Hi there!")

if __name__ == "__main__":
    # Initialize SocketModeHandler with the app-level token
    app_token = os.environ.get("SLACK_APP_TOKEN")
    if not app_token:
        logger.error("SLACK_APP_TOKEN is not set.")
        exit(1)

    logger.info("Starting Socket Mode Handler...")
    handler = SocketModeHandler(app, app_token)
    handler.start()
