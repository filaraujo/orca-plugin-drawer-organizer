"""Drawer Organizer — OrcaSlicer plugin shim.

Adds a 'Drawer Organizer' top-bar tab that loads the web app (all of the UI and
geometry) from APP_URL, and keeps the app's designs and settings in the
plugin's storage folder. That is all Python does: exports are zip downloads
and "Open design file…" is a file input, both in the page.

APP_URL is the hosted app unless the DRAWER_INSERT_APP_URL environment variable
names another (a local server while developing: `npm run serve`).

This file is the template; `npm run build` fills APP_URL and the version and
writes the installable plugin to dist/.
"""

# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Drawer Organizer"
# description = "Design cabinet drawer inserts, split them to fit your bed, export STLs."
# author = "filaraujo"
# version = "__VERSION__"
# ///

import json
import os
import re
import time
import uuid

import orca

BUILT_IN_APP_URL = "__APP_URL__"
# The same check the build applies to --app-url (scripts/build.mjs).
_APP_URL = re.compile(r'^https?://[^\s"\\]+$')


def _app_url():
    """DRAWER_INSERT_APP_URL when it is an http(s) URL, else the built-in one."""
    override = os.environ.get("DRAWER_INSERT_APP_URL")
    if override and _APP_URL.match(override):
        return override
    if override:
        print(f"Drawer Organizer: ignoring DRAWER_INSERT_APP_URL={override!r}, not an http(s) URL")
    return BUILT_IN_APP_URL


APP_URL = _app_url()
TAB_NAME = "Drawer Organizer"
# The request/reply protocol the app speaks (BRIDGE_VERSION in src/web/orca.ts).
# Bump both when a request is added or changes shape.
BRIDGE_VERSION = 1


# --------------------------------------------------------------------------- #
# Settings: <storage>/settings.json (the defaults for new designs)
# --------------------------------------------------------------------------- #

def _settings_path():
    return os.path.join(str(orca.host.plugin.storage()), "settings.json")


def load_settings():
    try:
        with open(_settings_path(), encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_settings(settings):
    path = _settings_path()
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(settings, fh, indent=2)
    os.replace(tmp, path)


def get_defaults():
    """The user's defaults for new designs (validated by the page), or None."""
    value = load_settings().get("defaults")
    return value if isinstance(value, dict) else None


def set_defaults(defaults):
    if not isinstance(defaults, dict):
        raise ValueError("defaults must be an object")
    settings = load_settings()  # keeps keys older versions wrote
    settings["defaults"] = defaults
    save_settings(settings)


# --------------------------------------------------------------------------- #
# Saved designs: <storage>/designs/<id>.json
# --------------------------------------------------------------------------- #

_DESIGN_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAX_DESIGN_BYTES = 5 * 1024 * 1024
# Caps on what the app can make Python write, so a misbehaving page can't fill the disk.
MAX_DESIGNS = 1000
MAX_TOTAL_DESIGN_BYTES = 200 * 1024 * 1024


def designs_folder():
    folder = os.path.join(str(orca.host.plugin.storage()), "designs")
    os.makedirs(folder, exist_ok=True)
    return folder


def _design_path(design_id):
    if not isinstance(design_id, str) or not _DESIGN_ID.match(design_id):
        raise ValueError(f"Bad design id: {design_id!r}")
    return os.path.join(designs_folder(), design_id + ".json")


def _check_design_text(text):
    if not isinstance(text, str) or len(text.encode("utf-8")) > MAX_DESIGN_BYTES:
        raise ValueError("Design must be JSON text under 5 MB")
    if not isinstance(json.loads(text), dict):
        raise ValueError("Design must be a JSON object")


def _check_room(path, size):
    """Refuse a write that would pass MAX_DESIGNS or MAX_TOTAL_DESIGN_BYTES."""
    count, total = 0, 0
    for entry in os.scandir(designs_folder()):
        if entry.is_file() and entry.name.endswith(".json") and entry.path != path:
            count += 1
            total += entry.stat().st_size
    if count + 1 > MAX_DESIGNS:
        raise ValueError(f"Too many saved designs (limit {MAX_DESIGNS}); delete some first")
    if total + size > MAX_TOTAL_DESIGN_BYTES:
        raise ValueError(f"Saved designs would pass {MAX_TOTAL_DESIGN_BYTES // (1024 * 1024)} MB; delete some first")


def list_designs():
    """Saved designs, most recently changed first: [{id, name, modified}] (ms)."""
    out = []
    for entry in os.scandir(designs_folder()):
        if not entry.is_file() or not entry.name.endswith(".json"):
            continue
        design_id = entry.name[:-5]
        if not _DESIGN_ID.match(design_id):
            continue
        try:
            with open(entry.path, encoding="utf-8") as fh:
                name = json.load(fh).get("name")
        except (OSError, ValueError, AttributeError):
            name = None
        out.append({
            "id": design_id,
            "name": name if isinstance(name, str) else f"{design_id} (unreadable)",
            "modified": int(entry.stat().st_mtime * 1000),
        })
    out.sort(key=lambda d: (-d["modified"], d["id"]))
    return out


def read_design(design_id):
    with open(_design_path(design_id), encoding="utf-8") as fh:
        return fh.read()


def write_design(design_id, text):
    """Save a design; a missing id creates a new one. Returns the id."""
    _check_design_text(text)
    if not design_id:
        design_id = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]
    path = _design_path(design_id)
    _check_room(path, len(text.encode("utf-8")))
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)  # never leave a half-written design
    return design_id


