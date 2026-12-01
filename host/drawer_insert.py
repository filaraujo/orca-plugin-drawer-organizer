"""Drawer Insert Generator — OrcaSlicer plugin host.

Thin host: adds a 'Drawer Insert' top-bar tab with the bundled HTML/JS app
(all geometry runs there, in manifold-3d WASM) and does the few things a page
cannot: show a Save As dialog and write files. All Orca-specific API calls live in this file.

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


def desktop_folder():
    """The user's real Desktop (follows OneDrive/redirection), else ~/Desktop."""
    if os.name == "nt":
        buf = ctypes.create_unicode_buffer(1024)
        # SHGetFolderPathW(hwnd, CSIDL_DESKTOPDIRECTORY, token, SHGFP_TYPE_CURRENT, path)
        if ctypes.windll.shell32.SHGetFolderPathW(None, 0x10, None, 0, buf) == 0 and buf.value:
            return buf.value
    return os.path.join(os.path.expanduser("~"), "Desktop")


DEFAULT_FOLDER = desktop_folder()


def page_html():
    return base64.b64decode(PAGE_B64).decode("utf-8")


# --------------------------------------------------------------------------- #
# Save-as dialog (Win32 GetSaveFileNameW via ctypes; no tkinter in Orca's Python)
# --------------------------------------------------------------------------- #

class _OPENFILENAMEW(ctypes.Structure):
    _fields_ = [
        ("lStructSize", ctypes.c_uint32),
        ("hwndOwner", ctypes.c_void_p),
        ("hInstance", ctypes.c_void_p),
        ("lpstrFilter", ctypes.c_wchar_p),
        ("lpstrCustomFilter", ctypes.c_wchar_p),
        ("nMaxCustFilter", ctypes.c_uint32),
        ("nFilterIndex", ctypes.c_uint32),
        ("lpstrFile", ctypes.c_wchar_p),
        ("nMaxFile", ctypes.c_uint32),
        ("lpstrFileTitle", ctypes.c_wchar_p),
        ("nMaxFileTitle", ctypes.c_uint32),
        ("lpstrInitialDir", ctypes.c_wchar_p),
        ("lpstrTitle", ctypes.c_wchar_p),
        ("Flags", ctypes.c_uint32),
        ("nFileOffset", ctypes.c_uint16),
        ("nFileExtension", ctypes.c_uint16),
        ("lpstrDefExt", ctypes.c_wchar_p),
        ("lCustData", ctypes.c_void_p),
        ("lpfnHook", ctypes.c_void_p),
        ("lpTemplateName", ctypes.c_wchar_p),
        ("pvReserved", ctypes.c_void_p),
        ("dwReserved", ctypes.c_uint32),
        ("FlagsEx", ctypes.c_uint32),
    ]


_INVALID_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def safe_file_name(name):
    """Design name -> a default file name Windows accepts."""
    cleaned = _INVALID_CHARS.sub("_", name).strip(" .")
    return cleaned or "drawer"


def ask_save_path(folder, name, title="Export STL"):
    """Show a Save As dialog for an .stl; return the chosen path or None."""
    if os.name != "nt":
        return None
    comdlg32 = ctypes.windll.comdlg32
    user32 = ctypes.windll.user32
    user32.GetActiveWindow.restype = ctypes.c_void_p
    file_buf = ctypes.create_unicode_buffer(safe_file_name(name), 1024)
    filter_buf = ctypes.create_unicode_buffer("STL files (*.stl)\0*.stl\0\0", 64)
    ofn = _OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(ofn)
    ofn.hwndOwner = user32.GetActiveWindow()
    ofn.lpstrFilter = ctypes.cast(filter_buf, ctypes.c_wchar_p)
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(file_buf, ctypes.c_wchar_p)
    ofn.nMaxFile = 1024
    ofn.lpstrInitialDir = folder
    ofn.lpstrTitle = title
    ofn.lpstrDefExt = "stl"
    # OFN_OVERWRITEPROMPT | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_EXPLORER
    ofn.Flags = 0x2 | 0x8 | 0x800 | 0x80000
    if not comdlg32.GetSaveFileNameW(ctypes.byref(ofn)):
        code = comdlg32.CommDlgExtendedError()
        if code:  # 0 means the user cancelled
            raise OSError(f"Save dialog failed (CommDlgExtendedError {code:#x})")
        return None
    return file_buf.value or None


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
    """Last folder saved to, or the Desktop when unset or since removed."""
    folder = load_settings().get("lastFolder")
    return folder if folder and os.path.isdir(folder) else DEFAULT_FOLDER


# --------------------------------------------------------------------------- #
# File writing
# --------------------------------------------------------------------------- #

_SAFE_NAME = re.compile(r"^[\w\-. ]+$")


def save_files(folder, files):
    """Write [{name, base64}] into folder; names must be plain file names."""
    if not folder:
        raise ValueError("No output folder")
    folder = os.path.abspath(os.path.expanduser(folder))
    # Never create folders: the Save As dialog only returns existing ones.
    if not os.path.isdir(folder):
        raise ValueError(f"Folder does not exist: {folder}")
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


def files_for(path, parts):
    """Chosen save path + [{suffix, base64}] -> folder, [{name, base64}].

    A single tray uses suffix ".stl" (the chosen name as is); tiles use
    "_r1c2.stl" etc., so the chosen name becomes their common prefix."""
    folder, filename = os.path.split(path)
    base = filename[:-4] if filename.lower().endswith(".stl") else filename
    return folder, [{"name": base + p["suffix"], "base64": p["base64"]} for p in parts]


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

    def _export(self, default_name, parts):
        """Ask where to save (starting at the last folder), then write the files."""
        path = ask_save_path(last_folder(), default_name)
        if not path:
            return {"cancelled": True}
        folder, files = files_for(path, parts)
        written = save_files(folder, files)
        try:  # remembering the folder must never fail a finished export
            settings = load_settings()
            settings["lastFolder"] = folder
            save_settings(settings)
        except OSError:
            pass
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
                result = self._export(str(msg.get("defaultName") or "drawer"), msg.get("files") or [])
            else:
                raise ValueError(f"Unknown request: {kind}")
            self.reply(msg_id, True, result)
        except Exception as exc:  # never let the tab die on a bug
            self.reply(msg_id, False, error=f"{type(exc).__name__}: {exc}")


@orca.plugin
class DrawerInsertPlugin(orca.base):
    def register_capabilities(self):
        # No upfront permissions: enabling the plugin asks for nothing. Orca
        # prompts for a folder the first time an export writes to it; the
        # plugin's own storage folder needs no grant.
        orca.register_capability(DrawerInsertPage)
