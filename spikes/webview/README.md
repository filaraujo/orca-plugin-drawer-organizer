# Webview spike (#71)

Throwaway, Windows-only test plugin: can the drawer organizer be a thin plugin where Orca's tab only shows the web app and exports arrive as browser downloads (zip) instead of files written by Python?

`webview_spike.py` is the whole plugin, no build step: install it as-is (Plugins → *Install from file*). It has its own key (`webview_spike`) and tab (**Webview Spike**), so it sits next to `drawer_insert`.

The page runs five checks, each with a PASS/FAIL badge: zip download, single STL download, remote HTTPS page, localStorage + IndexedDB across a restart, and `<input type=file>`. Python only lists the Windows save folders (Downloads, Desktop, Documents, home, temp, plugin storage) and finds the spike's downloads in them; it writes nothing.

Not part of the release build or CI. Delete this folder once #71 is decided.
