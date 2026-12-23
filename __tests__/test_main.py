import os
import unittest.mock as mock

os.environ["SLACK_BOT_TOKEN"] = "xoxb-test"
os.environ["SLACK_APP_TOKEN"] = "xapp-test"
os.environ["SLACK_CLIENT_ID"] = ""
os.environ["SLACK_CLIENT_SECRET"] = ""
# Keep subprocess assertions independent of where hiro actually lives on the host
os.environ["HIRO_EXECUTABLE_PATH"] = "hiro"

# Mock the _init_middleware_list to prevent auth.test API call during App initialization
with mock.patch("slack_bolt.App._init_middleware_list"):
    from main import app  # noqa: E402


def test_app_initialization():
    """Test that the Slack app initializes correctly."""
    assert app is not None


def test_handle_app_mentions_valid_url():
    """Test that the bot correctly parses a valid URL and spawns hiro."""
    import json
    import subprocess

    from main import HIRO_CONFIG, MUSIC_DIR, handle_app_mentions

    body = {
        "event": {
            "text": "<@U123> download https://music.apple.com/us/album/test/123",
            "channel": "C123",
        }
    }
    say_mock = mock.MagicMock()
    say_mock.return_value = {"ts": "1234.5678", "channel": "C123"}
    logger_mock = mock.MagicMock()
    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write(
            json.dumps({"mode": "batch", "output_dir": "/srv/music"})
        )
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = ["[hiro] segments: 1/2 (50%, 1 KiB)\n", ""]
        proc.wait.return_value = 0
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen) as mock_popen:
        # Mock thread to run synchronously for test
        with mock.patch("main.threading.Thread") as mock_thread_class:
            mock_thread_instance = mock.MagicMock()
            mock_thread_class.return_value = mock_thread_instance

            def start_thread():
                target = mock_thread_class.call_args[1].get(
                    "target",
                    mock_thread_class.call_args[0][0]
                    if len(mock_thread_class.call_args[0]) > 0
                    else mock_thread_class.call_args[1].get("target"),
                )
                args = mock_thread_class.call_args[1].get("args", tuple())
                target(*args)

            mock_thread_instance.start = start_thread

            handle_app_mentions(body, say_mock, logger_mock, client_mock)

            say_mock.assert_any_call("Starting download... [ 0% ]")

            mock_popen.assert_called_once()
            call_args, call_kwargs = mock_popen.call_args
            assert call_args[0] == [
                "hiro",
                "--config",
                HIRO_CONFIG,
                "run",
                "--json",
                "-o",
                MUSIC_DIR,
                "https://music.apple.com/us/album/test/123",
            ]
            assert call_kwargs["stderr"] == subprocess.PIPE
            assert call_kwargs["text"] is True

            assert client_mock.chat_update.called
            assert "/srv/music" in client_mock.chat_update.call_args.kwargs["text"]


def test_run_hiro_reports_failed_tracks():
    """Test that a non-zero hiro exit surfaces failed track errors."""
    import json

    from main import run_hiro

    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write(
            json.dumps(
                {
                    "mode": "batch",
                    "failed_count": 1,
                    "failed": [{"title": "X", "error": "Unavailable"}],
                }
            )
        )
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [""]
        proc.wait.return_value = 1
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/x", mock.MagicMock(), client_mock, "C1", "123.456"
        )

    text = client_mock.chat_update.call_args.kwargs["text"]
    assert "X: Unavailable" in text


def test_run_hiro_treats_existing_files_as_present():
    """A track hiro refuses because the file exists counts as present, not failed."""
    import json

    from main import run_hiro

    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write(
            json.dumps(
                {
                    "mode": "batch",
                    "output_dir": "/srv/music",
                    "succeeded_count": 1,
                    "failed_count": 1,
                    "failed": [
                        {
                            "title": "X",
                            "error": "output file already exists; "
                            "refusing to overwrite",
                        }
                    ],
                }
            )
        )
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [""]
        proc.wait.return_value = 1
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/x", mock.MagicMock(), client_mock, "C1", "123.456"
        )

    text = client_mock.chat_update.call_args.kwargs["text"]
    assert "1 new" in text and "1 already present" in text


def test_run_hiro_single_existing_file_without_json():
    """Existing single track without JSON still counts as present."""
    from main import run_hiro

    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [
            "[ERROR] [media] output file already exists; refusing to overwrite "
            "(path=/srv/music/x.m4a)\n",
            "",
        ]
        proc.wait.return_value = 2
        return proc  # writes nothing to stdout

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/song/x/1",
            mock.MagicMock(),
            client_mock,
            "C1",
            "1.2",
        )

    text = client_mock.chat_update.call_args.kwargs["text"]
    assert "already present" in text


def test_run_hiro_writes_playlist_m3u8(tmp_path, monkeypatch):
    """A playlist run writes playlists/<title>.m3u8 pointing at the album files."""
    import json

    from main import run_hiro

    monkeypatch.setattr("main.MUSIC_DIR", str(tmp_path))
    song_a = tmp_path / "Artist A" / "Album A" / "Artist A - Song A.m4a"
    song_b = tmp_path / "Artist B" / "Album B" / "Artist B - Song B.m4a"
    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write(
            json.dumps(
                {
                    "mode": "batch",
                    "collection": {"kind": "playlist", "title": "My List"},
                    "succeeded_count": 1,
                    "failed_count": 1,
                    "succeeded": [
                        {"index": 1, "title": "Song A", "output": str(song_a)}
                    ],
                    "failed": [
                        {
                            "index": 2,
                            "title": "Song B",
                            "output": str(song_b),
                            "error": "output file already exists; "
                            "refusing to overwrite",
                        }
                    ],
                }
            )
        )
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [""]
        proc.wait.return_value = 1
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/in/playlist/my-list/pl.x",
            mock.MagicMock(),
            client_mock,
            "C1",
            "1.2",
        )

    content = (tmp_path / "playlists" / "My List.m3u8").read_text()
    assert "#EXTINF:-1,Song A" in content
    assert "#EXTINF:-1,Song B" in content
    assert "../Artist B/Album B/Artist B - Song B.m4a" in content


def test_run_hiro_single_success_shows_folder():
    """A single-song success reports the containing folder, not the file path."""
    import json

    from main import run_hiro

    client_mock = mock.MagicMock()

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write(json.dumps({"output": "/srv/music/A/B/x.m4a"}))
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [""]
        proc.wait.return_value = 0
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/song/x/1",
            mock.MagicMock(),
            client_mock,
            "C1",
            "1.1",
        )

    text = client_mock.chat_update.call_args.kwargs["text"]
    assert "/srv/music/A/B" in text
    assert "x.m4a" not in text


def test_run_hiro_retries_once_after_failure():
    """A real failure triggers exactly one retry; a clean retry reports recovery."""
    import json

    from main import run_hiro

    client_mock = mock.MagicMock()
    calls = {"n": 0}

    def fake_popen(cmd, **kwargs):
        calls["n"] += 1
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = [""]
        if calls["n"] == 1:
            kwargs["stdout"].write(
                json.dumps(
                    {
                        "succeeded_count": 0,
                        "failed_count": 1,
                        "failed": [{"title": "X", "error": "fps HTTP 500"}],
                    }
                )
            )
            proc.wait.return_value = 1
        else:
            kwargs["stdout"].write(
                json.dumps(
                    {
                        "mode": "batch",
                        "succeeded_count": 1,
                        "failed_count": 0,
                    }
                )
            )
            proc.wait.return_value = 0
        return proc

    with mock.patch("main.subprocess.Popen", side_effect=fake_popen):
        run_hiro(
            "https://music.apple.com/playlist/x/pl.1",
            mock.MagicMock(),
            client_mock,
            "C1",
            "1.1",
        )

    text = client_mock.chat_update.call_args.kwargs["text"]
    assert calls["n"] == 2
    assert "after retry" in text


def test_overall_progress_maps_track_segments():
    """Per-track segment % maps to whole-run % and never goes backwards."""
    from main import _overall_progress

    assert _overall_progress(1, 4, 50, -1) == 12
    assert _overall_progress(4, 4, 100, -1) == 100
    assert _overall_progress(1, 4, 10, 30) == 30
    assert _overall_progress(0, 0, 42, -1) == 42


def test_handle_app_mentions_slack_formatted_url():
    """Slack's <url|display> link form is parsed down to the bare URL."""
    from main import handle_app_mentions

    body = {
        "event": {
            "text": (
                "<@U123> download "
                "<https://music.apple.com/in/playlist/anubha/pl.u-abc|"
                "music.apple.com/in/playlist/anubha/pl.u-abc>"
            ),
            "channel": "C123",
        }
    }
    say_mock = mock.MagicMock()
    say_mock.return_value = {"ts": "1234.5678", "channel": "C123"}
    client_mock = mock.MagicMock()

    with mock.patch("main.threading.Thread") as mock_thread:
        handle_app_mentions(body, say_mock, mock.MagicMock(), client_mock)

    assert mock_thread.call_args.kwargs["args"][0] == (
        "https://music.apple.com/in/playlist/anubha/pl.u-abc"
    )


