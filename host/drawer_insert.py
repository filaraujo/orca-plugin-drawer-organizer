"""Drawer Insert Generator — OrcaSlicer plugin host.

Thin host: adds a 'Drawer Insert' top-bar tab with the bundled HTML/JS app
(all geometry runs there, in manifold-3d WASM) and does the few things a page
cannot: show folder pickers and Open dialogs, write exported files, and keep designs and
user defaults in the plugin's storage folder. All Orca-specific API calls live
in this file.

This file is the template; `npm run build` replaces PAGE_B64 with the bundled
app, fills the version from package.json, and writes the installable plugin
to dist/.
"""

# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Drawer Insert Generator"
# description = "Design cabinet drawer inserts, split them to fit your bed, export STLs."
# author = "filaraujo"
# version = "__VERSION__"
# ///

import base64
import ctypes
import json
import os
import re
import time
import uuid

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


def ask_open_path(folder, title="Open design"):
    """Show an Open dialog for a design .json; return the chosen path or None."""
    if os.name != "nt":
        return None
    comdlg32 = ctypes.windll.comdlg32
    user32 = ctypes.windll.user32
    user32.GetActiveWindow.restype = ctypes.c_void_p
    file_buf = ctypes.create_unicode_buffer("", 1024)
    filter_buf = ctypes.create_unicode_buffer("Design files (*.json)\0*.json\0\0", 64)
    ofn = _OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(ofn)
    ofn.hwndOwner = user32.GetActiveWindow()
    ofn.lpstrFilter = ctypes.cast(filter_buf, ctypes.c_wchar_p)
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(file_buf, ctypes.c_wchar_p)
    ofn.nMaxFile = 1024
    ofn.lpstrInitialDir = folder
    ofn.lpstrTitle = title
    # OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_FILEMUSTEXIST | OFN_EXPLORER
    ofn.Flags = 0x8 | 0x800 | 0x1000 | 0x80000
    if not comdlg32.GetOpenFileNameW(ctypes.byref(ofn)):
        code = comdlg32.CommDlgExtendedError()
        if code:  # 0 means the user cancelled
            raise OSError(f"Open dialog failed (CommDlgExtendedError {code:#x})")
        return None
    return file_buf.value or None


class _BROWSEINFOW(ctypes.Structure):
    _fields_ = [
        ("hwndOwner", ctypes.c_void_p),
        ("pidlRoot", ctypes.c_void_p),
        ("pszDisplayName", ctypes.c_wchar_p),
        ("lpszTitle", ctypes.c_wchar_p),
        ("ulFlags", ctypes.c_uint32),
        ("lpfn", ctypes.c_void_p),
        ("lParam", ctypes.c_void_p),
        ("iImage", ctypes.c_int),
    ]


def ask_folder(start, title="Export folder"):
    """Show a folder picker (SHBrowseForFolderW); return the chosen folder or None.

    `start` is selected when the dialog opens, if it exists."""
    if os.name != "nt":
        return None
    shell32 = ctypes.windll.shell32
    ole32 = ctypes.windll.ole32
    user32 = ctypes.windll.user32
    user32.GetActiveWindow.restype = ctypes.c_void_p
    shell32.SHBrowseForFolderW.restype = ctypes.c_void_p
    shell32.SHGetPathFromIDListW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    # BFFM_INITIALIZED (1) → BFFM_SETSELECTIONW (WM_USER + 103) with the start folder.
    callback_type = ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_void_p)
    start_buf = ctypes.create_unicode_buffer(start if start and os.path.isdir(start) else "")

    def on_event(hwnd, msg, _lparam, _data):
        if msg == 1 and start_buf.value:
            user32.SendMessageW(ctypes.c_void_p(hwnd), 0x400 + 103, 1, ctypes.cast(start_buf, ctypes.c_void_p))
        return 0

    callback = callback_type(on_event)
    name_buf = ctypes.create_unicode_buffer(260)
    info = _BROWSEINFOW()
    info.hwndOwner = user32.GetActiveWindow()
    info.pszDisplayName = ctypes.cast(name_buf, ctypes.c_wchar_p)
    info.lpszTitle = title
    # BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE
    info.ulFlags = 0x1 | 0x40
    info.lpfn = ctypes.cast(callback, ctypes.c_void_p)
    # S_OK (0) or S_FALSE (1, already initialised) must be balanced by
    # CoUninitialize; RPC_E_CHANGED_MODE (already MTA) must not.
    ole32.CoInitialize.restype = ctypes.c_long
    initialised = ole32.CoInitialize(None) in (0, 1)
    try:
        pidl = shell32.SHBrowseForFolderW(ctypes.byref(info))
        if not pidl:
            return None
        try:
            path = ctypes.create_unicode_buffer(1024)
            if not shell32.SHGetPathFromIDListW(pidl, path):
                raise OSError("That location is not a folder on disk")
            return path.value or None
        finally:
            ole32.CoTaskMemFree(pidl)
    finally:
        if initialised:
            ole32.CoUninitialize()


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


