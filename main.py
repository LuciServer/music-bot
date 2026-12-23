import html
import json
import logging
import os
import re
import secrets
import shutil
import ssl
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from dotenv import load_dotenv
from slack_bolt import App
from slack_bolt.adapter.socket_mode import SocketModeHandler
from slack_bolt.authorization import AuthorizeResult
from slack_sdk import WebClient

load_dotenv()

log_level = (os.environ.get("LOG_LEVEL") or "INFO").upper()
logging.basicConfig(level=getattr(logging, log_level, logging.INFO))
logger = logging.getLogger(__name__)

_bot_token = os.environ.get("SLACK_BOT_TOKEN")
_oauth_env = bool(
    os.environ.get("SLACK_CLIENT_ID") and os.environ.get("SLACK_CLIENT_SECRET")
)
app = App(token=_bot_token) if _bot_token and not _oauth_env else None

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


def _run_once(hiro_path, url, on_progress):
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
                    on_progress(current_state, progress)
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


def _hiro_path():
    hiro_env_path = os.environ.get("HIRO_EXECUTABLE_PATH")
    if hiro_env_path:
        return os.path.expanduser(hiro_env_path)
    return shutil.which("hiro") or os.path.expanduser("~/.local/bin/hiro")


def _download(url, on_progress):
    """Run hiro with one retry.

    Returns (rc, result, out_dir, new, present, errors, retried).
    """
    with _HIRO_LOCK:
        summary = None
        attempts = 0
        for attempt in range(2):
            attempts = attempt + 1
            return_code, stdout_text, stderr_tail = _run_once(
                _hiro_path(), url, on_progress
            )
            summary = _summarize(return_code, stdout_text, stderr_tail)
            if not summary[4]:
                break
            if attempt == 0:
                logger.info(f"Retrying {url} after failure: {summary[4][0]}")

    result, out_dir, new, present, errors = summary
    collection = result.get("collection") or {} if isinstance(result, dict) else {}
    if collection.get("kind") == "playlist":
        _write_playlist_m3u8(result, MUSIC_DIR)
    return return_code, result, out_dir, new, present, errors, attempts > 1


def run_hiro(url, say, client, channel_id, ts):
    def on_progress(state, progress):
        try:
            client.chat_update(
                channel=channel_id, ts=ts, text=f"{state}... [ {progress}% ]"
            )
        except Exception:
            pass  # Ignore Slack rate-limit/network errors.

    try:
        return_code, result, out_dir, new, present, errors, retried = _download(
            url, on_progress
        )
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


def _itunes_entity(query, entity, limit):
    api_url = (
        "https://itunes.apple.com/search"
        f"?term={urllib.parse.quote(query)}&limit={limit}"
        f"&media=music&entity={entity}"
    )
    with urllib.request.urlopen(api_url, timeout=15) as response:
        data = json.loads(response.read().decode())

    items = []
    for item in data.get("results", []):
        if entity == "album":
            title = item.get("collectionName") or "Unknown"
            item_url = item.get("collectionViewUrl")
        else:
            title = item.get("trackName") or item.get("collectionName") or "Unknown"
            item_url = item.get("trackViewUrl") or item.get("collectionViewUrl")
        if not item_url:
            continue
        items.append(
            {
                "title": title,
                "artist": item.get("artistName", "Unknown"),
                "url": item_url,
                "artwork": item.get("artworkUrl100") or "",
                "kind": entity,
            }
        )
    return items


def search_itunes(query, limit=None):
    """Search songs and albums via the public iTunes API, interleaved."""
    if limit is None:
        limit = int(os.environ.get("SEARCH_RESULT_LIMIT") or 10)
    songs = _itunes_entity(query, "song", limit)
    albums = _itunes_entity(query, "album", limit)
    results = []
    seen = set()
    for index in range(limit):
        for items in (songs, albums):
            if index >= len(items):
                continue
            item = items[index]
            key = (item["kind"], item["title"], item["artist"])
            if key in seen:
                continue
            seen.add(key)
            results.append(item)
            if len(results) >= limit:
                return results
    return results


_RESULT_URLS: dict[str, str] = {}
_RESULT_URLS_LOCK = threading.Lock()
_RESULT_URLS_MAX = 2000


def _remember_result_url(url):
    """Store a URL under a short token that fits Slack's 75-char value cap."""
    token = secrets.token_urlsafe(8)
    with _RESULT_URLS_LOCK:
        _RESULT_URLS[token] = url
        while len(_RESULT_URLS) > _RESULT_URLS_MAX:
            _RESULT_URLS.pop(next(iter(_RESULT_URLS)))
    return token