def test_handle_app_mentions_search_command():
    """Test that the bot correctly routes a search command."""
    from main import handle_app_mentions

    body = {"event": {"text": "<@U123> search Daft Punk", "channel": "C123"}}
    say_mock = mock.MagicMock()
    logger_mock = mock.MagicMock()
    client_mock = mock.MagicMock()

    with mock.patch("main.perform_search") as mock_search:
        handle_app_mentions(body, say_mock, logger_mock, client_mock)
        mock_search.assert_called_once_with("Daft Punk", say_mock)


def test_handle_search_selection():
    """Test that the action handler triggers a download."""
    from main import handle_search_selection

    body = {
        "actions": [{"selected_option": {"value": "https://music.apple.com/test"}}],
        "container": {"channel_id": "C123", "message_ts": "1234.5678"},
    }
    ack_mock = mock.MagicMock()
    say_mock = mock.MagicMock()
    client_mock = mock.MagicMock()

    with mock.patch("main.threading.Thread") as mock_thread_class:
        mock_thread_instance = mock.MagicMock()
        mock_thread_class.return_value = mock_thread_instance

        handle_search_selection(ack_mock, body, say_mock, client_mock)

        ack_mock.assert_called_once()
        client_mock.chat_update.assert_called_once_with(
            channel="C123",
            ts="1234.5678",
            text="Starting download... [ 0% ]",
            blocks=[],
        )
        mock_thread_class.assert_called_once()
        mock_thread_instance.start.assert_called_once()


def test_handle_app_mentions_invalid_command():
    """Test that the bot correctly handles an invalid command."""
    from main import handle_app_mentions

    body = {"event": {"text": "<@U123> hello", "channel": "C123"}}
    say_mock = mock.MagicMock()
    logger_mock = mock.MagicMock()
    client_mock = mock.MagicMock()

    handle_app_mentions(body, say_mock, logger_mock, client_mock)

    say_mock.assert_called_once_with(
        "Hi there! I didn't recognize that command. "
        "Try `@MusicBot download <url>` or `@MusicBot search <query>`"
    )


def test_slack_credentials_multiple_pairs(monkeypatch):
    """Base env pair plus numbered _2 pair are both returned."""
    from main import _slack_credentials

    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-1")
    monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-1")
    monkeypatch.setenv("SLACK_BOT_TOKEN_2", "xoxb-2")
    monkeypatch.setenv("SLACK_APP_TOKEN_2", "xapp-2")
    monkeypatch.delenv("SLACK_BOT_TOKEN_3", raising=False)
    monkeypatch.delenv("SLACK_APP_TOKEN_3", raising=False)

    assert _slack_credentials() == [
        ("xoxb-1", "xapp-1"),
        ("xoxb-2", "xapp-2"),
    ]


def test_workspace_tokens_maps_team_ids(monkeypatch):
    """Map SLACK_BOT_TOKEN_T<team> vars to team_id; ignore numeric suffixes."""
    from main import _workspace_tokens

    for key in list(os.environ):
        if key.startswith("SLACK_BOT_TOKEN_"):
            monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-base")
    monkeypatch.setenv("SLACK_BOT_TOKEN_T111", "xoxb-team-1")
    monkeypatch.setenv("SLACK_BOT_TOKEN_T222", "xoxb-team-2")
    monkeypatch.setenv("SLACK_BOT_TOKEN_2", "xoxb-second-app")

    assert _workspace_tokens() == {"T111": "xoxb-team-1", "T222": "xoxb-team-2"}


def test_authorize_returns_workspace_token(monkeypatch):
    from main import _authorize

    monkeypatch.setattr("main._workspace_tokens", lambda: {"T111": "xoxb-team-1"})
    context = mock.MagicMock(team_id="T111")

    assert _authorize(context).bot_token == "xoxb-team-1"


def test_authorize_uses_installations_file(tmp_path, monkeypatch):
    """Tokens saved by the OAuth flow are resolved by the authorize callback."""
    from main import _authorize, _save_installation

    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "installations.json"))
    for key in list(os.environ):
        if key.startswith("SLACK_BOT_TOKEN_T"):
            monkeypatch.delenv(key, raising=False)
    _save_installation("T999", {"bot_token": "xoxb-file", "team_name": "X"})
    context = mock.MagicMock(team_id="T999")

    assert _authorize(context).bot_token == "xoxb-file"
    assert (tmp_path / "installations.json").stat().st_mode & 0o777 == 0o600


def test_build_authorized_app_hides_client_env(monkeypatch):
    """Bolt must not see SLACK_CLIENT_ID/SECRET while we build our own authorize App."""
    from main import _build_authorized_app

    monkeypatch.setenv("SLACK_CLIENT_ID", "id")
    monkeypatch.setenv("SLACK_CLIENT_SECRET", "secret")
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-token")
    seen = {}

    class FakeApp:
        def __init__(self, **kwargs):
            seen["client_id"] = os.environ.get("SLACK_CLIENT_ID")
            seen["bot_token"] = os.environ.get("SLACK_BOT_TOKEN")
            seen["authorize"] = kwargs.get("authorize")

        def action(self, *args, **kwargs):
            return lambda func: func

        def event(self, *args, **kwargs):
            return lambda func: func

    monkeypatch.setattr("main.App", FakeApp)
    _build_authorized_app()

    assert seen["client_id"] is None
    assert seen["bot_token"] is None
    assert seen["authorize"] is not None
    assert os.environ.get("SLACK_CLIENT_ID") == "id"
    assert os.environ.get("SLACK_BOT_TOKEN") == "xoxb-token"


def test_success_page_escapes_team_name():
    from main import _success_page

    page = _success_page("<script>alert(1)</script>")

    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in page
    assert "<script>alert(1)</script>" not in page
    assert "--lemon" in page
    assert "{{shared_css}}" not in page


def test_search_itunes_merges_songs_and_albums(monkeypatch):
    """Songs and albums are interleaved, deduped, and tagged with kind."""
    import json

    from main import search_itunes

    def fake_urlopen(url, timeout=None):
        if "entity=album" in url:
            payload = {
                "results": [
                    {
                        "collectionName": "Album B",
                        "artistName": "Artist 2",
                        "collectionViewUrl": "https://music.apple.com/us/album/b/2",
                        "artworkUrl100": "https://img/b.jpg",
                    },
                    {
                        "collectionName": "Album B",
                        "artistName": "Artist 2",
                        "collectionViewUrl": "https://music.apple.com/us/album/b/3",
                    },
                ]
            }
        else:
            payload = {
                "results": [
                    {
                        "trackName": "Song A",
                        "artistName": "Artist",
                        "trackViewUrl": "https://music.apple.com/us/album/a/1?i=1",
                        "artworkUrl100": "https://img/a.jpg",
                    },
                    {
                        "trackName": "Song A",
                        "artistName": "Artist",
                        "trackViewUrl": "https://music.apple.com/us/album/a/1?i=2",
                    },
                    {"trackName": "No URL", "artistName": "X"},
                ]
            }

        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def read(self):
                return json.dumps(payload).encode()

        return FakeResponse()

    monkeypatch.setattr("main.urllib.request.urlopen", fake_urlopen)
    assert search_itunes("q", limit=10) == [
        {
            "title": "Song A",
            "artist": "Artist",
            "url": "https://music.apple.com/us/album/a/1?i=1",
            "artwork": "https://img/a.jpg",
            "kind": "song",
        },
        {
            "title": "Album B",
            "artist": "Artist 2",
            "url": "https://music.apple.com/us/album/b/2",
            "artwork": "https://img/b.jpg",
            "kind": "album",
        },
    ]


def test_valid_apple_url():
    from main import _valid_apple_url

    assert _valid_apple_url("https://music.apple.com/us/album/x/1")
    assert _valid_apple_url("https://geo.music.apple.com/us/album/x/1")
    assert not _valid_apple_url("http://music.apple.com/us/album/x/1")
    assert not _valid_apple_url("https://music.apple.com.evil.example/x")
    assert not _valid_apple_url("https://example.com/https://music.apple.com")
    assert not _valid_apple_url("not a url")


