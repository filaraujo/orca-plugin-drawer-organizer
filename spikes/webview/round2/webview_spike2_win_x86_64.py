"""Webview Spike 2 (#71): a throwaway OrcaSlicer test plugin, Windows only.

Round 2 asks whether a thin Python plugin plus a web app served from a URL
works: the app lives at APP_URL (served from localhost by page/serve.py) and
Python only keeps values in the plugin's storage folder.

The tab shows a small inline launcher that opens the app either as the tab's
own page (check a) or in an iframe that relays messages to Python (check b).
The app page runs the checks and shows PASS or FAIL for each.

Not shipped, not in the release build. Its own key (webview_spike2) and tab
("Webview Spike 2"), so it installs next to drawer_insert and webview_spike.
"""

APP_URL = "http://localhost:8765/"  # where page/serve.py serves the app

# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Webview Spike 2"
# description = "Throwaway test (#71): a web app served from localhost in the Orca tab, Python only for storage."
# author = "filaraujo"
# version = "0.0.2"
# ///

import json
import os
import time
import uuid

import orca

TAB_NAME = "Webview Spike 2"
BOOT = uuid.uuid4().hex[:8]  # new on every Orca start: the page uses it to tell a restart
STARTED = time.time()
counts = {"get_ui": 0, "ping": {}}


# --------------------------------------------------------------------------- #
# Plugin storage: one JSON file of {key: {value, boot, at}}
# --------------------------------------------------------------------------- #

def _store_path():
    return os.path.join(str(orca.host.plugin.storage()), "spike2.json")


def _load():
    try:
        with open(_store_path(), encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def store_get(key):
    entry = _load().get(key)
    return dict(entry, path=_store_path()) if entry else None


def store_set(key, value):
    data = _load()
    data[key] = {"value": value, "boot": BOOT, "at": time.time()}
    path = _store_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    os.replace(tmp, path)
    return dict(data[key], path=path)


def handle(msg):
    """One request from a page -> its result. Raises on a bad request."""
    kind = msg.get("type")
    if kind == "ping":
        mode = str(msg.get("mode") or "?")
        counts["ping"][mode] = counts["ping"].get(mode, 0) + 1
        return {"pong": True, "boot": BOOT, "started": STARTED, "now": time.time(),
                "getUiCalls": counts["get_ui"], "pings": counts["ping"], "storage": _store_path()}
    if kind == "get":
        return store_get(str(msg["key"]))
    if kind == "set":
        return store_set(str(msg["key"]), msg.get("value"))
    raise ValueError(f"Unknown request: {kind}")


# --------------------------------------------------------------------------- #
# Top-bar page
# --------------------------------------------------------------------------- #

class WebviewSpike2Page(orca.pages.PagesPluginCapabilityBase):
    """The 'Webview Spike 2' tab."""

    def get_name(self):
        return TAB_NAME

    def get_ui(self):
        counts["get_ui"] += 1
        return PAGE.replace("__APP_URL__", json.dumps(APP_URL))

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
class WebviewSpike2Plugin(orca.base):
    def register_capabilities(self):
        orca.register_capability(WebviewSpike2Page)


# --------------------------------------------------------------------------- #
# The inline launcher (Orca takes the HTML as a string)
# --------------------------------------------------------------------------- #

PAGE = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Webview Spike 2</title>
<style>
  :root { --bg:#f6f7f9; --card:#fff; --fg:#1d2330; --mute:#5c6475; --line:#d9dde5; --fail:#b3261e; }
  @media (prefers-color-scheme: dark) { :root { --bg:#16181d; --card:#1f232b; --fg:#e6e8ee; --mute:#9aa2b2; --line:#343a46; --fail:#f28b82; } }
  * { box-sizing: border-box; }
  html, body { height:100%; }
  body { margin:0; display:flex; flex-direction:column; background:var(--bg); color:var(--fg); font:14px/1.45 "Segoe UI", system-ui, sans-serif; }
  header { padding:12px 16px; border-bottom:1px solid var(--line); background:var(--card); }
  h1 { font-size:17px; margin:0 0 4px; }
  .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:6px 0; }
  button { font:inherit; padding:5px 12px; border-radius:6px; border:1px solid var(--line); background:var(--bg); color:var(--fg); cursor:pointer; }
  button:hover { border-color:var(--mute); }
  .hint { color:var(--mute); font-size:13px; margin:2px 0; }
  .bad { color:var(--fail); }
  pre { margin:6px 0 0; padding:8px; background:var(--bg); border-radius:6px; font:12px/1.4 Consolas, monospace; white-space:pre-wrap; word-break:break-all; max-height:160px; overflow:auto; }
  iframe { flex:1; width:100%; border:0; background:var(--bg); }
</style>
</head>
<body>
<header>
  <h1>Webview Spike 2 (#71): launcher</h1>
  <p class="hint">This small page is inline in the plugin. The app is <b id="url"></b>; start <code>python serve.py</code> in the page folder first. <span id="reach"></span></p>
  <div class="row">
    <button id="directBtn">a. Open the app in this tab</button>
    <button id="frameBtn">b. Open the app in an iframe below</button>
    <button id="closeBtn" hidden>Close the iframe</button>
    <button id="reloadBtn">Reload this launcher</button>
  </div>
  <div class="row hint">
    When the tab opens:
    <label><input type="radio" name="start" value="launcher"> stay here</label>
    <label><input type="radio" name="start" value="direct"> open the app in this tab</label>
    <label><input type="radio" name="start" value="iframe"> open the app in the iframe</label>
    <span id="startNote"></span>
  </div>
  <div class="row hint" id="countdown" hidden><span id="countText"></span><button id="cancelBtn">Cancel</button></div>
  <pre id="log"></pre>
</header>
<iframe id="frame" title="The app" hidden></iframe>
<script>
"use strict";
const APP_URL = __APP_URL__;
const APP_ORIGIN = new URL(APP_URL).origin;
const $ = (id) => document.getElementById(id);
const frame = $("frame");
const log = (line) => { const o = $("log"); o.textContent += (o.textContent ? "\n" : "") + line; };
$("url").textContent = APP_URL;

// ---- bridge to Python; replies to the iframe's requests go back to it ----
const hasOrca = typeof window.orca === "object" && window.orca && typeof window.orca.postMessage === "function";
const pending = new Map();
let nextId = 1, relayed = 0;
function onMessage(msg) {
  if (typeof msg === "string") { try { msg = JSON.parse(msg); } catch (e) { return; } }
  if (!msg || msg.type !== "reply") return;
  if (typeof msg.id === "string" && msg.id.startsWith("relay:")) {
    if (frame.contentWindow) frame.contentWindow.postMessage({ spike2: "reply", msg: Object.assign({}, msg, { id: msg.id.slice(6) }) }, APP_ORIGIN);
    return;
  }
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error));
}
if (hasOrca) window.orca.onMessage(onMessage);
function ask(type, extra) {
  if (!hasOrca) return Promise.reject(new Error("window.orca is missing"));
  const id = "launcher-" + nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.orca.postMessage(Object.assign({ type, id }, extra || {}));
    setTimeout(() => { if (pending.delete(id)) reject(new Error("no reply in 10 s")); }, 10000);
  });
}
window.addEventListener("message", (e) => {
  if (e.source !== frame.contentWindow || e.origin !== APP_ORIGIN) return;
  const d = e.data;
  if (!d || d.spike2 !== "req" || !d.msg || !hasOrca) return;
  relayed++;
  window.orca.postMessage(Object.assign({}, d.msg, { id: "relay:" + d.msg.id }));
});

