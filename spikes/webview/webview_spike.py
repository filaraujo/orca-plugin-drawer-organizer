"""Webview Spike (#71): a throwaway OrcaSlicer test plugin, Windows only.

Checks whether the drawer organizer could be a thin plugin: the tab only shows
a web page, and files reach the user as browser downloads instead of being
written by Python. The page runs five checks and shows PASS or FAIL for each.
Python only answers two read-only questions: where Windows keeps the usual
save folders, and which spike downloads landed in them.

Not shipped, not in the release build. Its own key (webview_spike) and tab
("Webview Spike"), so it installs next to drawer_insert.
"""

# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Webview Spike"
# description = "Throwaway test (#71): browser downloads, remote pages, storage and file open in the Orca tab."
# author = "filaraujo"
# version = "0.0.1"
# ///

import os
import tempfile
import time

import orca

TAB_NAME = "Webview Spike"
PREFIX = "webview-spike"  # every file the page downloads starts with this


# --------------------------------------------------------------------------- #
# Windows save locations (read-only)
# --------------------------------------------------------------------------- #

_SHELL_FOLDERS = {
    "Downloads": "{374DE290-123F-4565-9164-39C4925E467B}",
    "Desktop": "Desktop",
    "Documents": "Personal",
}


def _shell_folder(key):
    """A folder from HKCU User Shell Folders (follows OneDrive/redirection)."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders") as k:
            value, _ = winreg.QueryValueEx(k, key)
            return os.path.expandvars(value)
    except (ImportError, OSError):
        return None


def locations():
    """Named folders a download could land in, with whether each exists."""
    home = os.path.expanduser("~")
    found = {}
    for name, key in _SHELL_FOLDERS.items():
        found[name] = _shell_folder(key) or os.path.join(home, name)
    found["Home"] = home
    found["Temp"] = tempfile.gettempdir()
    found["Working dir"] = os.getcwd()
    try:
        found["Plugin storage"] = str(orca.host.plugin.storage())
    except Exception:  # noqa: BLE001 - only informational
        pass
    return [{"name": n, "path": p, "exists": os.path.isdir(p)} for n, p in found.items()]


def find_downloads(since):
    """Spike files (name starts with PREFIX) modified after `since` (epoch s),
    in each location and one folder level below it. Newest first."""
    hits, seen = [], set()
    for loc in locations():
        if not loc["exists"]:
            continue
        roots = [loc["path"]]
        try:
            roots += [e.path for e in os.scandir(loc["path"]) if e.is_dir(follow_symlinks=False)][:200]
        except OSError:
            pass
        for root in roots:
            try:
                entries = list(os.scandir(root))
            except OSError:
                continue
            for e in entries:
                if not e.name.lower().startswith(PREFIX) or not e.is_file():
                    continue
                path = os.path.normcase(os.path.abspath(e.path))
                st = e.stat()
                if path in seen or st.st_mtime < since:
                    continue
                seen.add(path)
                with open(e.path, "rb") as fh:
                    head = fh.read(4)
                hits.append({"path": e.path, "name": e.name, "size": st.st_size,
                             "mtime": st.st_mtime, "head": head.hex(), "where": loc["name"]})
    return sorted(hits, key=lambda h: -h["mtime"])


# --------------------------------------------------------------------------- #
# Top-bar page
# --------------------------------------------------------------------------- #

class WebviewSpikePage(orca.pages.PagesPluginCapabilityBase):
    """The 'Webview Spike' tab."""

    def get_name(self):
        return TAB_NAME

    def get_ui(self):
        return PAGE

    def on_message(self, msg):
        if not isinstance(msg, dict):
            return
        msg_id, kind = msg.get("id"), msg.get("type")
        try:
            if kind == "locations":
                result = {"locations": locations(), "os": os.name, "now": time.time()}
            elif kind == "find":
                result = {"files": find_downloads(float(msg.get("since") or 0)), "now": time.time()}
            else:
                raise ValueError(f"Unknown request: {kind}")
            self.post_message({"type": "reply", "id": msg_id, "ok": True, "result": result})
        except Exception as exc:  # never let the tab die on a bug
            self.post_message({"type": "reply", "id": msg_id, "ok": False,
                               "error": f"{type(exc).__name__}: {exc}"})


@orca.plugin
class WebviewSpikePlugin(orca.base):
    def register_capabilities(self):
        orca.register_capability(WebviewSpikePage)


# --------------------------------------------------------------------------- #
# The page (inline: Orca takes the HTML as a string)
# --------------------------------------------------------------------------- #

PAGE = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Webview Spike</title>
<style>
  :root { --bg:#f6f7f9; --card:#fff; --fg:#1d2330; --mute:#5c6475; --line:#d9dde5;
          --pass:#137333; --passbg:#e6f4ea; --fail:#b3261e; --failbg:#fce8e6; --wait:#8a5a00; --waitbg:#fff4d6; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#16181d; --card:#1f232b; --fg:#e6e8ee; --mute:#9aa2b2; --line:#343a46;
            --pass:#81c995; --passbg:#183823; --fail:#f28b82; --failbg:#3c1a18; --wait:#fdd663; --waitbg:#3a2f10; }
  }
  * { box-sizing: border-box; }
  body { margin:0; padding:16px; background:var(--bg); color:var(--fg);
         font:14px/1.45 "Segoe UI", system-ui, sans-serif; }
  h1 { font-size:18px; margin:0 0 4px; }
  p.lead { margin:0 0 16px; color:var(--mute); }
  section { background:var(--card); border:1px solid var(--line); border-radius:8px; padding:12px 14px; margin-bottom:12px; }
  h2 { font-size:15px; margin:0 0 6px; display:flex; gap:10px; align-items:center; }
  .badge { font-size:12px; font-weight:700; padding:2px 8px; border-radius:99px; background:var(--line); color:var(--mute); }
  .badge.pass { background:var(--passbg); color:var(--pass); }
  .badge.fail { background:var(--failbg); color:var(--fail); }
  .badge.wait { background:var(--waitbg); color:var(--wait); }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:6px 0; }
  button { font:inherit; padding:5px 12px; border-radius:6px; border:1px solid var(--line); background:var(--bg); color:var(--fg); cursor:pointer; }
  button:hover { border-color:var(--mute); }
  input[type=text] { font:inherit; padding:4px 8px; border-radius:6px; border:1px solid var(--line); background:var(--bg); color:var(--fg); min-width:260px; }
  .hint { color:var(--mute); font-size:13px; margin:4px 0; }
  pre { margin:6px 0 0; padding:8px; background:var(--bg); border-radius:6px; font:12px/1.4 Consolas, monospace; white-space:pre-wrap; word-break:break-all; max-height:220px; overflow:auto; }
  iframe { width:100%; height:180px; border:1px solid var(--line); border-radius:6px; background:#fff; margin-top:6px; }
  table { border-collapse:collapse; width:100%; font-size:13px; }
  td, th { text-align:left; padding:3px 6px; border-bottom:1px solid var(--line); vertical-align:top; }
  td.path { font-family:Consolas, monospace; word-break:break-all; }
</style>
</head>
<body>
<h1>Webview Spike (#71)</h1>
<p class="lead">Run each check, then copy the summary at the bottom into the PR's results table.</p>

<section id="env">
  <h2>Environment</h2>
  <pre id="envOut"></pre>
  <h2 style="margin-top:10px">Windows save locations <button id="locBtn">Refresh</button></h2>
  <table id="locTable"><tr><td class="hint">Asking the plugin…</td></tr></table>
</section>

<section id="c1">
  <h2>1. Zip download <span class="badge" id="b1">not run</span></h2>
  <p class="hint">Builds a zip with two dummy STLs in the page and downloads it with a Blob and &lt;a download&gt;. Note whether a Save dialog appears and where you saved it.</p>
  <div class="row"><button id="zipBtn">Download zip</button><button id="zipFind">Find it on disk</button></div>
  <pre id="o1"></pre>
</section>

<section id="c2">
  <h2>2. Single-file download <span class="badge" id="b2">not run</span></h2>
  <p class="hint">Same, with one .stl file.</p>
  <div class="row"><button id="stlBtn">Download STL</button><button id="stlFind">Find it on disk</button></div>
  <pre id="o2"></pre>
</section>

<section id="c3">
  <h2>3. Remote page <span class="badge" id="b3">not run</span></h2>
  <p class="hint">Loads a public HTTPS page in an iframe and fetches over the network. PASS needs both; also confirm by eye that the page shows in the frame and Orca did not prompt.</p>
  <div class="row"><input type="text" id="url" value="https://example.com/"><button id="remoteBtn">Load</button>
    <button id="navBtn" title="Leaves this page; reopen the tab or restart Orca to come back">Open in this tab (leaves the page)</button></div>
  <pre id="o3"></pre>
  <iframe id="frame" title="Remote page" hidden></iframe>
</section>

<section id="c4">
  <h2>4. Storage <span class="badge" id="b4">not run</span></h2>
  <p class="hint">Write, then restart Orca and open this tab again. PASS means both values came back from an earlier session.</p>
  <div class="row"><button id="storeBtn">Write values</button><button id="readBtn">Read values</button><button id="clearBtn">Clear</button></div>
  <pre id="o4"></pre>
</section>

<section id="c5">
  <h2>5. File open <span class="badge" id="b5">not run</span></h2>
  <p class="hint">Pick any file (e.g. one of the STLs you downloaded). PASS means the page could read its bytes.</p>
  <div class="row"><input type="file" id="file"></div>
  <pre id="o5"></pre>
</section>

<section>
  <h2>Summary <button id="copyBtn">Copy</button></h2>
  <pre id="summary"></pre>
</section>

<script>
"use strict";
const $ = (id) => document.getElementById(id);
const PREFIX = "webview-spike"; // matches PREFIX in the Python side
const SESSION = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const results = {};
const NAMES = { 1: "Zip download", 2: "Single-file download", 3: "Remote page", 4: "Storage", 5: "File open" };

function setResult(n, state, text) {
  const b = $("b" + n);
  b.className = "badge " + (state === "PASS" ? "pass" : state === "FAIL" ? "fail" : "wait");
  b.textContent = state;
  results[n] = { state, text };
  log(n, state + ": " + text);
  summary();
}
function log(n, line) { const o = $("o" + n); o.textContent += (o.textContent ? "\n" : "") + line; }
function summary() {
  const lines = ["Webview Spike results — " + new Date().toISOString(), navigator.userAgent, ""];
  for (const n of [1, 2, 3, 4, 5]) {
    const r = results[n];
    lines.push(n + ". " + NAMES[n] + ": " + (r ? r.state + " — " + r.text : "not run"));
  }
  $("summary").textContent = lines.join("\n");
}

// ---- bridge to the Python side (orca.postMessage / orca.onMessage) ----
const pending = new Map();
let nextId = 1;
const hasOrca = typeof window.orca === "object" && typeof window.orca.postMessage === "function";
if (hasOrca) {
  window.orca.onMessage((msg) => {
    if (typeof msg === "string") { try { msg = JSON.parse(msg); } catch (e) { return; } }
    if (!msg || msg.type !== "reply" || !pending.has(msg.id)) return;
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.ok ? resolve(msg.result) : reject(new Error(msg.error));
  });
}
function ask(type, extra) {
  if (!hasOrca) return Promise.reject(new Error("window.orca is missing (not inside Orca)"));
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.orca.postMessage(Object.assign({ type, id }, extra || {}));
    setTimeout(() => { if (pending.delete(id)) reject(new Error("no reply from the plugin in 10 s")); }, 10000);
  });
}

// ---- environment + locations ----
$("envOut").textContent = [
  "User agent: " + navigator.userAgent,
  "window.orca: " + (hasOrca ? "yes" : "no"),
  "Origin: " + location.origin + "  (href " + location.href.slice(0, 80) + ")",
  "Secure context: " + window.isSecureContext,
  "Session: " + SESSION,
].join("\n");

async function loadLocations() {
  const t = $("locTable");
  try {
    const r = await ask("locations");
    t.innerHTML = "<tr><th>Folder</th><th>Path</th><th>Exists</th></tr>";
    for (const l of r.locations) {
      const tr = document.createElement("tr");
      for (const [v, cls] of [[l.name, ""], [l.path, "path"], [l.exists ? "yes" : "no", ""]]) {
        const td = document.createElement("td"); td.textContent = v; if (cls) td.className = cls; tr.appendChild(td);
      }
      t.appendChild(tr);
    }
  } catch (e) {
    t.innerHTML = ""; const tr = t.insertRow(); tr.insertCell().textContent = "Could not ask the plugin: " + e.message;
  }
}
$("locBtn").onclick = loadLocations;
loadLocations();

// ---- dummy STL + a tiny store-only zip writer ----
function stl(name, size) {
  const s = size, v = (x, y, z) => "      vertex " + x + " " + y + " " + z;
  const tri = (a, b, c) => ["  facet normal 0 0 0", "    outer loop", v(...a), v(...b), v(...c), "    endloop", "  endfacet"].join("\n");
  const p = [[0,0,0],[s,0,0],[s,s,0],[0,s,0],[0,0,s],[s,0,s],[s,s,s],[0,s,s]];
  const f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return "solid " + name + "\n" + f.map(([a, b, c]) => tri(p[a], p[b], p[c])).join("\n") + "\nendsolid " + name + "\n";
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) { // files: [{name, data: Uint8Array}] -> Uint8Array (stored, no compression)
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); // time 00:00, date 1980-01-01
    h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true); c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + n;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

// ---- checks 1 & 2: downloads ----
const sent = {}; // n -> { name, size, at }
function download(n, name, bytes, type) {
  try {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    sent[n] = { name, size: bytes.length, at: Date.now() / 1000 - 5 };
    setResult(n, "WAIT", "download of " + name + " (" + bytes.length + " bytes) triggered; save it if asked, then press Find it on disk");
  } catch (e) {
    setResult(n, "FAIL", "could not trigger the download: " + e.message);
  }
}
async function findOnDisk(n) {
  const s = sent[n];
  if (!s) { log(n, "Download first."); return; }
  try {
    const r = await ask("find", { since: s.at });
    const files = r.files;
    log(n, files.length ? "Spike files changed since the download:\n" + files.map((f) => "  " + f.path + "  (" + f.size + " bytes, " + f.where + ")").join("\n")
                        : "No spike files found in the known folders since the download.");
    const ext = s.name.slice(s.name.lastIndexOf("."));
    const hit = files.find((f) => f.size === s.size && f.name.toLowerCase().endsWith(ext));
    if (hit) setResult(n, "PASS", "saved to " + hit.path + " (" + hit.size + " bytes" + (n === 1 ? ", zip header " + (hit.head === "504b0304" ? "ok" : "BAD " + hit.head) : "") + ")");
    else setResult(n, "FAIL", "not found in the known folders (" + (files.length ? "only other spike files" : "nothing") + "); if you saved it elsewhere, note where");
  } catch (e) {
    setResult(n, "FAIL", "could not search: " + e.message);
  }
}
const stamp = () => new Date().toISOString().slice(11, 19).replace(/:/g, "");
$("zipBtn").onclick = () => {
  const enc = new TextEncoder();
  const bytes = zip([{ name: "cube-10mm.stl", data: enc.encode(stl("cube10", 10)) }, { name: "cube-20mm.stl", data: enc.encode(stl("cube20", 20)) }]);
  download(1, PREFIX + "-" + stamp() + ".zip", bytes, "application/zip");
};
$("stlBtn").onclick = () => download(2, PREFIX + "-" + stamp() + ".stl", new TextEncoder().encode(stl("cube15", 15)), "model/stl");
$("zipFind").onclick = () => findOnDisk(1);
$("stlFind").onclick = () => findOnDisk(2);

// ---- check 3: remote page ----
$("remoteBtn").onclick = async () => {
  const url = $("url").value.trim();
  $("o3").textContent = "";
  const frame = $("frame");
  const loaded = new Promise((res) => {
    const t = setTimeout(() => res(false), 10000);
    frame.onload = () => { clearTimeout(t); res(true); };
  });
  frame.hidden = false; frame.src = url;
  let net = false;
  try {
    const r = await fetch("https://api.github.com/zen", { cache: "no-store" });
    net = r.ok; log(3, "fetch api.github.com (CORS): HTTP " + r.status + (r.ok ? " — " + (await r.text()).slice(0, 60) : ""));
  } catch (e) { log(3, "fetch api.github.com failed: " + e.message); }
  try {
    await fetch(url, { mode: "no-cors", cache: "no-store" });
    log(3, "fetch " + url + " (no-cors): reached");
  } catch (e) { log(3, "fetch " + url + " failed: " + e.message); net = false; }
  const ok = await loaded;
  log(3, "iframe load event: " + (ok ? "fired" : "none in 10 s"));
  setResult(3, ok && net ? "PASS" : "FAIL", ok && net ? "iframe loaded and network fetch worked; check the frame shows the page"
                                                      : "iframe " + (ok ? "loaded" : "did not load") + ", network " + (net ? "ok" : "failed"));
};
$("navBtn").onclick = () => { if (confirm("Leave this page for " + $("url").value + "? Reopen the tab or restart Orca to come back.")) location.href = $("url").value; };

// ---- check 4: storage (localStorage + IndexedDB) ----
const KEY = "webview-spike";
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(KEY, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction("kv", mode), req = fn(tx.objectStore("kv"));
    tx.oncomplete = () => { db.close(); res(req && req.result); }; tx.onerror = () => rej(tx.error);
  });
}
async function writeStore() {
  const v = JSON.stringify({ session: SESSION, at: new Date().toISOString() });
  $("o4").textContent = "";
  try { localStorage.setItem(KEY, v); log(4, "localStorage written: " + v); } catch (e) { log(4, "localStorage write failed: " + e.message); }
  try { await idbDo("readwrite", (s) => s.put(v, "value")); log(4, "IndexedDB written: " + v); } catch (e) { log(4, "IndexedDB write failed: " + e.message); }
  setResult(4, "WAIT", "written in session " + SESSION + "; restart Orca, open this tab, press Read values");
}
async function readStore(auto) {
  let ls = null, db = null;
  try { ls = localStorage.getItem(KEY); } catch (e) { log(4, "localStorage read failed: " + e.message); }
  try { db = await idbDo("readonly", (s) => s.get("value")); } catch (e) { log(4, "IndexedDB read failed: " + e.message); }
  if (auto && !ls && !db) return;
  log(4, "localStorage: " + ls + "\nIndexedDB:    " + db);
  const old = (v) => { try { return JSON.parse(v).session !== SESSION; } catch (e) { return false; } };
  if (ls && db && old(ls) && old(db)) setResult(4, "PASS", "both values came back from an earlier session (" + JSON.parse(ls).at + ")");
  else if (ls && db) setResult(4, "WAIT", "both values present but written in this session; restart Orca and read again");
  else setResult(4, "FAIL", "localStorage " + (ls ? "kept" : "empty") + ", IndexedDB " + (db ? "kept" : "empty"));
}
$("storeBtn").onclick = writeStore;
$("readBtn").onclick = () => readStore(false);
$("clearBtn").onclick = async () => {
  try { localStorage.removeItem(KEY); } catch (e) {}
  try { await idbDo("readwrite", (s) => s.delete("value")); } catch (e) {}
  $("o4").textContent = "cleared";
};
readStore(true);

// ---- check 5: file open ----
const fileInput = $("file");
fileInput.addEventListener("click", () => log(5, "picker requested…"));
fileInput.addEventListener("cancel", () => setResult(5, "WAIT", "picker opened and was cancelled; pick a file to finish"));
fileInput.addEventListener("change", async () => {
  const f = fileInput.files && fileInput.files[0];
  if (!f) return;
  try {
    const buf = new Uint8Array(await f.arrayBuffer());
    const head = Array.from(buf.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join(" ");
    log(5, "first bytes: " + head);
    setResult(5, buf.length === f.size ? "PASS" : "FAIL", "read " + f.name + ", " + buf.length + " of " + f.size + " bytes");
  } catch (e) { setResult(5, "FAIL", "picked " + f.name + " but could not read it: " + e.message); }
});

summary();
$("copyBtn").onclick = async () => {
  const text = $("summary").textContent;
  try { await navigator.clipboard.writeText(text); $("copyBtn").textContent = "Copied"; }
  catch (e) { const r = document.createRange(); r.selectNodeContents($("summary")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $("copyBtn").textContent = "Selected — Ctrl+C"; }
};
</script>
</body>
</html>
"""