def _resolve_result_url(value):
    """Resolve a select option value to its URL (raw URLs kept for old messages)."""
    if _valid_apple_url(value):
        return value
    with _RESULT_URLS_LOCK:
        return _RESULT_URLS.get(value)


def perform_search(query, say):
    try:
        results = search_itunes(query)
        if not results:
            say(f"No results found for '{query}'.")
            return

        options = []
        for item in results:
            text = f"{item['title']} - {item['artist']}"
            if len(text) > 75:
                text = text[:72] + "..."
            options.append(
                {
                    "text": {"type": "plain_text", "text": text},
                    "value": _remember_result_url(item["url"]),
                }
            )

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

    value = body["actions"][0]["selected_option"]["value"]
    url = _resolve_result_url(value)
    if not url:
        say("That search result expired. Run the search command again.")
        return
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


def _installations_path():
    path = os.environ.get("SLACK_INSTALLATIONS_FILE")
    return os.path.expanduser(path or "~/.config/music-bot/installations.json")


def _load_installations():
    try:
        with open(_installations_path(), encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


_INSTALLATIONS_LOCK = threading.Lock()


def _save_installation(team_id, record):
    with _INSTALLATIONS_LOCK:
        path = _installations_path()
        installations = _load_installations()
        installations[team_id] = record
        os.makedirs(os.path.dirname(path), exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(dir=os.path.dirname(path))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(installations, handle, indent=2, sort_keys=True)
            os.chmod(tmp_path, 0o600)
            os.replace(tmp_path, path)
        except Exception:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
            raise


def _authorize(context):
    token = _workspace_tokens().get(context.team_id)
    if not token:
        record = _load_installations().get(context.team_id) or {}
        token = record.get("bot_token")
    if not token:
        raise ValueError(f"No bot token for workspace {context.team_id}")
    return AuthorizeResult(
        enterprise_id=context.enterprise_id,
        team_id=context.team_id,
        bot_token=token,
    )


def _build_authorized_app():
    """Build an App(authorize=...) without Bolt's env-based token/OAuth stores."""
    saved = {}
    for key in ("SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET", "SLACK_BOT_TOKEN"):
        if key in os.environ:
            saved[key] = os.environ.pop(key)
    try:
        target_app = App(authorize=_authorize)
    finally:
        os.environ.update(saved)
    _register_handlers(target_app)
    return target_app


_OAUTH_SCOPES = (
    "chat:write,app_mentions:read,channels:history,groups:history,im:history,im:write"
)
_oauth_states: dict[str, float] = {}
_OAUTH_STATE_TTL = 600.0
_oauth_lock = threading.Lock()


def _store_oauth_state(state):
    now = time.time()
    with _oauth_lock:
        for key, created in list(_oauth_states.items()):
            if now - created > _OAUTH_STATE_TTL:
                del _oauth_states[key]
        _oauth_states[state] = now


def _consume_oauth_state(state):
    with _oauth_lock:
        created = _oauth_states.pop(state, None)
    return created is not None and time.time() - created <= _OAUTH_STATE_TTL


def _oauth_config():
    client_id = os.environ.get("SLACK_CLIENT_ID") or ""
    client_secret = os.environ.get("SLACK_CLIENT_SECRET") or ""
    if not client_id or not client_secret:
        return None
    return client_id, client_secret, os.environ.get("SLACK_SCOPES") or _OAUTH_SCOPES


def _redirect_uri(host):
    configured = os.environ.get("SLACK_REDIRECT_URI")
    return configured or f"https://{host}/slack/oauth_redirect"


_TEMPLATES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "templates")


def _read_template(name):
    with open(os.path.join(_TEMPLATES_DIR, name), encoding="utf-8") as handle:
        return handle.read()


def _render_page(name, **tokens):
    page = _read_template(name).replace("{{shared_css}}", _read_template("shared.css"))
    for key, value in tokens.items():
        page = page.replace("{{" + key + "}}", value)
    return page


def _success_page(team_name):
    return _render_page("oauth_success.html", team_name=html.escape(team_name))


class _OAuthHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        logger.info("oauth: " + fmt % args)

    def _send(
        self, status, body, content_type="text/html; charset=utf-8", headers=None
    ):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/slack/install":
            self._install()
        elif parsed.path == "/slack/oauth_redirect":
            self._oauth_redirect(parsed)
        else:
            self._send(404, "Not found", "text/plain; charset=utf-8")

    def _install(self):
        config = _oauth_config()
        if not config:
            self._send(500, "OAuth is not configured", "text/plain; charset=utf-8")
            return
        client_id, _secret, scopes = config
        state = secrets.token_urlsafe(24)
        _store_oauth_state(state)
        redirect_uri = _redirect_uri(self.headers.get("Host", ""))
        query = urllib.parse.urlencode(
            {
                "client_id": client_id,
                "scope": scopes,
                "redirect_uri": redirect_uri,
                "state": state,
            }
        )
        location = f"https://slack.com/oauth/v2/authorize?{query}"
        self._send(302, "", headers={"Location": location})

    def _oauth_redirect(self, parsed):
        config = _oauth_config()
        if not config:
            self._send(500, "OAuth is not configured", "text/plain; charset=utf-8")
            return
        client_id, client_secret, _scopes = config
        query = urllib.parse.parse_qs(parsed.query)
        error = (query.get("error") or [""])[0]
        if error:
            self._send(400, f"Slack OAuth error: {error}", "text/plain; charset=utf-8")
            return
        state = (query.get("state") or [""])[0]
        if not _consume_oauth_state(state):
            self._send(400, "Invalid or expired state", "text/plain; charset=utf-8")
            return
        code = (query.get("code") or [""])[0]
        if not code:
            self._send(400, "Missing code", "text/plain; charset=utf-8")
            return
        redirect_uri = _redirect_uri(self.headers.get("Host", ""))
        try:
            response = WebClient().oauth_v2_access(
                client_id=client_id,
                client_secret=client_secret,
                code=code,
                redirect_uri=redirect_uri,
            )
            team = response.get("team") or {}
            team_id = team.get("id")
            if not response.get("ok") or not team_id:
                raise ValueError(response.get("error") or "missing team id")
            _save_installation(
                team_id,
                {
                    "bot_token": response.get("access_token"),
                    "team_name": team.get("name"),
                    "bot_user_id": response.get("bot_user_id"),
                },
            )
        except Exception as exc:
            logger.error(f"oauth exchange failed: {exc}")
            self._send(
                500, f"OAuth exchange failed: {exc}", "text/plain; charset=utf-8"
            )
            return
        team_name = team.get("name") or team_id
        self._send(200, _success_page(team_name))


_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()
_JOBS_MAX = 500
_JOB_TTL_SECONDS = 3600


def _valid_apple_url(url):
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (
        host == "music.apple.com" or host.endswith(".music.apple.com")
    )


def _new_job(url, job_id=None):
    job_id = job_id or secrets.token_urlsafe(8)
    with _jobs_lock:
        if job_id in _jobs:
            raise ValueError("job id already exists")
        now = time.time()
        for old_id, job in list(_jobs.items()):
            if (
                job.get("done")
                and now - float(job.get("created_at") or now) > _JOB_TTL_SECONDS
            ):
                _jobs.pop(old_id, None)
        if len(_jobs) >= _JOBS_MAX:
            for old_id, job in list(_jobs.items()):
                if len(_jobs) < _JOBS_MAX:
                    break
                if job.get("done"):
                    _jobs.pop(old_id, None)
            while len(_jobs) >= _JOBS_MAX:
                _jobs.pop(next(iter(_jobs)))
        _jobs[job_id] = {
            "id": job_id,
            "url": url,
            "state": "Queued",
            "progress": 0,
            "done": False,
            "ok": False,
            "message": "",
            "out_dir": "",
            "created_at": now,
        }
    return job_id


def _update_job(job_id, **fields):
    with _jobs_lock:
        _jobs.get(job_id, {}).update(fields)


def _run_web_download(job_id, url):
    def on_progress(state, progress):
        _update_job(job_id, state=state, progress=progress)

    try:
        rc, result, out_dir, new, present, errors, _retried = _download(
            url, on_progress
        )
        if errors:
            message = "\n".join(errors)[-2000:] or "unknown error (see server logs)"
            ok = False
        elif rc == 0 and result is not None:
            message = f"Files are in {out_dir}"
            ok = True
        elif new or present:
            counts = []
            if new:
                counts.append(f"{new} new")
            if present:
                counts.append(f"{present} already present")
            message = f"{', '.join(counts)} — files are in {out_dir}"
            ok = True
        else:
            message = "unknown error (see server logs)"
            ok = False
        _update_job(
            job_id,
            done=True,
            ok=ok,
            state="Done" if ok else "Failed",
            message=message,
            out_dir=out_dir,
        )
    except Exception as exc:
        logger.exception(f"web download failed: {url}")
        _update_job(job_id, done=True, ok=False, state="Failed", message=str(exc)[:500])


def _slack_tokens():
    tokens = [pair[0] for pair in _slack_credentials()]
    tokens.extend(_workspace_tokens().values())
    for record in _load_installations().values():
        if isinstance(record, dict) and record.get("bot_token"):
            tokens.append(record["bot_token"])
    base = os.environ.get("SLACK_BOT_TOKEN")
    if base:
        tokens.append(base)
    return list(dict.fromkeys(tokens))


def _notify_slack(text):
    user = os.environ.get("SLACK_NOTIFY_USER")
    if not user:
        return False
    for token in _slack_tokens():
        try:
            WebClient(token=token).chat_postMessage(channel=user, text=text)
            return True
        except Exception as exc:
            logger.warning(f"Slack notify failed: {exc}")
    return False


class _WebHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        logger.info("web: " + fmt % args)

    def _authorized(self):
        token = os.environ.get("DOWNLOADER_TOKEN")
        if not token:
            return True
        expected = f"Bearer {token}".encode("utf-8")
        header = (self.headers.get("Authorization") or "").encode("utf-8", "replace")
        return secrets.compare_digest(header, expected)

    def _send(self, status, body, content_type):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _json(self, status, payload):
        self._send(status, json.dumps(payload), "application/json; charset=utf-8")

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/search":
            if not self._authorized():
                self._json(401, {"error": "unauthorized"})
                return
            self._search(parsed)
        elif parsed.path.startswith("/api/job/"):
            if not self._authorized():
                self._json(401, {"error": "unauthorized"})
                return
            job_id = parsed.path.removeprefix("/api/job/")
            with _jobs_lock:
                job = _jobs.get(job_id)
                job = dict(job) if job else None
            if job is None:
                self._json(404, {"error": "not found"})
            else:
                self._json(200, job)
        else:
            self._send(404, "Not found", "text/plain; charset=utf-8")

    def _search(self, parsed):
        query = (urllib.parse.parse_qs(parsed.query).get("q") or [""])[0].strip()
        if not query:
            self._json(400, {"error": "missing q"})
            return
        try:
            results = search_itunes(query)
        except Exception as exc:
            logger.error(f"web search error: {exc}")
            self._json(502, {"error": str(exc)[:300]})
            return
        self._json(200, {"results": results})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path not in ("/api/download", "/api/notify"):
            self._send(404, "Not found", "text/plain; charset=utf-8")
            return
        if not self._authorized():
            self._json(401, {"error": "unauthorized"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 8192:
                raise ValueError("bad length")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._json(400, {"error": "invalid JSON body"})
            return
        if path == "/api/notify":
            text = str(body.get("text") or "").strip()[:2000]
            if not text:
                self._json(400, {"error": "missing text"})
                return
            ok = _notify_slack(text)
            self._json(200 if ok else 503, {"ok": ok})
            return
        url = str(body.get("url") or "").strip()
        if not _valid_apple_url(url):
            self._json(400, {"error": "only https://music.apple.com links are allowed"})
            return
        requested_id = body.get("id")
        job_id = None
        if requested_id is not None:
            if not isinstance(requested_id, str) or not re.fullmatch(
                r"[A-Za-z0-9_-]{8,64}", requested_id
            ):
                self._json(400, {"error": "invalid job id"})
                return
            job_id = requested_id
        try:
            job_id = _new_job(url, job_id)
        except ValueError as exc:
            self._json(409, {"error": str(exc)})
            return
        threading.Thread(
            target=_run_web_download, args=(job_id, url), daemon=True
        ).start()
        self._json(202, {"id": job_id})


def _tailscale_command(*args):
    return subprocess.run(
        ["tailscale", *args], capture_output=True, text=True, timeout=30
    )


def _tailscale_fqdn():
    try:
        result = _tailscale_command("status", "--json")
        if result.returncode != 0:
            return None
        data = json.loads(result.stdout)
        name = str((data.get("Self") or {}).get("DNSName") or "").rstrip(".")
        return name or None
    except Exception:
        return None


def _tailscale_ip():
    try:
        result = _tailscale_command("ip", "-4")
        lines = result.stdout.strip().splitlines() if result.returncode == 0 else []
        return lines[0] if lines else None
    except Exception:
        return None


class _TLSServer(ThreadingHTTPServer):
    """Do the TLS handshake in the worker thread, not the accept loop."""

    tls_context: ssl.SSLContext | None = None

    def process_request_thread(self, request, client_address):
        if self.tls_context is not None:
            try:
                request.settimeout(10)
                request = self.tls_context.wrap_socket(request, server_side=True)
                request.settimeout(None)
            except OSError:
                self.shutdown_request(request)
                return
        super().process_request_thread(request, client_address)


_TLS_LOCK = threading.RLock()
_TLS_RENEWALS: dict[tuple[str, str, str], list[ssl.SSLContext]] = {}


def _ensure_tailscale_cert(fqdn, cert_file, key_file):
    with _TLS_LOCK:
        os.makedirs(os.path.dirname(cert_file) or ".", exist_ok=True)
        result = _tailscale_command(
            "cert", "--cert-file", cert_file, "--key-file", key_file, fqdn
        )
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout).strip())


def _renew_certs_once(fqdn, cert_file, key_file):
    """Fetch the cert once and reload every SSLContext sharing those files."""
    key = (fqdn, cert_file, key_file)
    with _TLS_LOCK:
        contexts = list(_TLS_RENEWALS.get(key) or [])
        if not contexts:
            return False
        _ensure_tailscale_cert(fqdn, cert_file, key_file)
        for context in contexts:
            context.load_cert_chain(certfile=cert_file, keyfile=key_file)
        return True


def _start_cert_renewal(fqdn, cert_file, key_file, context):
    key = (fqdn, cert_file, key_file)
    with _TLS_LOCK:
        contexts = _TLS_RENEWALS.get(key)
        if contexts is not None:
            contexts.append(context)
            return
        _TLS_RENEWALS[key] = [context]

    def renew():
        while True:
            time.sleep(12 * 3600)
            try:
                if not _renew_certs_once(fqdn, cert_file, key_file):
                    return
                logger.info("TLS certificate renewed")
            except Exception as exc:
                logger.warning(f"TLS renewal failed: {exc}")

    threading.Thread(target=renew, daemon=True).start()


def _start_server(handler, port, host, label):
    server = _TLSServer((host, port), handler)
    fqdn = _tailscale_fqdn()
    cert_file = os.environ.get("SLACK_OAUTH_CERT")
    key_file = os.environ.get("SLACK_OAUTH_KEY")
    if not (cert_file and key_file) and fqdn:
        tls_dir = os.path.expanduser("~/.config/music-bot/tls")
        cert_file = os.path.join(tls_dir, f"{fqdn}.crt")
        key_file = os.path.join(tls_dir, f"{fqdn}.key")
    if cert_file and key_file:
        try:
            with _TLS_LOCK:
                if fqdn:
                    try:
                        _ensure_tailscale_cert(fqdn, cert_file, key_file)
                    except Exception as exc:
                        logger.warning(f"{label} tailscale cert fetch failed: {exc}")
                context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                context.load_cert_chain(certfile=cert_file, keyfile=key_file)
            server.tls_context = context
            if fqdn:
                _start_cert_renewal(fqdn, cert_file, key_file, context)
            logger.info(f"{label} server listening on https://{fqdn or host}:{port}")
        except Exception as exc:
            logger.error(f"{label} TLS setup failed: {exc}")
            server.server_close()
            raise
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def _start_oauth_server(port):
    host = os.environ.get("SLACK_OAUTH_HOST") or _tailscale_ip() or "127.0.0.1"
    return _start_server(_OAuthHandler, port, host, "OAuth")


def _start_web_server():
    port = int(os.environ.get("WEB_PORT") or 27822)
    host = os.environ.get("WEB_HOST") or _tailscale_ip() or "127.0.0.1"
    return _start_server(_WebHandler, port, host, "Web")


def _main():
    _start_web_server()
    if _oauth_config():
        app_token = os.environ.get("SLACK_APP_TOKEN")
        if not app_token:
            logger.error("SLACK_APP_TOKEN is not set.")
            exit(1)
        port = int(os.environ.get("SLACK_OAUTH_PORT") or 27821)
        _start_oauth_server(port)
        target_app = _build_authorized_app()
        handlers = [SocketModeHandler(target_app, app_token)]
        logger.info(f"OAuth server on 127.0.0.1:{port}; starting Socket Mode...")
    elif _workspace_tokens():
        workspace_tokens = _workspace_tokens()
        app_token = os.environ.get("SLACK_APP_TOKEN")
        if not app_token:
            logger.error("SLACK_APP_TOKEN is not set.")
            exit(1)
        multi_app = _build_authorized_app()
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


if __name__ == "__main__":  # pragma: no cover
    _main()
