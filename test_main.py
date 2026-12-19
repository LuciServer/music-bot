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