def export_folder(design_id=None):
    """The folder a design last exported to, else the last export folder, else the Desktop."""
    settings = load_settings()
    folders = settings.get("exportFolders")
    if design_id and isinstance(folders, dict):
        folder = folders.get(design_id)
        if isinstance(folder, str) and os.path.isdir(folder):
            return folder
    return last_folder()


def remember_folder(folder, design_id=None):
    """Remember an export folder (globally, and for the design when given)."""
    settings = load_settings()
    settings["lastFolder"] = folder
    if design_id:
        folders = settings.get("exportFolders")
        folders = folders if isinstance(folders, dict) else {}
        folders[design_id] = folder
        settings["exportFolders"] = folders
    save_settings(settings)


def show_folder(folder):
    """Open a folder in the file manager."""
    if not os.path.isdir(folder):
        raise ValueError(f"Folder does not exist: {folder}")
    if os.name == "nt":
        os.startfile(folder)  # noqa: S606 - a folder path, opened in Explorer
    else:
        raise OSError("Showing folders needs Windows")


def get_defaults():
    """The user's defaults for new designs (validated by the page), or None."""
    value = load_settings().get("defaults")
    return value if isinstance(value, dict) else None


def set_defaults(defaults):
    if not isinstance(defaults, dict):
        raise ValueError("defaults must be an object")
    settings = load_settings()
    settings["defaults"] = defaults
    save_settings(settings)


# --------------------------------------------------------------------------- #
# Saved designs: <storage>/designs/<id>.json
# --------------------------------------------------------------------------- #

_DESIGN_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MAX_DESIGN_BYTES = 5 * 1024 * 1024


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
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)  # never leave a half-written design
    return design_id


def delete_design(design_id):
    path = _design_path(design_id)
    if os.path.exists(path):
        os.remove(path)


def open_design_file():
    """Open dialog for a design JSON in any folder; returns its text."""
    path = ask_open_path(last_folder())
    if not path:
        return {"cancelled": True}
    if os.path.getsize(path) > MAX_DESIGN_BYTES:
        raise ValueError("That file is too large to be a design")
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    return {"cancelled": False, "path": path, "text": text}


# --------------------------------------------------------------------------- #
# File writing
# --------------------------------------------------------------------------- #

_SAFE_NAME = re.compile(r"^[\w\-. ]+$")


def save_files(folder, files):
    """Write [{name, base64}] into folder; names must be plain file names."""
    if not folder:
        raise ValueError("No output folder")
    folder = os.path.abspath(os.path.expanduser(folder))
    # Never create folders: the folder picker only returns existing ones.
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

    def _export(self, folder, design_id, files, overwrite=()):
        """Write the files into the folder, then remember it for the design.

        A file already there is only replaced when its name is in
        `overwrite` (the names the user agreed to replace); otherwise nothing
        is written and the names in the way come back as `exists`."""
        if not folder:
            raise ValueError("No output folder")
        folder = os.path.abspath(os.path.expanduser(folder))
        allowed = set(overwrite) if isinstance(overwrite, (list, tuple)) else set()
        exists = [f.get("name", "") for f in files
                  if f.get("name", "") not in allowed and os.path.exists(os.path.join(folder, f.get("name", "")))]
        if exists:
            return {"folder": folder, "exists": exists}
        written = save_files(folder, files)
        try:  # remembering the folder must never fail a finished export
            remember_folder(folder, design_id)
        except OSError:
            pass
        return {"folder": folder, "written": written}

    def _pick_folder(self, start):
        """Folder picker starting at `start` (else the last export folder)."""
        folder = ask_folder(start or last_folder())
        return {"cancelled": True} if not folder else {"cancelled": False, "folder": folder}

    def on_message(self, msg):
        if not isinstance(msg, dict):
            return
        msg_id = msg.get("id")
        kind = msg.get("type")
        try:
            if kind == "hello":
                result = {"lastFolder": last_folder(),
                          "storage": str(orca.host.plugin.storage())}
            elif kind == "exportFolder":
                result = {"folder": export_folder(msg.get("designId"))}
            elif kind == "pickFolder":
                result = self._pick_folder(msg.get("start"))
            elif kind == "exportTo":
                result = self._export(msg.get("folder"), msg.get("designId"), msg.get("files") or [], msg.get("overwrite") or ())
            elif kind == "showFolder":
                show_folder(export_folder(msg.get("designId")))
                result = None
            elif kind == "listDesigns":
                result = list_designs()
            elif kind == "readDesign":
                result = {"id": msg.get("designId"), "text": read_design(msg.get("designId"))}
            elif kind == "writeDesign":
                result = {"id": write_design(msg.get("designId"), msg.get("text"))}
            elif kind == "deleteDesign":
                delete_design(msg.get("designId"))
                result = None
            elif kind == "openDesignFile":
                result = open_design_file()
            elif kind == "getDefaults":
                result = get_defaults()
            elif kind == "setDefaults":
                set_defaults(msg.get("defaults"))
                result = None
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