def test_web_search_and_download(monkeypatch):
    """The API serves search, rejects bad URLs, and tracks job progress."""
    import json
    import threading
    import time
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from main import _WebHandler

    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr(
        "main.search_itunes",
        lambda q: [
            {
                "title": "Song",
                "artist": "Artist",
                "url": "https://music.apple.com/us/album/a/1",
                "artwork": "",
            }
        ],
    )

    def fake_download(url, on_progress):
        on_progress("Downloading", 42)
        return 0, {"output": "/srv/music/x.m4a"}, "/srv/music", 1, 0, [], False

    monkeypatch.setattr("main._download", fake_download)

    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        try:
            urllib.request.urlopen(f"{base}/")
            raise AssertionError("expected 404 for removed web UI")
        except urllib.error.HTTPError as err:
            assert err.code == 404

        with urllib.request.urlopen(f"{base}/api/search?q=daft") as res:
            assert json.load(res)["results"][0]["title"] == "Song"

        def post(url):
            req = urllib.request.Request(
                f"{base}/api/download",
                data=json.dumps({"url": url}).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            return urllib.request.urlopen(req)

        try:
            post("https://example.com/x")
            raise AssertionError("expected 400 for non-Apple URL")
        except urllib.error.HTTPError as err:
            assert err.code == 400

        with post("https://music.apple.com/us/album/a/1") as res:
            assert res.status == 202
            job_id = json.load(res)["id"]

        job = {}
        for _ in range(50):
            with urllib.request.urlopen(f"{base}/api/job/{job_id}") as res:
                job = json.load(res)
            if job["done"]:
                break
            time.sleep(0.05)
        assert job["done"] and job["ok"]
        assert job["progress"] == 42
        assert job["message"] == "Files are in /srv/music"

        monkeypatch.setattr("main._notify_slack", lambda text: text == "expired")
        req = urllib.request.Request(
            f"{base}/api/notify",
            data=json.dumps({"text": "expired"}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as res:
            assert json.load(res) == {"ok": True}
    finally:
        server.shutdown()
        server.server_close()


def test_tls_server_does_not_block_accept_on_stalled_handshake(tmp_path, monkeypatch):
    """An idle TCP connection must not stall HTTPS requests to other clients."""
    import shutil
    import socket
    import ssl
    import subprocess
    import threading
    import urllib.request

    import pytest

    from main import _TLSServer, _WebHandler

    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr("main.search_itunes", lambda q: [])

    if not shutil.which("openssl"):
        pytest.skip("openssl not available")
    cert = tmp_path / "cert.pem"
    key = tmp_path / "key.pem"
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            str(key),
            "-out",
            str(cert),
            "-days",
            "1",
            "-subj",
            "/CN=localhost",
        ],
        check=True,
        capture_output=True,
    )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=str(cert), keyfile=str(key))
    server = _TLSServer(("127.0.0.1", 0), _WebHandler)
    server.tls_context = context
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    idle = socket.create_connection(("127.0.0.1", port))
    client_ctx = ssl.create_default_context()
    client_ctx.check_hostname = False
    client_ctx.verify_mode = ssl.CERT_NONE
    try:
        with urllib.request.urlopen(
            f"https://127.0.0.1:{port}/api/search?q=x",
            context=client_ctx,
            timeout=3,
        ) as res:
            assert res.status == 200
            assert b'"results"' in res.read()
    finally:
        idle.close()
        server.shutdown()
        server.server_close()


def test_notify_slack_dms_configured_user(monkeypatch):
    import main

    monkeypatch.setenv("SLACK_NOTIFY_USER", "U123")
    monkeypatch.setattr("main._slack_tokens", lambda: ["xoxb-a", "xoxb-b"])
    client = mock.MagicMock()
    monkeypatch.setattr("main.WebClient", lambda token: client)

    assert main._notify_slack("session expired") is True
    client.chat_postMessage.assert_called_once_with(
        channel="U123", text="session expired"
    )


def test_notify_slack_skips_without_user(monkeypatch):
    import main

    monkeypatch.delenv("SLACK_NOTIFY_USER", raising=False)
    assert main._notify_slack("x") is False


def test_slack_tokens_collects_sources_once(monkeypatch, tmp_path):
    import main

    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-base")
    monkeypatch.setenv("SLACK_BOT_TOKEN_T111", "xoxb-team")
    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "i.json"))
    for key in list(os.environ):
        if key.startswith("SLACK_BOT_TOKEN_T"):
            monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("SLACK_BOT_TOKEN_T111", "xoxb-team")
    monkeypatch.delenv("SLACK_BOT_TOKEN_2", raising=False)
    monkeypatch.delenv("SLACK_APP_TOKEN_2", raising=False)
    main._save_installation("T999", {"bot_token": "xoxb-base"})

    tokens = main._slack_tokens()

    assert tokens[0] == "xoxb-base"
    assert "xoxb-team" in tokens
    assert tokens.count("xoxb-base") == 1


def test_perform_search_uses_short_option_values(monkeypatch):
    """Slack caps option values at 75 chars; search stores a short token instead."""
    from main import _resolve_result_url, perform_search

    long_url = (
        "https://music.apple.com/us/album/very-long-album-name-here/"
        "1234567890?i=9876543210"
    )
    assert len(long_url) > 75
    monkeypatch.setattr(
        "main.search_itunes",
        lambda q, limit=None: [
            {
                "title": "Song",
                "artist": "Artist",
                "url": long_url,
                "artwork": "",
                "kind": "song",
            }
        ],
    )
    say_mock = mock.MagicMock()
    perform_search("q", say_mock)

    blocks = say_mock.call_args.kwargs["blocks"]
    value = blocks[1]["elements"][0]["options"][0]["value"]
    assert len(value) <= 75
    assert value != long_url
    assert _resolve_result_url(value) == long_url


def test_handle_search_selection_expired_token():
    """Selecting an unknown/expired result token reports an error, starts nothing."""
    from main import handle_search_selection

    body = {
        "actions": [{"selected_option": {"value": "unknown-token"}}],
        "container": {"channel_id": "C123", "message_ts": "1234.5678"},
    }
    ack_mock = mock.MagicMock()
    say_mock = mock.MagicMock()
    client_mock = mock.MagicMock()

    with mock.patch("main.threading.Thread") as mock_thread_class:
        handle_search_selection(ack_mock, body, say_mock, client_mock)
        mock_thread_class.assert_not_called()

    ack_mock.assert_called_once()
    say_mock.assert_called_once()
    assert "expired" in say_mock.call_args.args[0].lower()
    client_mock.chat_update.assert_not_called()


def test_oauth_state_ttl_and_single_use(monkeypatch):
    """OAuth states are pruned after TTL and can only be consumed once."""
    import time

    import main

    monkeypatch.setattr(main, "_OAUTH_STATE_TTL", 60.0)
    monkeypatch.setattr(main, "_oauth_states", {"old": time.time() - 1000})
    main._store_oauth_state("fresh")
    assert "old" not in main._oauth_states
    assert main._consume_oauth_state("fresh") is True
    assert main._consume_oauth_state("fresh") is False
    main._oauth_states["expired"] = time.time() - 120
    assert main._consume_oauth_state("expired") is False


