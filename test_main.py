import os
import unittest.mock as mock

os.environ["SLACK_BOT_TOKEN"] = "xoxb-test"
os.environ["SLACK_APP_TOKEN"] = "xapp-test"

# Mock the _init_middleware_list to prevent auth.test API call during App initialization
with mock.patch("slack_bolt.App._init_middleware_list"):
    from main import app  # noqa: E402

def test_app_initialization():
    """Test that the Slack app initializes correctly."""
    assert app is not None

def test_handle_app_mentions_valid_url():
    """Test that the bot correctly parses a valid URL and spawns the subprocess."""
    from main import handle_app_mentions
    import subprocess
    
    body = {
        "event": {
            "text": "<@U123> download https://music.apple.com/us/album/test/123"
        }
    }
    say_mock = mock.MagicMock()
    logger_mock = mock.MagicMock()
    
    with mock.patch("main.subprocess.run") as mock_run:
        # Mock thread to run synchronously for test
        with mock.patch("main.threading.Thread") as mock_thread_class:
            mock_thread_instance = mock.MagicMock()
            mock_thread_class.return_value = mock_thread_instance
            
            # Actually call the target function synchronously to test it
            def start_thread():
                target = mock_thread_class.call_args[1].get('target', mock_thread_class.call_args[0][0] if len(mock_thread_class.call_args[0]) > 0 else mock_thread_class.call_args[1].get('target'))
                args = mock_thread_class.call_args[1].get('args', tuple())
                target(*args)
            
            mock_thread_instance.start = start_thread
            
            handle_app_mentions(body, say_mock, logger_mock)
            
            # Verify say was called with starting message
            say_mock.assert_any_call("Starting download...")
            
            # Verify subprocess was called with correct args
            mock_run.assert_called_once_with(
                ["amdl", "https://music.apple.com/us/album/test/123"],
                capture_output=True,
                text=True,
                check=True
            )

def test_handle_app_mentions_invalid_command():
    """Test that the bot correctly handles an invalid command."""
    from main import handle_app_mentions
    
    body = {
        "event": {
            "text": "<@U123> hello"
        }
    }
    say_mock = mock.MagicMock()
    logger_mock = mock.MagicMock()
    
    handle_app_mentions(body, say_mock, logger_mock)
    
    # Verify say was called with error message
    say_mock.assert_called_once_with("Hi there! I didn't recognize that command. Try `@MusicBot download <apple-music-url>`")
