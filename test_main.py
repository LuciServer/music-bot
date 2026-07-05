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
            "text": "<@U123> download https://music.apple.com/us/album/test/123",
            "channel": "C123"
        }
    }
    say_mock = mock.MagicMock()
    say_mock.return_value = {"ts": "1234.5678", "channel": "C123"}
    logger_mock = mock.MagicMock()
    client_mock = mock.MagicMock()
    
    with mock.patch("main.subprocess.Popen") as mock_popen:
        mock_process = mock.MagicMock()
        mock_process.stdout.readline.side_effect = ["Starting 0%\n", "Progress 50%\n", "Done 100%\n", ""]
        mock_process.wait.return_value = 0
        mock_popen.return_value = mock_process
        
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
            
            handle_app_mentions(body, say_mock, logger_mock, client_mock)
            
            # Verify say was called with starting message
            say_mock.assert_any_call("Starting download... [ 0% ]")
            
            # Verify subprocess was called with correct args
            mock_popen.assert_called_once_with(
                ["amdl", "https://music.apple.com/us/album/test/123"],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1
            )
            
            # Verify that client.chat_update was called at least once
            assert client_mock.chat_update.called

def test_handle_app_mentions_search_command():
    """Test that the bot correctly routes a search command."""
    from main import handle_app_mentions
    body = {
        "event": {
            "text": "<@U123> search Daft Punk",
            "channel": "C123"
        }
    }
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
        "actions": [{
            "selected_option": {"value": "https://music.apple.com/test"}
        }],
        "container": {
            "channel_id": "C123",
            "message_ts": "1234.5678"
        }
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
            blocks=[]
        )
        mock_thread_class.assert_called_once()
        mock_thread_instance.start.assert_called_once()

def test_handle_app_mentions_invalid_command():
    """Test that the bot correctly handles an invalid command."""
    from main import handle_app_mentions
    
    body = {
        "event": {
            "text": "<@U123> hello",
            "channel": "C123"
        }
    }
    say_mock = mock.MagicMock()
    logger_mock = mock.MagicMock()
    client_mock = mock.MagicMock()
    
    handle_app_mentions(body, say_mock, logger_mock, client_mock)
    
    # Verify say was called with error message
    say_mock.assert_called_once_with("Hi there! I didn't recognize that command. Try `@MusicBot download <url>` or `@MusicBot search <query>`")