def test_web_api_requires_downloader_token(monkeypatch):
    """When DOWNLOADER_TOKEN is set, API calls need its bearer header."""
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from main import _WebHandler

    monkeypatch.setenv("DOWNLOADER_TOKEN", "s3cret")
    monkeypatch.setattr("main.search_itunes", lambda q: [])
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        try:
            urllib.request.urlopen(f"{base}/")
            raise AssertionError("expected 404 for removed web UI")
        except urllib.error.HTTPError as err:
            assert err.code == 404

        try:
            urllib.request.urlopen(f"{base}/api/search?q=x")
            raise AssertionError("expected 401")
        except urllib.error.HTTPError as err:
            assert err.code == 401

        req = urllib.request.Request(
            f"{base}/api/search?q=x",
            headers={"Authorization": "Bearer s3cret"},
        )
        with urllib.request.urlopen(req) as res:
            assert json.load(res) == {"results": []}

        bad = urllib.request.Request(
            f"{base}/api/download",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(bad)
            raise AssertionError("expected 401")
        except urllib.error.HTTPError as err:
            assert err.code == 401
    finally:
        server.shutdown()
        server.server_close()


def test_web_download_accepts_client_job_id(monkeypatch):
    """The web API accepts a caller-supplied job id (validated) for tracking."""
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from main import _WebHandler

    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr(
        "main._download",
        lambda url, on_progress: (
            0,
            {"output": "/srv/music/x.m4a"},
            "/srv/music",
            1,
            0,
            [],
            False,
        ),
    )
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    try:
        req = urllib.request.Request(
            f"{base}/api/download",
            data=json.dumps(
                {
                    "url": "https://music.apple.com/us/album/a/1",
                    "id": "next-job-12345678",
                }
            ).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as res:
            assert res.status == 202
            assert json.load(res)["id"] == "next-job-12345678"

        bad = urllib.request.Request(
            f"{base}/api/download",
            data=json.dumps(
                {
                    "url": "https://music.apple.com/us/album/a/1",
                    "id": "bad id!",
                }
            ).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(bad)
            raise AssertionError("expected 400 for invalid job id")
        except urllib.error.HTTPError as err:
            assert err.code == 400
    finally:
        server.shutdown()
        server.server_close()


def test_result_url_cache_evicts_oldest(monkeypatch):
    """Short-token URL cache is bounded and evicts the oldest entries."""
    import main

    monkeypatch.setattr(main, "_RESULT_URLS", {})
    monkeypatch.setattr(main, "_RESULT_URLS_MAX", 2)

    first = main._remember_result_url("https://music.apple.com/us/album/a/1")
    second = main._remember_result_url("https://music.apple.com/us/album/b/2")
    third = main._remember_result_url("https://music.apple.com/us/album/c/3")

    assert main._resolve_result_url(first) is None
    assert main._resolve_result_url(second) == "https://music.apple.com/us/album/b/2"
    assert main._resolve_result_url(third) == "https://music.apple.com/us/album/c/3"


def test_save_installation_is_thread_safe(tmp_path, monkeypatch):
    """Concurrent OAuth installs must not drop each other's records."""
    import threading as _threading

    import main

    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "installations.json"))

    def worker(worker_id):
        for i in range(5):
            main._save_installation(
                f"T{worker_id}-{i}", {"bot_token": f"xoxb-{worker_id}-{i}"}
            )

    threads = [_threading.Thread(target=worker, args=(w,)) for w in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len(main._load_installations()) == 40


def test_web_token_protects_job_and_notify(monkeypatch):
    """Job polling and notify require the bearer token when configured."""
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    from main import _WebHandler

    monkeypatch.setenv("DOWNLOADER_TOKEN", "s3cret")
    monkeypatch.setattr("main._notify_slack", lambda text: text == "hi")
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    auth = {"Authorization": "Bearer s3cret"}
    try:
        try:
            urllib.request.urlopen(f"{base}/api/job/abc")
            raise AssertionError("expected 401")
        except urllib.error.HTTPError as err:
            assert err.code == 401

        wrong = urllib.request.Request(
            f"{base}/api/job/abc",
            headers={"Authorization": "wrong-token"},
        )
        try:
            urllib.request.urlopen(wrong)
            raise AssertionError("expected 401")
        except urllib.error.HTTPError as err:
            assert err.code == 401

        req = urllib.request.Request(f"{base}/api/job/abc", headers=auth)
        try:
            urllib.request.urlopen(req)
            raise AssertionError("expected 404 for unknown job")
        except urllib.error.HTTPError as err:
            assert err.code == 404

        no_auth = urllib.request.Request(
            f"{base}/api/notify",
            data=json.dumps({"text": "hi"}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(no_auth)
            raise AssertionError("expected 401")
        except urllib.error.HTTPError as err:
            assert err.code == 401

        empty = urllib.request.Request(
            f"{base}/api/notify",
            data=json.dumps({"text": ""}).encode(),
            headers={**auth, "Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(empty)
            raise AssertionError("expected 400")
        except urllib.error.HTTPError as err:
            assert err.code == 400

        ok = urllib.request.Request(
            f"{base}/api/notify",
            data=json.dumps({"text": "hi"}).encode(),
            headers={**auth, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(ok) as res:
            assert json.load(res) == {"ok": True}
    finally:
        server.shutdown()
        server.server_close()


def test_tailscale_fqdn_and_ip_helpers(monkeypatch):
    import main

    def fake_ok(*args):
        if args[0] == "status":
            return mock.MagicMock(
                returncode=0, stdout='{"Self": {"DNSName": "host.tail.ts.net."}}'
            )
        return mock.MagicMock(returncode=0, stdout="100.64.0.1\n100.64.0.2\n")

    monkeypatch.setattr("main._tailscale_command", fake_ok)
    assert main._tailscale_fqdn() == "host.tail.ts.net"
    assert main._tailscale_ip() == "100.64.0.1"

    monkeypatch.setattr(
        "main._tailscale_command",
        lambda *args: mock.MagicMock(returncode=1, stdout="", stderr="down"),
    )
    assert main._tailscale_fqdn() is None
    assert main._tailscale_ip() is None

    monkeypatch.setattr(
        "main._tailscale_command",
        lambda *args: mock.MagicMock(returncode=0, stdout="not json"),
    )
    assert main._tailscale_fqdn() is None

    def boom(*args):
        raise OSError("tailscale missing")

    monkeypatch.setattr("main._tailscale_command", boom)
    assert main._tailscale_fqdn() is None
    assert main._tailscale_ip() is None


def test_ensure_tailscale_cert_creates_dirs_and_supports_relative_path(
    tmp_path, monkeypatch
):
    import main

    monkeypatch.chdir(tmp_path)

    def fake_ts(*args):
        assert args[0] == "cert"
        cert_file, key_file = args[2], args[4]
        with open(cert_file, "w", encoding="utf-8") as handle:
            handle.write("cert")
        with open(key_file, "w", encoding="utf-8") as handle:
            handle.write("key")
        return mock.MagicMock(returncode=0, stdout="", stderr="")

    monkeypatch.setattr("main._tailscale_command", fake_ts)
    main._ensure_tailscale_cert(
        "host.ts.net", "nested/dir/cert.pem", "nested/dir/key.pem"
    )
    assert (tmp_path / "nested/dir/cert.pem").exists()
    main._ensure_tailscale_cert("host.ts.net", "cert.pem", "key.pem")
    assert (tmp_path / "cert.pem").exists()


def test_ensure_tailscale_cert_raises_with_tailscale_error(tmp_path, monkeypatch):
    import pytest

    import main

    monkeypatch.setattr(
        "main._tailscale_command",
        lambda *args: mock.MagicMock(
            returncode=1, stdout="", stderr="operator not allowed"
        ),
    )
    with pytest.raises(RuntimeError, match="operator not allowed"):
        main._ensure_tailscale_cert(
            "host.ts.net", str(tmp_path / "c.crt"), str(tmp_path / "c.key")
        )


def test_cert_renewal_shares_one_thread_and_reloads_contexts(monkeypatch):
    import main

    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    threads = []

    class FakeThread:
        def __init__(self, target=None, args=(), daemon=None, **kwargs):
            threads.append((target, args))

        def start(self):
            pass

    monkeypatch.setattr(main.threading, "Thread", FakeThread)
    first = mock.MagicMock()
    second = mock.MagicMock()
    main._start_cert_renewal("host", "/tmp/c.crt", "/tmp/c.key", first)
    main._start_cert_renewal("host", "/tmp/c.crt", "/tmp/c.key", second)

    assert len(threads) == 1
    assert main._TLS_RENEWALS[("host", "/tmp/c.crt", "/tmp/c.key")] == [first, second]

    calls = []
    monkeypatch.setattr(
        "main._ensure_tailscale_cert",
        lambda fqdn, cert, key: calls.append((fqdn, cert, key)),
    )
    assert main._renew_certs_once("host", "/tmp/c.crt", "/tmp/c.key") is True
    assert calls == [("host", "/tmp/c.crt", "/tmp/c.key")]
    first.load_cert_chain.assert_called_once_with(
        certfile="/tmp/c.crt", keyfile="/tmp/c.key"
    )
    second.load_cert_chain.assert_called_once_with(
        certfile="/tmp/c.crt", keyfile="/tmp/c.key"
    )
    assert main._renew_certs_once("other", "/tmp/x.crt", "/tmp/x.key") is False


def test_cert_renewal_failure_keeps_contexts_for_retry(monkeypatch):
    import pytest

    import main

    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    monkeypatch.setattr(main.threading, "Thread", lambda **kwargs: mock.MagicMock())
    context = mock.MagicMock()
    main._start_cert_renewal("host", "/tmp/c.crt", "/tmp/c.key", context)
    monkeypatch.setattr(
        "main._ensure_tailscale_cert",
        mock.MagicMock(side_effect=RuntimeError("denied")),
    )
    with pytest.raises(RuntimeError, match="denied"):
        main._renew_certs_once("host", "/tmp/c.crt", "/tmp/c.key")
    context.load_cert_chain.assert_not_called()
    assert main._TLS_RENEWALS[("host", "/tmp/c.crt", "/tmp/c.key")] == [context]


def _serve(handler_cls):
    """Start a ThreadingHTTPServer on an ephemeral port; caller must shut it down."""
    import threading
    from http.server import ThreadingHTTPServer

    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def _openssl_cert(tmp_path):
    import shutil
    import subprocess

    import pytest

    if not shutil.which("openssl"):
        pytest.skip("openssl not available")
    cert = tmp_path / "cert.pem"
    key = tmp_path / "key.pem"
    subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            str(key),
            "-out",
            str(cert),
            "-days",
            "1",
            "-subj",
            "/CN=localhost",
        ],
        check=True,
        capture_output=True,
    )
    return cert, key


def test_oauth_config_and_redirect_uri(monkeypatch):
    import main

    monkeypatch.delenv("SLACK_CLIENT_ID", raising=False)
    monkeypatch.delenv("SLACK_CLIENT_SECRET", raising=False)
    assert main._oauth_config() is None

    monkeypatch.setenv("SLACK_CLIENT_ID", "cid")
    monkeypatch.setenv("SLACK_CLIENT_SECRET", "csecret")
    monkeypatch.delenv("SLACK_SCOPES", raising=False)
    assert main._oauth_config() == ("cid", "csecret", main._OAUTH_SCOPES)
    monkeypatch.setenv("SLACK_SCOPES", "chat:write")
    assert main._oauth_config()[2] == "chat:write"

    monkeypatch.delenv("SLACK_REDIRECT_URI", raising=False)
    assert main._redirect_uri("h.ts.net") == "https://h.ts.net/slack/oauth_redirect"
    monkeypatch.setenv("SLACK_REDIRECT_URI", "https://x/cb")
    assert main._redirect_uri("h.ts.net") == "https://x/cb"


def test_oauth_install_redirects(monkeypatch):
    import urllib.error
    import urllib.parse
    import urllib.request

    import pytest

    import main
    from main import _OAuthHandler

    monkeypatch.setattr(main, "_oauth_states", {})
    monkeypatch.setenv("SLACK_CLIENT_ID", "cid")
    monkeypatch.setenv("SLACK_CLIENT_SECRET", "csecret")
    monkeypatch.delenv("SLACK_SCOPES", raising=False)
    monkeypatch.delenv("SLACK_REDIRECT_URI", raising=False)
    server, base = _serve(_OAuthHandler)

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    try:
        with pytest.raises(urllib.error.HTTPError) as exc:
            opener.open(f"{base}/slack/install")
        assert exc.value.code == 302
        location = exc.value.headers["Location"]
        assert location.startswith("https://slack.com/oauth/v2/authorize?")
        query = urllib.parse.parse_qs(urllib.parse.urlparse(location).query)
        assert query["client_id"] == ["cid"]
        assert query["scope"] == [main._OAUTH_SCOPES]
        assert query["redirect_uri"][0].endswith("/slack/oauth_redirect")
        state = query["state"][0]
        assert state in main._oauth_states

        monkeypatch.setenv("SLACK_REDIRECT_URI", "https://fixed/cb")
        monkeypatch.setenv("SLACK_SCOPES", "chat:write")
        with pytest.raises(urllib.error.HTTPError) as exc2:
            opener.open(f"{base}/slack/install")
        query2 = urllib.parse.parse_qs(
            urllib.parse.urlparse(exc2.value.headers["Location"]).query
        )
        assert query2["redirect_uri"] == ["https://fixed/cb"]
        assert query2["scope"] == ["chat:write"]

        with pytest.raises(urllib.error.HTTPError) as unknown:
            urllib.request.urlopen(f"{base}/unknown")
        assert unknown.value.code == 404

        monkeypatch.delenv("SLACK_CLIENT_ID", raising=False)
        with pytest.raises(urllib.error.HTTPError) as exc3:
            opener.open(f"{base}/slack/install")
        assert exc3.value.code == 500

        with pytest.raises(urllib.error.HTTPError) as exc4:
            opener.open(f"{base}/slack/oauth_redirect")
        assert exc4.value.code == 500
    finally:
        server.shutdown()
        server.server_close()


def test_oauth_redirect_validation_and_exchange(tmp_path, monkeypatch):
    import json
    import urllib.error
    import urllib.request

    import pytest

    import main
    from main import _OAuthHandler

    monkeypatch.setattr(main, "_oauth_states", {})
    monkeypatch.setenv("SLACK_CLIENT_ID", "cid")
    monkeypatch.setenv("SLACK_CLIENT_SECRET", "csecret")
    monkeypatch.delenv("SLACK_REDIRECT_URI", raising=False)
    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "installations.json"))
    server, base = _serve(_OAuthHandler)
    with pytest.raises(urllib.error.HTTPError) as exc:
        urllib.request.urlopen(f"{base}/slack/oauth_redirect?error=access_denied")
    assert exc.value.code == 400
    assert b"access_denied" in exc.value.read()
    try:
        with pytest.raises(urllib.error.HTTPError) as exc:
            urllib.request.urlopen(f"{base}/slack/oauth_redirect?state=nope&code=c")
        assert exc.value.code == 400
        assert b"Invalid or expired state" in exc.value.read()

        main._store_oauth_state("s1")
        with pytest.raises(urllib.error.HTTPError) as err2:
            urllib.request.urlopen(f"{base}/slack/oauth_redirect?state=s1")
        assert err2.value.code == 400
        assert b"Missing code" in err2.value.read()

        calls = {}

        class FakeClient:
            def oauth_v2_access(self, **kwargs):
                calls.update(kwargs)
                return {
                    "ok": True,
                    "access_token": "xoxb-installed",
                    "team": {"id": "T1", "name": "Team <X>"},
                    "bot_user_id": "B1",
                }

        monkeypatch.setattr("main.WebClient", lambda: FakeClient())
        main._store_oauth_state("s2")
        with urllib.request.urlopen(
            f"{base}/slack/oauth_redirect?state=s2&code=thecode"
        ) as res:
            assert res.status == 200
            body = res.read().decode()
        assert "Team &lt;X&gt;" in body
        assert calls["client_id"] == "cid"
        assert calls["client_secret"] == "csecret"
        assert calls["code"] == "thecode"
        assert calls["redirect_uri"].endswith("/slack/oauth_redirect")
        saved = json.loads((tmp_path / "installations.json").read_text())
        assert saved["T1"]["bot_token"] == "xoxb-installed"
        assert saved["T1"]["team_name"] == "Team <X>"

        class FailClient:
            def oauth_v2_access(self, **kwargs):
                return {"ok": False, "error": "invalid_code"}

        monkeypatch.setattr("main.WebClient", lambda: FailClient())
        main._store_oauth_state("s3")
        with pytest.raises(urllib.error.HTTPError) as err3:
            urllib.request.urlopen(f"{base}/slack/oauth_redirect?state=s3&code=bad")
        assert err3.value.code == 500
        assert b"OAuth exchange failed: invalid_code" in err3.value.read()

        class BoomClient:
            def oauth_v2_access(self, **kwargs):
                raise RuntimeError("network down")

        monkeypatch.setattr("main.WebClient", lambda: BoomClient())
        main._store_oauth_state("s4")
        with pytest.raises(urllib.error.HTTPError) as err4:
            urllib.request.urlopen(f"{base}/slack/oauth_redirect?state=s4&code=x")
        assert err4.value.code == 500
    finally:
        server.shutdown()
        server.server_close()


class _StopLoop(Exception):
    pass


def _break_after_sleep(monkeypatch, main):
    import time as real_time
    import types

    def fake_sleep(seconds):
        raise _StopLoop()

    monkeypatch.setattr(
        main, "time", types.SimpleNamespace(sleep=fake_sleep, time=real_time.time)
    )


def test_main_startup_oauth_branch(monkeypatch):
    import pytest

    import main

    calls = {}

    class FakeHandler:
        def __init__(self, app, token):
            calls.setdefault("handlers", []).append((app, token))

        def connect(self):
            calls["connected"] = calls.get("connected", 0) + 1

    monkeypatch.setenv("SLACK_CLIENT_ID", "cid")
    monkeypatch.setenv("SLACK_CLIENT_SECRET", "csecret")
    monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-oauth")
    monkeypatch.delenv("SLACK_OAUTH_PORT", raising=False)
    monkeypatch.setattr(main, "_start_web_server", lambda: None)
    monkeypatch.setattr(
        main, "_start_oauth_server", lambda port: calls.setdefault("oauth_port", port)
    )
    monkeypatch.setattr(main, "_build_authorized_app", lambda: "oauth-app")
    monkeypatch.setattr(main, "SocketModeHandler", FakeHandler)
    _break_after_sleep(monkeypatch, main)
    with pytest.raises(_StopLoop):
        main._main()
    assert calls["oauth_port"] == 27821
    assert calls["handlers"] == [("oauth-app", "xapp-oauth")]
    assert calls["connected"] == 1

    monkeypatch.delenv("SLACK_APP_TOKEN", raising=False)
    with pytest.raises(SystemExit):
        main._main()


def test_main_startup_workspace_branch(monkeypatch):
    import pytest

    import main

    for key in list(os.environ):
        if key.startswith("SLACK_BOT_TOKEN_T"):
            monkeypatch.delenv(key, raising=False)
    monkeypatch.delenv("SLACK_CLIENT_ID", raising=False)
    monkeypatch.delenv("SLACK_CLIENT_SECRET", raising=False)
    monkeypatch.setenv("SLACK_BOT_TOKEN_T111", "xoxb-team")
    monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-team")
    calls = {}

    class FakeHandler:
        def __init__(self, app, token):
            calls["handler"] = (app, token)

        def connect(self):
            calls["connected"] = True

    monkeypatch.setattr(main, "_start_web_server", lambda: None)
    monkeypatch.setattr(main, "_build_authorized_app", lambda: "multi-app")
    monkeypatch.setattr(main, "SocketModeHandler", FakeHandler)
    _break_after_sleep(monkeypatch, main)
    with pytest.raises(_StopLoop):
        main._main()
    assert calls["handler"] == ("multi-app", "xapp-team")
    assert calls["connected"] is True

    monkeypatch.delenv("SLACK_APP_TOKEN", raising=False)
    with pytest.raises(SystemExit):
        main._main()


def test_main_startup_base_credentials(monkeypatch):
    import pytest

    import main

    for key in list(os.environ):
        if key.startswith("SLACK_BOT_TOKEN_T"):
            monkeypatch.delenv(key, raising=False)
    monkeypatch.delenv("SLACK_CLIENT_ID", raising=False)
    monkeypatch.delenv("SLACK_CLIENT_SECRET", raising=False)
    monkeypatch.setenv("SLACK_BOT_TOKEN", "xoxb-base")
    monkeypatch.delenv("SLACK_BOT_TOKEN_2", raising=False)
    monkeypatch.delenv("SLACK_APP_TOKEN_2", raising=False)
    monkeypatch.setenv("SLACK_APP_TOKEN", "xapp-base")
    calls = []

    class FakeHandler:
        def __init__(self, app, token):
            calls.append(("handler", app, token))

        def connect(self):
            calls.append(("connect",))

    monkeypatch.setattr(main, "_start_web_server", lambda: None)
    monkeypatch.setattr(main, "SocketModeHandler", FakeHandler)
    monkeypatch.setattr(main, "app", object())
    _break_after_sleep(monkeypatch, main)
    with pytest.raises(_StopLoop):
        main._main()
    assert ("handler", main.app, "xapp-base") in calls
    assert ("connect",) in calls

    created = []
    registered = []

    class FakeApp:
        def __init__(self, token=None):
            created.append(token)

    monkeypatch.setattr(main, "app", None)
    monkeypatch.setattr(main, "App", FakeApp)
    monkeypatch.setattr(
        main, "_register_handlers", lambda target: registered.append(target)
    )
    calls.clear()
    with pytest.raises(_StopLoop):
        main._main()
    assert created == ["xoxb-base"]
    assert len(registered) == 1
    assert calls[0][0] == "handler" and calls[0][2] == "xapp-base"

    monkeypatch.delenv("SLACK_BOT_TOKEN", raising=False)
    monkeypatch.delenv("SLACK_APP_TOKEN", raising=False)
    with pytest.raises(SystemExit):
        main._main()


def test_start_server_https_and_renewal_registration(tmp_path, monkeypatch):
    import ssl
    import urllib.request

    import main

    cert, key = _openssl_cert(tmp_path)
    monkeypatch.setenv("SLACK_OAUTH_CERT", str(cert))
    monkeypatch.setenv("SLACK_OAUTH_KEY", str(key))
    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    monkeypatch.setattr(main, "_tailscale_fqdn", lambda: "host.ts.net")
    fetched = []
    monkeypatch.setattr(
        "main._ensure_tailscale_cert",
        lambda fqdn, c, k: fetched.append((fqdn, c, k)),
    )
    monkeypatch.setattr("main.search_itunes", lambda q: [])
    server = main._start_server(main._WebHandler, 0, "127.0.0.1", "Web")
    port = server.server_address[1]
    try:
        assert fetched == [("host.ts.net", str(cert), str(key))]
        assert ("host.ts.net", str(cert), str(key)) in main._TLS_RENEWALS
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        with urllib.request.urlopen(
            f"https://127.0.0.1:{port}/api/search?q=x", context=ctx, timeout=3
        ) as res:
            assert res.status == 200
            assert b'"results"' in res.read()
    finally:
        server.shutdown()
        server.server_close()


def test_start_server_cert_fetch_failure_uses_cached_cert(tmp_path, monkeypatch):
    import main

    cert, key = _openssl_cert(tmp_path)
    monkeypatch.setenv("SLACK_OAUTH_CERT", str(cert))
    monkeypatch.setenv("SLACK_OAUTH_KEY", str(key))
    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    monkeypatch.setattr(main, "_tailscale_fqdn", lambda: "host.ts.net")
    monkeypatch.setattr(
        "main._ensure_tailscale_cert",
        mock.MagicMock(side_effect=RuntimeError("operator denied")),
    )
    server = main._start_server(main._WebHandler, 0, "127.0.0.1", "Web")
    try:
        assert server.tls_context is not None
    finally:
        server.shutdown()
        server.server_close()


def test_start_server_plain_http_and_invalid_cert(tmp_path, monkeypatch):
    import urllib.request

    import main

    monkeypatch.delenv("SLACK_OAUTH_CERT", raising=False)
    monkeypatch.delenv("SLACK_OAUTH_KEY", raising=False)
    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr(main, "_tailscale_fqdn", lambda: None)
    monkeypatch.setattr("main.search_itunes", lambda q: [])
    server = main._start_server(main._WebHandler, 0, "127.0.0.1", "Web")
    port = server.server_address[1]
    try:
        assert server.tls_context is None
        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}/api/search?q=x", timeout=3
        ) as res:
            assert res.status == 200
    finally:
        server.shutdown()
        server.server_close()

    monkeypatch.setenv("SLACK_OAUTH_CERT", str(tmp_path / "missing.crt"))
    monkeypatch.setenv("SLACK_OAUTH_KEY", str(tmp_path / "missing.key"))
    import pytest

    with pytest.raises((OSError, RuntimeError)):
        main._start_server(main._WebHandler, 0, "127.0.0.1", "Web")


def test_start_cert_renewal_loop_paths(monkeypatch):
    import time as real_time
    import types

    import pytest

    import main

    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    threads = []

    class FakeThread:
        def __init__(self, target=None, args=(), daemon=None, **kwargs):
            threads.append(target)

        def start(self):
            pass

    monkeypatch.setattr(main.threading, "Thread", FakeThread)
    context = mock.MagicMock()
    main._start_cert_renewal("host", "/tmp/c.crt", "/tmp/c.key", context)
    renew = threads[0]
    sleeps = []

    def sleep_then_stop(seconds):
        sleeps.append(seconds)
        if len(sleeps) == 1:
            return None
        raise _StopLoop()

    monkeypatch.setattr(
        main, "time", types.SimpleNamespace(sleep=sleep_then_stop, time=real_time.time)
    )
    monkeypatch.setattr("main._renew_certs_once", lambda f, c, k: True)
    with pytest.raises(_StopLoop):
        renew()
    assert len(sleeps) == 2

    calls = []

    def raising(f, c, k):
        calls.append(1)
        raise RuntimeError("denied")

    sleeps.clear()
    monkeypatch.setattr("main._renew_certs_once", raising)
    with pytest.raises(_StopLoop):
        renew()
    assert calls == [1]
    assert len(sleeps) == 2

    sleeps.clear()
    monkeypatch.setattr("main._renew_certs_once", lambda f, c, k: False)
    renew()
    assert len(sleeps) == 1


def test_start_oauth_and_web_server_env(monkeypatch):
    import main

    captured = []

    def fake_start(handler, port, host, label):
        captured.append((handler, port, host, label))
        return "srv"

    monkeypatch.setattr(main, "_start_server", fake_start)
    monkeypatch.setattr(main, "_tailscale_ip", lambda: "100.64.0.5")
    monkeypatch.setenv("SLACK_OAUTH_HOST", "100.64.0.9")
    assert main._start_oauth_server(27821) == "srv"
    assert captured[-1][1:] == (27821, "100.64.0.9", "OAuth")
    monkeypatch.delenv("SLACK_OAUTH_HOST", raising=False)
    main._start_oauth_server(27821)
    assert captured[-1][2] == "100.64.0.5"
    monkeypatch.setattr(main, "_tailscale_ip", lambda: None)
    main._start_oauth_server(27821)
    assert captured[-1][2] == "127.0.0.1"

    monkeypatch.delenv("WEB_PORT", raising=False)
    monkeypatch.delenv("WEB_HOST", raising=False)
    main._start_web_server()
    assert captured[-1][1:] == (27822, "127.0.0.1", "Web")
    monkeypatch.setenv("WEB_PORT", "9999")
    monkeypatch.setenv("WEB_HOST", "0.0.0.0")
    main._start_web_server()
    assert captured[-1][1:] == (9999, "0.0.0.0", "Web")


def test_run_once_parses_states_and_track_progress(monkeypatch):
    import time as real_time
    import types

    import main

    clock = [0.0]

    def fake_time():
        clock[0] += 3.0
        return clock[0]

    monkeypatch.setattr(
        main, "time", types.SimpleNamespace(time=fake_time, sleep=real_time.sleep)
    )
    stderr_lines = ["noise\n"] * 45 + [
        "track 2/4\n",
        "decrypting track\n",
        "50%\n",
        "done: wrote out.m4a\n",
        "100%\n",
        "segments: 10%\n",
        "",
    ]
    progress = []

    def fake_popen(cmd, **kwargs):
        kwargs["stdout"].write("")
        proc = mock.MagicMock()
        proc.stderr.readline.side_effect = stderr_lines
        proc.wait.return_value = 0
        return proc

    monkeypatch.setattr("main.subprocess.Popen", fake_popen)
    rc, _stdout, tail = main._run_once(
        "hiro",
        "https://music.apple.com/x",
        lambda state, pct: progress.append((state, pct)),
    )
    assert rc == 0
    assert len(tail) <= 40
    assert ("Decrypting", 37) in progress
    assert ("Finishing", 50) in progress


def test_summarize_edge_cases():
    import json

    import main

    result, _out_dir, new, present, errors = main._summarize(0, "not-json", [])
    assert result is None and new == 0 and present == 0 and errors == []

    summary = main._summarize(
        0,
        json.dumps(
            {
                "succeeded_count": 2,
                "failed": ["junk", {"title": "X", "error_type": "E"}],
            }
        ),
        [],
    )
    assert summary[2] == 2
    assert summary[4] == ["X: E"]

    _r, _o, _n, present, errors = main._summarize(1, "", ["boom", "  ", "second"])
    assert errors == ["boom", "second"]
    assert present == 0

    _r, _o, _n, present, errors = main._summarize(1, "", ["already exists: x"])
    assert present == 1 and errors == []


def test_write_playlist_m3u8_edge_cases(tmp_path):
    import main

    main._write_playlist_m3u8(
        {"collection": {"title": ""}, "succeeded": [], "failed": []}, str(tmp_path)
    )
    assert not (tmp_path / "playlists").exists()

    result = {
        "collection": {"title": "Mix"},
        "succeeded": ["junk", {"title": "A", "index": 1}],
        "failed": [
            {"title": "B", "error": "other"},
            {"title": "B2", "output": "/srv/b2.m4a", "error": "other"},
            {
                "title": "C",
                "output": "/srv/x.m4a",
                "error": "already exists",
                "index": 2,
            },
        ],
    }
    main._write_playlist_m3u8(result, str(tmp_path))
    content = (tmp_path / "playlists" / "Mix.m3u8").read_text()
    assert "#EXTINF:-1,C" in content
    assert "A" not in content

    blocked = tmp_path / "blocked"
    blocked.write_text("x")
    main._write_playlist_m3u8(
        {
            "collection": {"title": "Z"},
            "succeeded": [{"title": "T", "output": "/srv/y.m4a"}],
        },
        str(blocked),
    )


def test_hiro_path_which_and_fallback(monkeypatch):
    import main

    monkeypatch.delenv("HIRO_EXECUTABLE_PATH", raising=False)
    monkeypatch.setattr(main.shutil, "which", lambda name: "/opt/bin/hiro")
    assert main._hiro_path() == "/opt/bin/hiro"
    monkeypatch.setattr(main.shutil, "which", lambda name: None)
    assert main._hiro_path() == os.path.expanduser("~/.local/bin/hiro")


def test_run_hiro_progress_exception_and_unknown_failure(monkeypatch):
    import main

    client = mock.MagicMock()
    client.chat_update.side_effect = [RuntimeError("slack down"), None]

    def fake_download(url, on_progress):
        on_progress("Downloading", 10)
        return 0, {"output": "/srv/music/x.m4a"}, "/srv/music", 1, 0, [], False

    monkeypatch.setattr("main._download", fake_download)
    main.run_hiro("https://music.apple.com/x", mock.MagicMock(), client, "C1", "t1")
    assert client.chat_update.call_count == 2

    client2 = mock.MagicMock()
    monkeypatch.setattr(
        "main._download",
        lambda url, on_progress: (1, None, "/srv/music", 0, 0, [], False),
    )
    main.run_hiro("https://music.apple.com/x", mock.MagicMock(), client2, "C1", "t2")
    assert "unknown error" in client2.chat_update.call_args.kwargs["text"]

    client3 = mock.MagicMock()
    monkeypatch.setattr(
        "main._download", mock.MagicMock(side_effect=RuntimeError("boom"))
    )
    main.run_hiro("https://music.apple.com/x", mock.MagicMock(), client3, "C1", "t3")
    assert "unexpected error" in client3.chat_update.call_args.kwargs["text"]


def test_run_web_download_branches(monkeypatch):
    import main

    def job_for(result):
        job_id = main._new_job("https://music.apple.com/x")
        monkeypatch.setattr("main._download", lambda url, on_progress: result)
        main._run_web_download(job_id, "https://music.apple.com/x")
        with main._jobs_lock:
            job = dict(main._jobs.pop(job_id))
        return job

    job = job_for((1, None, "/srv/music", 0, 0, ["X: bad"], False))
    assert job["done"] and not job["ok"] and job["message"] == "X: bad"

    job = job_for((0, {"output": "/srv/music/x.m4a"}, "/srv/music", 1, 0, [], False))
    assert job["ok"] and "Files are in /srv/music" in job["message"]

    job = job_for((1, None, "/srv/music", 2, 1, [], False))
    assert job["ok"] and "2 new, 1 already present" in job["message"]

    job = job_for((1, None, "/srv/music", 0, 0, [], False))
    assert not job["ok"] and "unknown error" in job["message"]

    job_id = main._new_job("https://music.apple.com/x")
    monkeypatch.setattr(
        "main._download", mock.MagicMock(side_effect=RuntimeError("boom"))
    )
    main._run_web_download(job_id, "https://music.apple.com/x")
    with main._jobs_lock:
        job = dict(main._jobs.pop(job_id))
    assert job["done"] and not job["ok"] and job["message"] == "boom"


def test_search_limit_env_and_perform_search_edges(monkeypatch):
    import main

    monkeypatch.setenv("SEARCH_RESULT_LIMIT", "2")
    monkeypatch.setattr(
        "main._itunes_entity",
        lambda q, entity, limit: [
            {
                "title": f"{entity}-{i}",
                "artist": "A",
                "url": f"https://music.apple.com/{entity}/{i}",
                "artwork": "",
                "kind": entity,
            }
            for i in range(limit + 2)
        ],
    )
    assert len(main.search_itunes("q")) == 2

    say = mock.MagicMock()
    monkeypatch.setattr(
        "main.search_itunes",
        lambda q: [
            {
                "title": "T" * 80,
                "artist": "A",
                "url": "https://music.apple.com/us/album/a/1",
                "artwork": "",
                "kind": "song",
            }
        ],
    )
    main.perform_search("q", say)
    option = say.call_args.kwargs["blocks"][1]["elements"][0]["options"][0]
    assert len(option["text"]["text"]) <= 75
    assert option["text"]["text"].endswith("...")

    say2 = mock.MagicMock()
    monkeypatch.setattr("main.search_itunes", lambda q: [])
    main.perform_search("nothing", say2)
    assert "No results" in say2.call_args.args[0]

    say3 = mock.MagicMock()
    monkeypatch.setattr(
        "main.search_itunes", mock.MagicMock(side_effect=RuntimeError("api down"))
    )
    main.perform_search("q", say3)
    assert "Error performing search" in say3.call_args.args[0]


def test_handle_app_mentions_ignores_bot_subtype():
    from main import handle_app_mentions

    say = mock.MagicMock()
    handle_app_mentions(
        {"event": {"text": "hi", "subtype": "bot_message"}},
        say,
        mock.MagicMock(),
        mock.MagicMock(),
    )
    say.assert_not_called()


def test_web_handler_api_error_branches(monkeypatch):
    import json
    import urllib.error
    import urllib.request

    import pytest

    from main import _WebHandler

    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr("main.search_itunes", lambda q: [])
    server, base = _serve(_WebHandler)

    def post(path, data, headers=None):
        req = urllib.request.Request(
            f"{base}{path}",
            data=data,
            headers=headers or {"Content-Type": "application/json"},
            method="POST",
        )
        return urllib.request.urlopen(req)

    try:
        with pytest.raises(urllib.error.HTTPError) as err:
            urllib.request.urlopen(f"{base}/api/search")
        assert err.value.code == 400

        monkeypatch.setattr(
            "main.search_itunes",
            mock.MagicMock(side_effect=RuntimeError("itunes down")),
        )
        with pytest.raises(urllib.error.HTTPError) as err2:
            urllib.request.urlopen(f"{base}/api/search?q=x")
        assert err2.value.code == 502

        monkeypatch.setattr("main.search_itunes", lambda q: [])
        with pytest.raises(urllib.error.HTTPError) as err3:
            post("/api/nope", b"{}")
        assert err3.value.code == 404

        with pytest.raises(urllib.error.HTTPError) as err4:
            post("/api/download", b"not-json")
        assert err4.value.code == 400

        with pytest.raises(urllib.error.HTTPError) as err5:
            post("/api/download", b"x" * 9000)
        assert err5.value.code == 400

        monkeypatch.setattr("main._notify_slack", lambda text: False)
        with pytest.raises(urllib.error.HTTPError) as err6:
            post("/api/notify", json.dumps({"text": "hi"}).encode())
        assert err6.value.code == 503
    finally:
        server.shutdown()
        server.server_close()


def test_save_installation_cleans_up_tmp_on_error(tmp_path, monkeypatch):
    import pytest

    import main

    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "installations.json"))
    monkeypatch.setattr(
        "main.os.replace", mock.MagicMock(side_effect=OSError("disk full"))
    )
    with pytest.raises(OSError):
        main._save_installation("T1", {"bot_token": "x"})
    assert list(tmp_path.iterdir()) == []

    monkeypatch.setattr(
        "main.os.unlink", mock.MagicMock(side_effect=OSError("no perms"))
    )
    with pytest.raises(OSError):
        main._save_installation("T2", {"bot_token": "y"})


