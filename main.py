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


def _save_installation(team_id, record):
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
    "chat:write,app_mentions:read,channels:history,groups:history,im:history"
)
_oauth_states: set[str] = set()
_oauth_lock = threading.Lock()


def _oauth_config():
    client_id = os.environ.get("SLACK_CLIENT_ID") or ""
    client_secret = os.environ.get("SLACK_CLIENT_SECRET") or ""
    if not client_id or not client_secret:
        return None
    return client_id, client_secret, os.environ.get("SLACK_SCOPES") or _OAUTH_SCOPES


def _redirect_uri(host):
    configured = os.environ.get("SLACK_REDIRECT_URI")
    return configured or f"https://{host}/slack/oauth_redirect"


def _success_page(team_name):
    safe = html.escape(team_name)
    heights = (35, 70, 50, 95, 60, 80, 40)
    bars = "".join(
        f'<span style="height:{h}%;animation-delay:{i * 0.08:.2f}s"></span>'
        for i, h in enumerate(heights)
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MusicBot installed in {safe}</title>
<style>
  :root {{ color-scheme: dark; }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    background: radial-gradient(
      900px 500px at 15% 10%, #3b1268 0%, #120b2e 48%, #05060f 100%
    );
    color: #f5f2ff;
  }}
  .card {{
    width: min(520px, 100%); padding: 40px 34px; border-radius: 24px;
    text-align: center;
    background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12);
    box-shadow: 0 30px 80px rgba(0,0,0,.45);
    animation: rise .6s cubic-bezier(.2,.8,.2,1) both;
  }}
  @keyframes rise {{ from {{ opacity: 0; transform: translateY(18px) scale(.97); }} }}
  .badge {{
    width: 68px; height: 68px; margin: 0 auto 22px; border-radius: 50%;
    display: grid; place-items: center; font-size: 34px;
    background: linear-gradient(135deg, #a855f7, #ec4899);
    box-shadow: 0 12px 34px rgba(168,85,247,.5);
    animation: pulse 2.4s ease-in-out infinite;
  }}
  @keyframes pulse {{ 50% {{ transform: scale(1.06); }} }}
  h1 {{ margin: 0 0 10px; font-size: 1.65rem; letter-spacing: -.02em; }}
  .team {{
    background: linear-gradient(90deg, #c084fc, #f472b6);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }}
  p {{ margin: 0; color: #c9c4e6; line-height: 1.55; }}
  .bars {{
    display: flex; align-items: flex-end; justify-content: center;
    gap: 5px; height: 44px; margin: 26px 0;
  }}
  .bars span {{
    width: 6px; border-radius: 999px;
    background: linear-gradient(180deg, #f472b6, #a855f7);
    animation: bounce 1.1s ease-in-out infinite;
  }}
  @keyframes bounce {{ 50% {{ transform: scaleY(.45); }} }}
  code {{
    background: rgba(255,255,255,.09); padding: 2px 7px;
    border-radius: 6px; font-size: .92em;
  }}
</style>
</head>
<body>
  <main class="card">
    <div class="badge">🎵</div>
    <h1>MusicBot is live in <span class="team">{safe}</span></h1>
    <div class="bars">{bars}</div>
    <p>You can close this window. Invite the bot to a channel and try
       <code>@MusicBot search &lt;query&gt;</code> or
       <code>@MusicBot download &lt;url&gt;</code>.</p>
  </main>
</body>
</html>"""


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
        with _oauth_lock:
            _oauth_states.add(state)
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
        with _oauth_lock:
            valid_state = state in _oauth_states
            if valid_state:
                _oauth_states.discard(state)
        if not valid_state:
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


def _ensure_tailscale_cert(fqdn, cert_file, key_file):
    os.makedirs(os.path.dirname(cert_file), exist_ok=True)
    result = _tailscale_command(
        "cert", "--cert-file", cert_file, "--key-file", key_file, fqdn
    )
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout).strip())


def _start_cert_renewal(fqdn, cert_file, key_file, context):
    def renew():
        while True:
            time.sleep(12 * 3600)
            try:
                _ensure_tailscale_cert(fqdn, cert_file, key_file)
                context.load_cert_chain(certfile=cert_file, keyfile=key_file)
                logger.info("OAuth TLS certificate renewed")
            except Exception as exc:
                logger.warning(f"OAuth TLS renewal failed: {exc}")

    threading.Thread(target=renew, daemon=True).start()


def _start_oauth_server(port):
    host = os.environ.get("SLACK_OAUTH_HOST") or _tailscale_ip() or "127.0.0.1"
    server = ThreadingHTTPServer((host, port), _OAuthHandler)
    fqdn = _tailscale_fqdn()
    cert_file = os.environ.get("SLACK_OAUTH_CERT")
    key_file = os.environ.get("SLACK_OAUTH_KEY")
    if not (cert_file and key_file) and fqdn:
        tls_dir = os.path.expanduser("~/.config/music-bot/tls")
        cert_file = os.path.join(tls_dir, f"{fqdn}.crt")
        key_file = os.path.join(tls_dir, f"{fqdn}.key")
    if cert_file and key_file:
        try:
            if fqdn:
                try:
                    _ensure_tailscale_cert(fqdn, cert_file, key_file)
                except Exception as exc:
                    logger.warning(f"tailscale cert fetch failed: {exc}")
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(certfile=cert_file, keyfile=key_file)
            server.socket = context.wrap_socket(server.socket, server_side=True)
            if fqdn:
                _start_cert_renewal(fqdn, cert_file, key_file, context)
            logger.info(f"OAuth server listening on https://{fqdn or host}:{port}")
        except Exception as exc:
            logger.error(f"OAuth TLS setup failed: {exc}")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


if __name__ == "__main__":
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
