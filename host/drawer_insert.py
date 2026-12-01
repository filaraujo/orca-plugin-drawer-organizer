"""Drawer Insert Generator — OrcaSlicer plugin host.

Thin host: adds a 'Drawer Insert' top-bar tab with the bundled HTML/JS app (all geometry runs
there, in manifold-3d WASM) and does the few things a page cannot: pick a
folder and write files. All Orca-specific API calls live in this file.

This file is the template; `npm run build` replaces PAGE_B64 with the bundled
app and writes the installable plugin to dist/.
"""

# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Drawer Insert Generator"
# description = "Design cabinet drawer inserts, split them to fit your bed, export STLs."
# author = "filaraujo"
# version = "0.1.0"
# ///

import base64
import ctypes
import json
import os
import re

import orca

PAGE_B64 = "__PAGE_B64__"
TAB_NAME = "Drawer Insert"
DEFAULT_FOLDER = os.path.join(os.path.expanduser("~"), "Documents", "DrawerInserts")


def page_html():
    return base64.b64decode(PAGE_B64).decode("utf-8")


# --------------------------------------------------------------------------- #
# Folder picker (Windows shell dialog via ctypes; no tkinter in Orca's Python)
# --------------------------------------------------------------------------- #

class _BROWSEINFOW(ctypes.Structure):
    _fields_ = [
        ("hwndOwner", ctypes.c_void_p),
        ("pidlRoot", ctypes.c_void_p),
        ("pszDisplayName", ctypes.c_wchar_p),
        ("lpszTitle", ctypes.c_wchar_p),
        ("ulFlags", ctypes.c_uint),
        ("lpfn", ctypes.c_void_p),
        ("lParam", ctypes.c_void_p),
        ("iImage", ctypes.c_int),
    ]


_BFFCALLBACK = ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_uint,
                                  ctypes.c_void_p, ctypes.c_void_p) if os.name == "nt" else None


def pick_folder(start=None, title="Export STLs to folder"):
    """Return the chosen folder, or None if cancelled / unsupported.

    `start` is preselected in the dialog when it exists."""
    if os.name != "nt":
        return None
    shell32 = ctypes.windll.shell32
    ole32 = ctypes.windll.ole32
    user32 = ctypes.windll.user32
    user32.SendMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_void_p]
    shell32.SHBrowseForFolderW.restype = ctypes.c_void_p
    shell32.SHGetPathFromIDListW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    ole32.OleInitialize.argtypes = [ctypes.c_void_p]
    ole32.OleInitialize.restype = ctypes.c_long
    display = ctypes.create_unicode_buffer(260)
    info = _BROWSEINFOW()
    info.pszDisplayName = ctypes.cast(display, ctypes.c_wchar_p)
    info.lpszTitle = title
    info.ulFlags = 0x0001 | 0x0040  # BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE
    start_buf = ctypes.create_unicode_buffer(start) if start and os.path.isdir(start) else None

    def on_event(hwnd, msg, _lparam, data):
        if msg == 1 and data:  # BFFM_INITIALIZED -> BFFM_SETSELECTIONW(path)
            user32.SendMessageW(hwnd, 0x0467, 1, data)
        return 0

    callback = _BFFCALLBACK(on_event)  # must outlive the dialog call
    if start_buf is not None:
        info.lpfn = ctypes.cast(callback, ctypes.c_void_p)
        info.lParam = ctypes.cast(start_buf, ctypes.c_void_p)
    # BIF_NEWDIALOGSTYLE needs OLE on this thread. S_OK/S_FALSE (>= 0) must be
    # balanced by OleUninitialize; a failure (e.g. RPC_E_CHANGED_MODE) must not.
    ole_ok = ole32.OleInitialize(None) >= 0
    try:
        pidl = shell32.SHBrowseForFolderW(ctypes.byref(info))
    finally:
        if ole_ok:
            ole32.OleUninitialize()
    if not pidl:
        return None
    path = ctypes.create_unicode_buffer(1024)
    ok = shell32.SHGetPathFromIDListW(pidl, path)
    ole32.CoTaskMemFree(pidl)
    return path.value if ok else None


# --------------------------------------------------------------------------- #
# Plugin settings (plugin storage folder; remembers the last export folder)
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
    with open(_settings_path(), "w", encoding="utf-8") as fh:
        json.dump(settings, fh, indent=2)


def last_folder():
    return load_settings().get("lastFolder") or DEFAULT_FOLDER


# --------------------------------------------------------------------------- #
# File writing
# --------------------------------------------------------------------------- #

_SAFE_NAME = re.compile(r"^[\w\-. ]+$")


def save_files(folder, files):
    if not folder:
        raise ValueError("No output folder")
    folder = os.path.abspath(os.path.expanduser(folder))
    # Only create when missing: Orca's audit hook treats makedirs on an existing
    # folder as a "create" request and prompts for it.
    if not os.path.isdir(folder):
        os.makedirs(folder)
    written = []
    for f in files:
        name = f.get("name", "")
        if not _SAFE_NAME.match(name) or name in (".", ".."):
            raise ValueError(f"Unsafe file name: {name!r}")
        path = os.path.join(folder, name)
        with open(path, "wb") as fh:
            fh.write(base64.b64decode(f["base64"]))
        written.append(path)
    return written


# --------------------------------------------------------------------------- #
# Top-bar page (Pages capability, like other device/hub tabs)
# --------------------------------------------------------------------------- #

class DrawerInsertPage(orca.pages.PagesPluginCapabilityBase):
    """The 'Drawer Insert' tab. Answers the page's requests."""

    def get_name(self):
        return TAB_NAME

    def get_ui(self):
        return page_html()

    def reply(self, msg_id, ok, result=None, error=None):
        self.post_message({"type": "reply", "id": msg_id, "ok": ok,
                           "result": result, "error": error})

    def _export(self, files):
        """Ask for a folder (starting at the last one), then write the files."""
        start = last_folder()
        if not os.path.isdir(start):
            start = DEFAULT_FOLDER
            if not os.path.isdir(start):
                os.makedirs(start)
        folder = pick_folder(start)
        if not folder:
            return {"cancelled": True}
        written = save_files(folder, files)
        settings = load_settings()
        settings["lastFolder"] = folder
        save_settings(settings)
        return {"cancelled": False, "folder": folder, "written": written}

    def on_message(self, msg):
        if not isinstance(msg, dict):
            return
        msg_id = msg.get("id")
        kind = msg.get("type")
        try:
            if kind == "hello":
                result = {"lastFolder": last_folder(),
                          "storage": str(orca.host.plugin.storage())}
            elif kind == "export":
                result = self._export(msg.get("files") or [])
            else:
                raise ValueError(f"Unknown request: {kind}")
            self.reply(msg_id, True, result)
        except Exception as exc:  # never let the tab die on a bug
            self.reply(msg_id, False, error=f"{type(exc).__name__}: {exc}")


@orca.plugin
class DrawerInsertPlugin(orca.base):
    def register_capabilities(self):
        try:
            orca.request_permissions(fs_readwrite=[DEFAULT_FOLDER])
        except Exception:
            pass  # older builds may not expose the declaration
        orca.register_capability(DrawerInsertPage)