def test_authorize_missing_token_raises(tmp_path, monkeypatch):
    import pytest

    import main

    monkeypatch.setenv("SLACK_INSTALLATIONS_FILE", str(tmp_path / "missing.json"))
    monkeypatch.setattr(main, "_workspace_tokens", lambda: {})
    context = mock.MagicMock(team_id="T404", enterprise_id="E1")
    with pytest.raises(ValueError, match="T404"):
        main._authorize(context)


def test_notify_slack_failure_returns_false(monkeypatch):
    import main

    monkeypatch.setenv("SLACK_NOTIFY_USER", "U1")
    monkeypatch.setattr(main, "_slack_tokens", lambda: ["a", "b"])

    class FailingClient:
        def __init__(self, token=None):
            self.token = token

        def chat_postMessage(self, **kwargs):
            raise RuntimeError("slack down")

    monkeypatch.setattr(main, "WebClient", FailingClient)
    assert main._notify_slack("hello") is False


def test_valid_apple_url_handles_malformed():
    from main import _valid_apple_url

    assert not _valid_apple_url("https://[bad")


def test_tailscale_command_runs_with_timeout(monkeypatch):
    import main

    fake_run = mock.MagicMock(return_value="ok")
    monkeypatch.setattr("main.subprocess.run", fake_run)
    assert main._tailscale_command("status", "--json") == "ok"
    fake_run.assert_called_once_with(
        ["tailscale", "status", "--json"],
        capture_output=True,
        text=True,
        timeout=30,
    )


