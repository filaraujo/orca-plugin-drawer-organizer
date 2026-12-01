"""Drawer Insert Generator — OrcaSlicer plugin host.

Thin host: opens a dock panel with the bundled HTML/JS app (all geometry runs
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
import os
import re

import orca

PAGE_B64 = "__PAGE_B64__"
PANEL_TITLE = "Drawer Insert"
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


def pick_folder(title="Choose output folder"):
    """Return the chosen folder, or None if cancelled / unsupported."""
    if os.name != "nt":
        return None
    shell32 = ctypes.windll.shell32
    ole32 = ctypes.windll.ole32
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
# File writing
# --------------------------------------------------------------------------- #

_SAFE_NAME = re.compile(r"^[\w\-. ]+$")


def save_files(folder, files):
    if not folder:
        raise ValueError("No output folder")
    folder = os.path.abspath(os.path.expanduser(folder))
    os.makedirs(folder, exist_ok=True)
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
# Dock panel
# --------------------------------------------------------------------------- #

class Panel:
    """Owns the dock panel and answers the page's requests."""

    def __init__(self):
        self.handle = None

    def open(self):
        if self.handle is not None and self.handle.is_open():
            self.handle.show()
            return
        self.handle = orca.host.ui.create_dock_panel(
            html=page_html(),
            title=PANEL_TITLE,
            width=360,
            height=640,
            on_message=self.on_message,
            on_close=self.on_close,
            dock="right",
        )

    def on_close(self, *_args):
        self.handle = None

    def reply(self, msg_id, ok, result=None, error=None):
        if self.handle is not None:
            self.handle.post({"type": "reply", "id": msg_id, "ok": ok,
                              "result": result, "error": error})

    def on_message(self, msg):
        if not isinstance(msg, dict):
            return
        msg_id = msg.get("id")
        kind = msg.get("type")
        try:
            if kind == "hello":
                result = {"defaultFolder": DEFAULT_FOLDER,
                          "storage": str(orca.host.plugin.storage())}
            elif kind == "pick_folder":
                result = pick_folder()
            elif kind == "save_files":
                result = save_files(msg.get("folder"), msg.get("files") or [])
            else:
                raise ValueError(f"Unknown request: {kind}")
            self.reply(msg_id, True, result)
        except Exception as exc:  # never let the panel die on a bug
            self.reply(msg_id, False, error=f"{type(exc).__name__}: {exc}")


PANEL = Panel()


class OpenPanel(orca.script.ScriptPluginCapabilityBase):
    """Plugins dialog → Run opens (or re-shows) the panel."""

    def get_name(self):
        return "Open Drawer Insert panel"

    def execute(self):
        PANEL.open()
        return orca.ExecutionResult.success("Drawer Insert panel opened")


@orca.plugin
class DrawerInsertPlugin(orca.base):
    def register_capabilities(self):
        try:
            orca.request_permissions(fs_readwrite=[DEFAULT_FOLDER])
        except Exception:
            pass  # older builds may not expose the declaration
        orca.register_capability(OpenPanel)
