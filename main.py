import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request

from dotenv import load_dotenv
from slack_bolt import App
from slack_bolt.adapter.socket_mode import SocketModeHandler
from slack_bolt.authorization import AuthorizeResult

load_dotenv()

log_level = (os.environ.get("LOG_LEVEL") or "INFO").upper()
logging.basicConfig(level=getattr(logging, log_level, logging.INFO))
logger = logging.getLogger(__name__)

_bot_token = os.environ.get("SLACK_BOT_TOKEN")
app = App(token=_bot_token) if _bot_token else None

HIRO_CONFIG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hiro.toml")
MUSIC_DIR = os.environ.get("MUSIC_DIR") or "/srv/music"
# Serialize runs: hiro has no cross-process lock for its shared session state.
_HIRO_LOCK = threading.Lock()


def _overall_progress(track_pos, track_total, pct, last):
    """Map per-track segment progress to whole-run progress (monotonic)."""
    if track_total <= 0:
        return pct
    overall = int(((track_pos - 1) + pct / 100) / track_total * 100)
    return max(overall, last)


def _run_once(hiro_path, url, client, channel_id, ts):
    """Run hiro once, streaming progress. Returns (return_code, stdout, stderr_tail)."""
    with tempfile.TemporaryFile(mode="w+") as stdout_file:
        process = subprocess.Popen(
            [
                hiro_path,
                "--config",
                HIRO_CONFIG,
                "run",
                "--json",
                "-o",
                MUSIC_DIR,
                url,
            ],
            stdout=stdout_file,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )

        last_update_time = time.time()
        last_progress = -1
        track_pos = 0
        track_total = 0
        current_state = "Starting..."
        stderr_tail = []

        for line in iter(process.stderr.readline, ""):
            stderr_tail.append(line)
            if len(stderr_tail) > 40:
                stderr_tail.pop(0)
            lower_line = line.lower()

            if "segments:" in lower_line or "downloading" in lower_line:
                current_state = "Downloading"
            elif "decrypt" in lower_line:
                current_state = "Decrypting"
            elif "done: wrote" in lower_line:
                current_state = "Finishing"

            track_match = re.search(r"track (\d+)/(\d+)", line)
            if track_match:
                track_pos = int(track_match.group(1))
                track_total = int(track_match.group(2))

            match = re.search(r"(\d+)%", line)
            if match:
                progress = _overall_progress(
                    track_pos, track_total, int(match.group(1)), last_progress
                )
                now = time.time()
                if progress != last_progress and now - last_update_time > 2.0:
                    try:
                        client.chat_update(
                            channel=channel_id,
                            ts=ts,
                            text=f"{current_state}... [ {progress}% ]",
                        )
                    except Exception:
                        pass  # Ignore Slack rate-limit/network errors.
                    last_update_time = now
                    last_progress = progress

        process.stderr.close()
        return_code = process.wait()
        stdout_file.seek(0)
        return return_code, stdout_file.read(), stderr_tail


def _summarize(return_code, stdout_text, stderr_tail):
    """Turn one hiro run into (result, out_dir, new, present, errors)."""
    result = None
    try:
        result = json.loads(stdout_text) if stdout_text.strip() else None
    except ValueError:
        result = None

    out_dir = MUSIC_DIR
    new = 0
    present = 0
    errors = []
    if isinstance(result, dict):
        out_dir = result.get("output_dir") or out_dir
        if result.get("output"):
            out_dir = os.path.dirname(str(result["output"])) or out_dir
            new = 1
        new = int(result.get("succeeded_count") or new)
        for item in result.get("failed") or []:
            if not isinstance(item, dict):
                continue
            label = item.get("title") or item.get("url") or "track"
            error = str(item.get("error") or item.get("error_type") or "failed")
            if "already exists" in error:
                present += 1  # hiro refuses existing files; count as downloaded.
            else:
                errors.append(f"{label}: {error}")
    elif return_code != 0:
        # Single-track failures exit non-zero with no JSON on stdout.
        present = sum(1 for line in stderr_tail if "already exists" in line)
        if not present:
            errors = [line.strip() for line in stderr_tail if line.strip()][-10:]
    return result, out_dir, new, present, errors