def test_start_server_uses_default_tls_dir_when_env_unset(tmp_path, monkeypatch):
    import main

    cert, key = _openssl_cert(tmp_path)
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("SLACK_OAUTH_CERT", raising=False)
    monkeypatch.delenv("SLACK_OAUTH_KEY", raising=False)
    monkeypatch.setattr(main, "_TLS_RENEWALS", {})
    monkeypatch.setattr(main, "_tailscale_fqdn", lambda: "host.ts.net")
    tls_dir = tmp_path / ".config/music-bot/tls"
    created = []

    def fake_ensure(fqdn, cert_file, key_file):
        created.append((fqdn, cert_file, key_file))
        tls_dir.mkdir(parents=True, exist_ok=True)
        (tls_dir / f"{fqdn}.crt").write_bytes(cert.read_bytes())
        (tls_dir / f"{fqdn}.key").write_bytes(key.read_bytes())

    monkeypatch.setattr("main._ensure_tailscale_cert", fake_ensure)
    server = main._start_server(main._WebHandler, 0, "127.0.0.1", "Web")
    try:
        assert created == [
            (
                "host.ts.net",
                str(tls_dir / "host.ts.net.crt"),
                str(tls_dir / "host.ts.net.key"),
            )
        ]
        assert server.tls_context is not None
    finally:
        server.shutdown()
        server.server_close()


