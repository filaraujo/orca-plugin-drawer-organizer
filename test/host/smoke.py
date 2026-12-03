"""Shim smoke test with a stub orca module. Run: npm run test:host (needs npm run build)."""
import importlib.util, json, os, sys, tempfile, types

store = tempfile.mkdtemp()
orca = types.ModuleType("orca")
orca.plugin = lambda c: c
orca.base = object
orca.pages = types.SimpleNamespace(PagesPluginCapabilityBase=object)
orca.host = types.SimpleNamespace(plugin=types.SimpleNamespace(storage=lambda: store))
sys.modules["orca"] = orca


def load():
    spec = importlib.util.spec_from_file_location("host", sys.argv[1])
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    page = m.DrawerInsertPage()
    sent = []
    page.post_message = sent.append
    return m, page, sent


os.environ.pop("DRAWER_INSERT_APP_URL", None)
m, page, sent = load()

# The tab: a small inline page that moves to the app's URL.
html = page.get_ui()
assert "Drawer Organizer" in html and json.dumps(m.APP_URL) in html and "location.replace(APP_URL)" in html, html
assert m.APP_URL.startswith("https://"), m.APP_URL
os.environ["DRAWER_INSERT_APP_URL"] = "http://127.0.0.1:8765/</script>"
m2, page2, _ = load()
assert m2.APP_URL == "http://127.0.0.1:8765/</script>"
assert '"http://127.0.0.1:8765/<\\/script>"' in page2.get_ui()  # can't close the page's script
# A run-time override gets the build's check; a bad one falls back to the built-in URL.
for bad in ["javascript:alert(1)", "file:///etc/passwd", "htp://typo", "https://a b", 'https://x"y']:
    os.environ["DRAWER_INSERT_APP_URL"] = bad
    m4, _, _ = load()
    assert m4.APP_URL == m.APP_URL, (bad, m4.APP_URL)
del os.environ["DRAWER_INSERT_APP_URL"]

page.on_message({"type": "hello", "id": 1})
assert sent[-1] == {"type": "reply", "id": 1, "ok": True, "result": {"bridgeVersion": m.BRIDGE_VERSION}}, sent[-1]
# Orca may hand messages over as JSON text.
page.on_message(json.dumps({"type": "hello", "id": 2}))
assert sent[-1]["id"] == 2 and sent[-1]["ok"], sent[-1]
page.on_message("not json")
page.on_message([1])
assert sent[-1]["id"] == 2

# Only storage: the old folder, dialog and export requests are gone.
for kind in ["exportTo", "exportFolder", "pickFolder", "showFolder", "openDesignFile", "nope"]:
    page.on_message({"type": kind, "id": 3, "folder": store, "files": []})
    assert not sent[-1]["ok"] and "Unknown request" in sent[-1]["error"], sent[-1]

# Designs: write (new id), read, overwrite, list newest first, delete; ids are checked.
did = m.write_design(None, '{"name": "kitchen", "schemaVersion": 1}')
assert m._DESIGN_ID.match(did), did
assert m.read_design(did) == '{"name": "kitchen", "schemaVersion": 1}'
assert m.write_design(did, '{"name": "kitchen 2"}') == did
other = m.write_design(None, '{"name": "garage"}')
os.utime(os.path.join(m.designs_folder(), did + ".json"), (1, 1))
listed = m.list_designs()
assert [x["name"] for x in listed] == ["garage", "kitchen 2"], listed
for bad in ["../x", "a/b", "", "x" * 65, None]:
    try: m.read_design(bad); raise SystemExit(f"accepted id {bad!r}")
    except ValueError: pass
for bad in ["[1]", "not json", 5]:
    try: m.write_design(None, bad); raise SystemExit(f"accepted text {bad!r}")
    except ValueError: pass
assert len(m.list_designs()) == 2
page.on_message({"type": "writeDesign", "id": 20, "designId": None, "text": '{"name": "via page"}'})
new_id = sent[-1]["result"]["id"]
page.on_message({"type": "readDesign", "id": 21, "designId": new_id})
assert sent[-1]["result"] == {"id": new_id, "text": '{"name": "via page"}'}, sent[-1]
page.on_message({"type": "deleteDesign", "id": 22, "designId": other})
page.on_message({"type": "deleteDesign", "id": 23, "designId": new_id})
assert sent[-1]["ok"], sent[-1]
page.on_message({"type": "listDesigns", "id": 24})
assert [x["id"] for x in sent[-1]["result"]] == [did], sent[-1]
page.on_message({"type": "readDesign", "id": 25, "designId": "../../etc"})
assert not sent[-1]["ok"] and "Bad design id" in sent[-1]["error"], sent[-1]

# Defaults live in settings.json; keys the 0.3 plugin wrote there are kept.
with open(os.path.join(store, "settings.json"), "w", encoding="utf-8") as fh:
    json.dump({"lastFolder": store, "exportFolders": {did: store}}, fh)
page.on_message({"type": "getDefaults", "id": 28})
assert sent[-1]["ok"] and sent[-1]["result"] is None, sent[-1]
page.on_message({"type": "setDefaults", "id": 29, "defaults": {"wall": 2}})
page.on_message({"type": "getDefaults", "id": 30})
assert sent[-1]["result"] == {"wall": 2}, sent[-1]
assert m.load_settings()["lastFolder"] == store
page.on_message({"type": "setDefaults", "id": 31, "defaults": [1]})
assert not sent[-1]["ok"]

# Caps: a count and a total size, so the app can't fill the disk; overwrites still work.
m.MAX_DESIGNS = 2
keep = m.write_design(None, '{"name": "second"}')
try: m.write_design(None, '{"name": "third"}'); raise SystemExit("passed MAX_DESIGNS")
except ValueError as e: assert "Too many saved designs" in str(e), e
assert m.write_design(keep, '{"name": "second again"}') == keep
m.MAX_DESIGNS = 1000
m.MAX_TOTAL_DESIGN_BYTES = 200
page.on_message({"type": "writeDesign", "id": 32, "designId": None, "text": json.dumps({"name": "big", "pad": "x" * 200})})
assert not sent[-1]["ok"] and "delete some first" in sent[-1]["error"], sent[-1]
m.MAX_TOTAL_DESIGN_BYTES = 200 * 1024 * 1024
m.delete_design(keep)

# A new load (an Orca restart) reads the same storage.
m3, page3, sent3 = load()
page3.on_message({"type": "listDesigns", "id": 40})
assert [x["id"] for x in sent3[-1]["result"]] == [did], sent3[-1]
assert "Drawer Organizer" in m.page_html()
print("host smoke ok")