def _write_playlist_m3u8(result, music_dir):
    """Write playlists/<title>.m3u8 pointing at album files."""
    try:
        collection = result.get("collection") or {}
        raw_title = str(collection.get("title") or "")
        title = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw_title).strip()
        items = []
        for key in ("succeeded", "failed"):
            for item in result.get(key) or []:
                if not isinstance(item, dict) or not item.get("output"):
                    continue
                error_text = str(item.get("error") or "")
                if key == "failed" and "already exists" not in error_text:
                    continue
                items.append(item)
        if not title or not items:
            return
        items.sort(key=lambda item: int(item.get("index") or 0))
        playlists_dir = os.path.join(music_dir, "playlists")
        os.makedirs(playlists_dir, exist_ok=True)
        lines = ["#EXTM3U"]
        for item in items:
            rel = os.path.relpath(item["output"], playlists_dir)
            lines.append(f"#EXTINF:-1,{item.get('title') or ''}")
            lines.append(rel.replace(os.sep, "/"))
        path = os.path.join(playlists_dir, f"{title}.m3u8")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
    except Exception as e:
        logger.warning(f"Playlist m3u8 write failed: {e}")


def run_hiro(url, say, client, channel_id, ts):
    try:
        hiro_env_path = os.environ.get("HIRO_EXECUTABLE_PATH")
        if hiro_env_path:
            hiro_path = os.path.expanduser(hiro_env_path)
        else:
            hiro_path = shutil.which("hiro") or os.path.expanduser("~/.local/bin/hiro")

        with _HIRO_LOCK:
            summary = None
            attempts = 0
            for attempt in range(2):
                attempts = attempt + 1
                return_code, stdout_text, stderr_tail = _run_once(
                    hiro_path, url, client, channel_id, ts
                )
                summary = _summarize(return_code, stdout_text, stderr_tail)
                if not summary[4]:
                    break
                if attempt == 0:
                    logger.info(f"Retrying {url} after failure: {summary[4][0]}")

        result, out_dir, new, present, errors = summary
        retried = attempts > 1

        collection = result.get("collection") or {} if isinstance(result, dict) else {}
        if collection.get("kind") == "playlist":
            _write_playlist_m3u8(result, MUSIC_DIR)

        if errors:
            message = "\n".join(errors)[-2000:] or "unknown error (see bot logs)"
            text = f"❌ Download failed!\n```{message}```"
        elif retried:
            text = f"✅ Download complete after retry. Files are in `{out_dir}`."
        elif return_code == 0 and result is not None:
            text = f"✅ Download complete! Files are in `{out_dir}`."
        elif new or present:
            counts = []
            if new:
                counts.append(f"{new} new")
            if present:
                counts.append(f"{present} already present")
            summary_text = ", ".join(counts)
            text = f"✅ Download complete ({summary_text}). Files are in `{out_dir}`."
        else:
            text = "❌ Download failed!\n```unknown error (see bot logs)```"
        client.chat_update(channel=channel_id, ts=ts, text=text)
    except Exception as e:
        client.chat_update(
            channel=channel_id,
            ts=ts,
            text=f"An unexpected error occurred: {str(e)[:500]}",
        )


def perform_search(query, say):
    try:
        search_limit = int(os.environ.get("SEARCH_RESULT_LIMIT") or 10)
        api_url = (
            "https://itunes.apple.com/search"
            f"?term={urllib.parse.quote(query)}&limit={search_limit}&media=music"
        )
        with urllib.request.urlopen(api_url) as response:
            data = json.loads(response.read().decode())

        results = data.get("results", [])
        if not results:
            say(f"No results found for '{query}'.")
            return

        options = []
        seen_texts = set()

        for item in results:
            name = item.get("collectionName") or item.get("trackName") or "Unknown"
            artist = item.get("artistName", "Unknown")
            item_url = item.get("trackViewUrl") or item.get("collectionViewUrl")

            if item_url and len(options) < search_limit:
                text = f"{name} - {artist}"
                if len(text) > 75:
                    text = text[:72] + "..."
                if text not in seen_texts:
                    seen_texts.add(text)
                    options.append(
                        {
                            "text": {"type": "plain_text", "text": text},
                            "value": item_url,
                        }
                    )

        if not options:
            say("Could not find any downloadable links for that query.")
            return

        blocks = [
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": (
                        f"Found results for *{query}*. Please select one to download:"
                    ),
                },
            },
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "static_select",
                        "placeholder": {"type": "plain_text", "text": "Select an item"},
                        "options": options,
                        "action_id": "select_search_result",
                    }
                ],
            },
        ]
        say(blocks=blocks, text="Search results")
    except Exception as e:
        logger.error(f"Search error: {e}")
        say(f"Error performing search: {e}")