def test_install_script_syntax():
    """install.sh is a bash script; verify it parses cleanly."""
    import shutil
    import subprocess
    from pathlib import Path

    import pytest

    bash = shutil.which("bash")
    if not bash:
        pytest.skip("bash not available")
    script = Path(__file__).resolve().parent.parent / "install.sh"
    result = subprocess.run(
        [bash, "-n", str(script)], capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr


def _docker_usable():
    import shutil
    import subprocess

    if not shutil.which("docker"):
        return False
    result = subprocess.run(
        ["docker", "info"], capture_output=True, text=True, check=False
    )
    return result.returncode == 0


def test_install_script_requires_root():
    import subprocess
    from pathlib import Path

    import pytest

    if os.geteuid() == 0:
        pytest.skip("running as root")
    script = Path(__file__).resolve().parent.parent / "install.sh"
    result = subprocess.run(
        ["bash", str(script)], capture_output=True, text=True, check=False
    )
    assert result.returncode == 1
    assert "Please run as root" in result.stdout


def _write_install_test_files(tmp_path, with_env=True, with_tools=True):
    import shutil
    from pathlib import Path

    repo = Path(__file__).resolve().parent.parent
    shutil.copy(repo / "install.sh", tmp_path / "install.sh")
    if with_env:
        (tmp_path / ".env").write_text("MUSIC_DIR=/srv/music\n")
    stubs = tmp_path / "stubs"
    stubs.mkdir(exist_ok=True)
    sudo = stubs / "sudo"
    sudo.write_text(
        "#!/bin/sh\n"
        'while [ "$#" -gt 0 ]; do\n'
        '  case "$1" in\n'
        "    -u) shift 2 ;;\n"
        "    -E|-H) shift ;;\n"
        "    --) shift; break ;;\n"
        "    *) break ;;\n"
        "  esac\n"
        "done\n"
        'exec "$@"\n'
    )
    sudo.chmod(0o755)
    systemctl = stubs / "systemctl"
    systemctl.write_text('#!/bin/sh\necho "$@" >> /repo/systemctl.log\nexit 0\n')
    systemctl.chmod(0o755)
    if with_tools:
        fakebin = tmp_path / "fakebin"
        fakebin.mkdir(exist_ok=True)
        for name in ("uv", "hiro"):
            tool = fakebin / name
            tool.write_text("#!/bin/sh\nexit 0\n")
            tool.chmod(0o755)


def _run_install_container(tmp_path, path, command, timeout=180):
    import subprocess

    return subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "-v",
            f"{tmp_path}:/repo",
            "-w",
            "/repo",
            "-e",
            "SUDO_USER=root",
            "-e",
            "USER=root",
            "-e",
            f"PATH={path}",
            "debian:13",
            "bash",
            "-c",
            command,
        ],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def test_install_script_container_success(tmp_path):
    """Run install.sh as real root in a container and inspect its output."""
    import pytest

    if not _docker_usable():
        pytest.skip("docker not available")
    _write_install_test_files(tmp_path)
    path = (
        "/repo/stubs:/repo/fakebin:/usr/local/sbin:/usr/local/bin:"
        "/usr/sbin:/usr/bin:/sbin:/bin"
    )
    result = _run_install_container(
        tmp_path,
        path,
        "bash /repo/install.sh && "
        "cat /etc/systemd/system/music-bot.service && "
        "stat -c %U:%G /srv/music",
    )
    output = result.stdout + result.stderr
    assert result.returncode == 0, output
    assert "All prerequisites met" in result.stdout
    assert "MusicBot installed and running" in result.stdout
    assert "hiro is not logged in yet" in result.stdout
    assert "Description=MusicBot Slack Service" in result.stdout
    assert "User=root" in result.stdout
    assert "WorkingDirectory=/repo" in result.stdout
    assert "ExecStart=/root/.local/bin/uv run main.py" in result.stdout
    assert "Restart=always" in result.stdout
    assert "RestartSec=5" in result.stdout
    assert "EnvironmentFile=/repo/.env" in result.stdout
    assert "WantedBy=multi-user.target" in result.stdout
    assert "\nroot:root\n" in result.stdout
    log = (tmp_path / "systemctl.log").read_text().splitlines()
    assert log == ["daemon-reload", "enable music-bot", "start music-bot"]