// ---- environment ----
let orcaInfo = "no";
if (hasOrca) {
  orcaInfo = "yes: " + Object.keys(window.orca).join(", ");
  try { orcaInfo += "\n  postMessage = " + String(window.orca.postMessage).replace(/\s+/g, " ").slice(0, 200); } catch (e) {}
}
log("Launcher origin: " + location.origin + "   href: " + location.href.slice(0, 80) + "   history.length " + history.length);
log("window.orca: " + orcaInfo);
log("chrome.webview: " + (window.chrome && window.chrome.webview ? "yes" : "no"));

// ---- is the server up? ----
fetch(APP_URL, { cache: "no-store" }).then((r) => { $("reach").textContent = "Server: HTTP " + r.status + "."; })
  .catch(() => fetch(APP_URL, { mode: "no-cors", cache: "no-store" })
    .then(() => { $("reach").textContent = "Server: reachable (opaque reply)."; })
    .catch((e) => { $("reach").innerHTML = '<b class="bad">Server not reachable: start serve.py.</b>'; log("fetch " + APP_URL + ": " + e.message); }));

// ---- the two ways to open the app ----
function openDirect() { log("Opening " + APP_URL + " as this tab's page…"); location.href = APP_URL; }
function openFrame() {
  frame.hidden = false; $("closeBtn").hidden = false;
  frame.onload = () => log("iframe load event (" + new Date().toLocaleTimeString() + "); relayed " + relayed + " messages so far");
  frame.src = APP_URL;
}
$("directBtn").onclick = openDirect;
$("frameBtn").onclick = openFrame;
$("closeBtn").onclick = () => { frame.src = "about:blank"; frame.hidden = true; $("closeBtn").hidden = true; };
$("reloadBtn").onclick = () => location.reload();

// ---- start mode, kept in plugin storage (this inline page has no localStorage) ----
let timer = null;
$("cancelBtn").onclick = () => { clearInterval(timer); $("countdown").hidden = true; };
function autoStart(mode) {
  if (mode !== "direct" && mode !== "iframe") return;
  let left = 3;
  $("countdown").hidden = false;
  const tick = () => {
    if (left <= 0) { clearInterval(timer); $("countdown").hidden = true; mode === "direct" ? openDirect() : openFrame(); return; }
    $("countText").textContent = "Opening the app " + (mode === "direct" ? "in this tab" : "in the iframe") + " in " + left-- + " s…";
  };
  tick(); timer = setInterval(tick, 1000);
}
document.querySelectorAll('input[name=start]').forEach((r) => r.addEventListener("change", () => {
  ask("set", { key: "startMode", value: r.value }).then(() => { $("startNote").textContent = "saved"; })
    .catch((e) => { $("startNote").textContent = "not saved: " + e.message; });
}));
ask("ping", { mode: "launcher" }).then((r) => {
  log("Python: boot " + r.boot + ", get_ui called " + r.getUiCalls + "×, pings " + JSON.stringify(r.pings) + ", storage " + r.storage);
  return ask("get", { key: "startMode" });
}).then((entry) => {
  const mode = (entry && entry.value) || "launcher";
  const radio = document.querySelector('input[name=start][value="' + mode + '"]');
  if (radio) radio.checked = true;
  autoStart(mode);
}).catch((e) => log("Python: " + e.message));
</script>
</body>
</html>
"""