def delete_design(design_id):
    path = _design_path(design_id)
    if os.path.exists(path):
        os.remove(path)


# --------------------------------------------------------------------------- #
# One-time copy from the old storage. Up to 0.5.0 the plugin file was
# drawer_insert.py, so Orca kept its storage under the key drawer_insert, in
# <orca_plugins>/plugin_data/drawer_insert. A copy installed from file as
# drawer-organizer_any.py gets plugin_data/drawer-organizer_any beside it; one
# from the hub gets plugin_data/_subscribed/<user_id>/<uuid>. The first time
# this storage is used while still empty, copy the old designs and settings
# into it. The old storage is only read, never changed. An in-progress marker
# lets an interrupted copy resume; a done marker keeps this from running again.
# --------------------------------------------------------------------------- #

OLD_STORAGE_KEY = "drawer_insert"
SUBSCRIBED_DIR = "_subscribed"  # OrcaSlicer's PLUGIN_SUBSCRIBED_DIR
# 0.5.1's marker was migrated-from-drawer_insert.json; a hub install wrote it
# without finding the old storage, so this one has a new name and those retry.
MIGRATION_MARKER = "copied-from-drawer_insert.json"
MIGRATION_IN_PROGRESS = "copying-from-drawer_insert.json"
_migration_checked = False


def _old_storage(storage):
    """The drawer_insert storage: in plugin_data, above _subscribed/<user_id>/ for a hub install."""
    parent = os.path.dirname(os.path.normpath(storage))
    if os.path.basename(os.path.dirname(parent)) == SUBSCRIBED_DIR:
        parent = os.path.dirname(os.path.dirname(parent))
    return os.path.join(parent, OLD_STORAGE_KEY)


def _storage_is_empty(storage):
    if os.path.exists(os.path.join(storage, "settings.json")):
        return False
    folder = os.path.join(storage, "designs")
    return not (os.path.isdir(folder) and any(n.endswith(".json") for n in os.listdir(folder)))


def _copy_new(src, dst):
    """Copy src to dst unless dst exists; never overwrites, never leaves a partial dst."""
    if os.path.exists(dst):
        return False
    with open(src, "rb") as fh:
        data = fh.read()
    tmp = f"{dst}.{uuid.uuid4().hex[:8]}.tmp"
    try:
        with open(tmp, "xb") as out:
            out.write(data)
        try:
            os.link(tmp, dst)  # fails if dst appeared meanwhile
        except FileExistsError:
            return False
        except OSError:  # no hard links on this file system
            if os.path.exists(dst):
                return False
            os.replace(tmp, dst)
        return True
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def _same_path(a, b):
    return os.path.normcase(os.path.normpath(a)) == os.path.normcase(os.path.normpath(b))


def _write_json(path, value):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(value, fh)
    os.replace(tmp, path)


def migrate_old_storage():
    """Copy designs and settings from the drawer_insert storage, once, into an empty storage.

    Returns the number of designs copied: 0 when it already ran, there is nothing
    to copy, or this storage already holds designs or settings. A copy that
    stopped partway (its in-progress marker is still there) carries on."""
    storage = str(orca.host.plugin.storage())
    marker = os.path.join(storage, MIGRATION_MARKER)
    in_progress = os.path.join(storage, MIGRATION_IN_PROGRESS)
    old = _old_storage(storage)
    if os.path.exists(marker) or _same_path(old, storage):
        return 0
    found = os.path.isdir(old)
    copied = skipped = 0
    if found and (os.path.exists(in_progress) or _storage_is_empty(storage)):
        os.makedirs(storage, exist_ok=True)
        _write_json(in_progress, {"from": old, "at": int(time.time())})
        old_designs = os.path.join(old, "designs")
        if os.path.isdir(old_designs):
            names = sorted(n for n in os.listdir(old_designs) if n.endswith(".json") and _DESIGN_ID.match(n[:-5]))
            names = [n for n in names if os.path.isfile(os.path.join(old_designs, n))]
            skipped = max(0, len(names) - MAX_DESIGNS)
            folder = designs_folder()
            total = 0
            for name in names[:MAX_DESIGNS]:
                src, dst = os.path.join(old_designs, name), os.path.join(folder, name)
                if os.path.exists(dst):  # copied by an earlier, interrupted run
                    total += os.path.getsize(dst)
                    continue
                size = os.path.getsize(src)
                if size > MAX_DESIGN_BYTES or total + size > MAX_TOTAL_DESIGN_BYTES:
                    skipped += 1
                    continue
                if _copy_new(src, dst):
                    copied += 1
                    total += size
        old_settings = os.path.join(old, "settings.json")
        if os.path.isfile(old_settings):
            _copy_new(old_settings, _settings_path())
    os.makedirs(storage, exist_ok=True)
    _write_json(marker, {"from": old, "found": found, "designs": copied, "skipped": skipped, "at": int(time.time())})
    if os.path.exists(in_progress):
        os.remove(in_progress)
    if copied or skipped:
        print(f"Drawer Organizer: copied {copied} saved design(s) from the {OLD_STORAGE_KEY} plugin's storage"
              + (f", skipped {skipped} over the size or count limits" if skipped else ""))
    return copied