def test_install_script_container_failures(tmp_path):
    """Missing uv, hiro, and .env each stop the installer with exit 1."""
    import pytest

    if not _docker_usable():
        pytest.skip("docker not available")
    _write_install_test_files(tmp_path)
    no_tools = (
        "/repo/stubs:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    )
    with_tools = (
        "/repo/stubs:/repo/fakebin:/usr/local/sbin:/usr/local/bin:"
        "/usr/sbin:/usr/bin:/sbin:/bin"
    )

    missing_uv = _run_install_container(tmp_path, no_tools, "bash /repo/install.sh")
    assert missing_uv.returncode == 1
    assert "'uv' is not installed" in missing_uv.stdout

    (tmp_path / ".env").unlink()
    missing_env = _run_install_container(tmp_path, with_tools, "bash /repo/install.sh")
    assert missing_env.returncode == 1
    assert ".env file not found" in missing_env.stdout

    (tmp_path / ".env").write_text("MUSIC_DIR=/srv/music\n")
    (tmp_path / "fakebin" / "hiro").unlink()
    missing_hiro = _run_install_container(tmp_path, with_tools, "bash /repo/install.sh")
    assert missing_hiro.returncode == 1
    assert "'hiro' is not installed" in missing_hiro.stdout


def test_web_download_rejects_duplicate_job_id(monkeypatch):
    """A caller-supplied job id must not overwrite an existing job."""
    import json
    import threading
    import urllib.error
    import urllib.request
    from http.server import ThreadingHTTPServer

    import main
    from main import _WebHandler

    monkeypatch.delenv("DOWNLOADER_TOKEN", raising=False)
    monkeypatch.setattr(
        "main._download",
        lambda url, on_progress: (
            0,
            {"output": "/srv/music/x.m4a"},
            "/srv/music",
            1,
            0,
            [],
            False,
        ),
    )
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"

    def post():
        req = urllib.request.Request(
            f"{base}/api/download",
            data=json.dumps(
                {
                    "url": "https://music.apple.com/us/album/a/1",
                    "id": "dup-job-12345678",
                }
            ).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        return urllib.request.urlopen(req)

    try:
        with post() as res:
            assert res.status == 202
        try:
            post()
            raise AssertionError("expected 409 for duplicate job id")
        except urllib.error.HTTPError as err:
            assert err.code == 409
            assert b"job id already exists" in err.read()
    finally:
        server.shutdown()
        server.server_close()
        with main._jobs_lock:
            main._jobs.pop("dup-job-12345678", None)


def test_new_job_prunes_expired_and_capped_jobs(monkeypatch):
    import time

    import main

    monkeypatch.setattr(main, "_jobs", {})
    monkeypatch.setattr(main, "_JOBS_MAX", 2)
    monkeypatch.setattr(main, "_JOB_TTL_SECONDS", 60)

    stale = main._new_job("https://music.apple.com/a")
    main._update_job(stale, done=True)
    main._jobs[stale]["created_at"] = time.time() - 120
    fresh = main._new_job("https://music.apple.com/b")
    assert stale not in main._jobs

    main._update_job(fresh, done=True)
    second = main._new_job("https://music.apple.com/c")
    main._update_job(second, done=True)
    third = main._new_job("https://music.apple.com/d")
    assert len(main._jobs) == 2
    assert fresh not in main._jobs
    assert second in main._jobs and third in main._jobs