def handle_search_selection(ack, body, say, client):
    ack()

    url = body["actions"][0]["selected_option"]["value"]
    channel_id = body["container"]["channel_id"]
    message_ts = body["container"]["message_ts"]

    client.chat_update(
        channel=channel_id,
        ts=message_ts,
        text="Starting download... [ 0% ]",
        blocks=[],
    )

    thread = threading.Thread(
        target=run_hiro, args=(url, say, client, channel_id, message_ts)
    )
    thread.start()


def handle_app_mentions(body, say, logger, client):
    event = body.get("event", {})
    text = event.get("text", "")

    if event.get("subtype") or event.get("bot_id"):
        return

    logger.info(f"Received message with text: {text}")

    download_match = re.search(
        r"download\s+<?(https?://[^\s>|]+)(?:\|[^\s>]*)?>?", text, re.IGNORECASE
    )
    search_match = re.search(r"search\s+(.+)", text, re.IGNORECASE)

    if download_match:
        url = download_match.group(1)
        response = say("Starting download... [ 0% ]")
        message_ts = response["ts"]
        channel_id = response["channel"]

        # Background thread so the event handler does not block.
        thread = threading.Thread(
            target=run_hiro, args=(url, say, client, channel_id, message_ts)
        )
        thread.start()
    elif search_match:
        query = search_match.group(1).strip()
        query = re.sub(r"<[^>]+>|@MusicBot", "", query).strip()
        perform_search(query, say)
    else:
        say(
            "Hi there! I didn't recognize that command. "
            "Try `@MusicBot download <url>` or `@MusicBot search <query>`"
        )


def _register_handlers(target_app):
    target_app.action("select_search_result")(handle_search_selection)
    target_app.event("app_mention")(handle_app_mentions)
    target_app.event("message")(handle_app_mentions)


if app is not None:
    _register_handlers(app)


def _slack_credentials():
    """Return (bot_token, app_token) pairs from env: base pair + _2, _3, ..."""
    pairs = []
    index = 1
    while True:
        suffix = "" if index == 1 else f"_{index}"
        bot_token = os.environ.get(f"SLACK_BOT_TOKEN{suffix}")
        app_token = os.environ.get(f"SLACK_APP_TOKEN{suffix}")
        if not bot_token or not app_token:
            break
        pairs.append((bot_token, app_token))
        index += 1
    return pairs


def _workspace_tokens():
    """Map team_id -> bot token from SLACK_BOT_TOKEN_T<team_id> env vars."""
    prefix = "SLACK_BOT_TOKEN_"
    tokens = {}
    for key, value in os.environ.items():
        suffix = key[len(prefix) :] if key.startswith(prefix) else ""
        if suffix and not suffix.isdigit() and value:
            tokens[suffix] = value
    return tokens


def _authorize(context):
    token = _workspace_tokens().get(context.team_id)
    if not token:
        raise ValueError(f"No bot token for workspace {context.team_id}")
    return AuthorizeResult(
        enterprise_id=context.enterprise_id,
        team_id=context.team_id,
        bot_token=token,
    )


if __name__ == "__main__":
    workspace_tokens = _workspace_tokens()
    if workspace_tokens:
        app_token = os.environ.get("SLACK_APP_TOKEN")
        if not app_token:
            logger.error("SLACK_APP_TOKEN is not set.")
            exit(1)
        multi_app = App(authorize=_authorize)
        _register_handlers(multi_app)
        handlers = [SocketModeHandler(multi_app, app_token)]
        logger.info(f"Starting Socket Mode for {len(workspace_tokens)} workspace(s)...")
    else:
        credentials = _slack_credentials()
        if not credentials:
            logger.error("SLACK_BOT_TOKEN and SLACK_APP_TOKEN are not set.")
            exit(1)
        handlers = []
        for index, (bot_token, app_token) in enumerate(credentials):
            if (
                index == 0
                and bot_token == os.environ.get("SLACK_BOT_TOKEN")
                and app is not None
            ):
                target_app = app
            else:
                target_app = App(token=bot_token)
                _register_handlers(target_app)
            handlers.append(SocketModeHandler(target_app, app_token))
        logger.info(f"Starting {len(handlers)} Socket Mode handler(s)...")

    for handler in handlers:
        handler.connect()
    while True:
        time.sleep(1)