def _migrate_once():
    """migrate_old_storage() on the first request of each run; a failure never breaks the tab."""
    global _migration_checked
    if _migration_checked:
        return
    _migration_checked = True
    try:
        migrate_old_storage()
    except Exception as exc:
        print(f"Drawer Organizer: couldn't copy designs from the {OLD_STORAGE_KEY} storage: {exc}")


def handle(msg):
    """One request from the app -> its result. Raises on a bad request."""
    _migrate_once()
    kind = msg.get("type")
    if kind == "hello":
        return {"bridgeVersion": BRIDGE_VERSION}
    if kind == "listDesigns":
        return list_designs()
    if kind == "readDesign":
        return {"id": msg.get("designId"), "text": read_design(msg.get("designId"))}
    if kind == "writeDesign":
        return {"id": write_design(msg.get("designId"), msg.get("text"))}
    if kind == "deleteDesign":
        delete_design(msg.get("designId"))
        return None
    if kind == "getDefaults":
        return get_defaults()
    if kind == "setDefaults":
        set_defaults(msg.get("defaults"))
        return None
    raise ValueError(f"Unknown request: {kind}")


# --------------------------------------------------------------------------- #
# The tab (Pages capability). Orca takes the page as an HTML string, so the tab
# starts on a small inline page that moves to the app; Orca keeps window.orca on
# the page it navigates to.
# --------------------------------------------------------------------------- #

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Drawer Organizer</title>
<style>
  body { margin:0; height:100vh; display:grid; place-items:center; font:14px/1.5 "Segoe UI", system-ui, sans-serif; color:#3b4250; background:#f6f7f9; }
  main { max-width:420px; padding:24px; text-align:center; }
  button { font:inherit; padding:6px 14px; border-radius:7px; border:1px solid #cfd4dc; background:#fff; cursor:pointer; }
  code { font-size:12px; word-break:break-all; }
</style>
</head>
<body>
<main>
  <p id="msg">Loading Drawer Organizer…</p>
  <p id="fail" hidden>Drawer Organizer couldn't reach <code id="url"></code>. It needs an internet connection.<br><br><button id="retry">Try again</button> <button id="open">Open anyway</button></p>
</main>
<script>
"use strict";
const APP_URL = __APP_URL_JSON__;
document.getElementById("url").textContent = APP_URL;
const open = () => location.replace(APP_URL);
function fail() {
  document.getElementById("msg").hidden = true;
  document.getElementById("fail").hidden = false;
}
function go() {
  document.getElementById("msg").hidden = false;
  document.getElementById("fail").hidden = true;
  // Leave this page only once the app answers (an opaque reply is enough): a
  // tab sent to an unreachable page can't come back.
  const timer = setTimeout(fail, 15000);
  fetch(APP_URL, { mode: "no-cors", cache: "no-store" }).then(open, fail).finally(() => clearTimeout(timer));
}
document.getElementById("retry").onclick = go;
document.getElementById("open").onclick = open;
go();
</script>
</body>
</html>
"""


def page_html():
    return PAGE.replace("__APP_URL_JSON__", json.dumps(APP_URL).replace("</", "<\\/"))


class DrawerInsertPage(orca.pages.PagesPluginCapabilityBase):
    """The 'Drawer Organizer' tab. Answers the app's storage requests."""

    def get_name(self):
        return TAB_NAME

    def get_ui(self):
        return page_html()

    def on_message(self, msg):
        if isinstance(msg, str):
            try:
                msg = json.loads(msg)
            except ValueError:
                return
        if not isinstance(msg, dict):
            return
        try:
            reply = {"type": "reply", "id": msg.get("id"), "ok": True, "result": handle(msg)}
        except Exception as exc:  # never let the tab die on a bug
            reply = {"type": "reply", "id": msg.get("id"), "ok": False, "error": f"{type(exc).__name__}: {exc}"}
        self.post_message(reply)


@orca.plugin
class DrawerInsertPlugin(orca.base):
    def register_capabilities(self):
        # No permissions: designs and settings live in the plugin's own storage folder
        # (the one-time copy only reads the old plugin_data/drawer_insert storage).
        orca.register_capability(DrawerInsertPage)
