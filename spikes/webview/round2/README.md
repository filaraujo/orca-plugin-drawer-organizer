# Webview spike, round 2 (#71)

Round 1 (`../webview_spike.py`) showed downloads and file open work, but the inline page has no localStorage or IndexedDB, and navigating the tab to a remote page broke it. Round 2 asks: does a thin Python plugin plus a web app served from a URL work? The app is served from localhost; Python only keeps values in the plugin's storage folder.

- `page/index.html`: the app page and all its checks, one file. `page/serve.py` serves it at <http://localhost:8765/> (127.0.0.1 only, no-store). `python -m http.server 8765 --bind 127.0.0.1` in `page/` works too.
- `webview_spike2_win_x86_64.py`: the plugin, installed as-is (key `webview_spike2`, tab **Webview Spike 2**). `APP_URL` at the top is the only setting. Its tab is a small inline launcher that opens the app as the tab's page (check a) or in an iframe below it (check b). In the iframe, the launcher relays the app's messages to Python and back.

The app shows PASS/FAIL for: page load, tab stays usable, the Python bridge (reply, save + read back, after a restart), localStorage + IndexedDB (write, after a restart), zip download and file picker. It remembers what it wrote (localStorage, and plugin storage when the bridge works) and tells a restart from the plugin's boot id, so restart checks resolve on their own. Nothing scans the disk: the zip check passes when you pick the saved zip and it matches byte for byte.

Not part of the release build or CI. Delete with the rest of `spikes/webview/` once #71 is decided.
