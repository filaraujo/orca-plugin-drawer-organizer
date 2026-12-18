"""Shim smoke test with a stub orca module. Run: npm run test:host (needs npm run build)."""
import importlib.util, json, os, sys, tempfile, types

store = os.path.join(tempfile.mkdtemp(), "drawer-organizer_any")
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

html = page.get_ui()
assert "Drawer Organizer" in html and json.dumps(m.APP_URL) in html and "location.replace(APP_URL)" in html, html
assert m.APP_URL.startswith("https://"), m.APP_URL
os.environ["DRAWER_INSERT_APP_URL"] = "http://127.0.0.1:8765/</script>"
m2, page2, _ = load()
assert m2.APP_URL == "http://127.0.0.1:8765/</script>"
assert '"http://127.0.0.1:8765/<\\/script>"' in page2.get_ui()
for bad in ["javascript:alert(1)", "file:///etc/passwd", "htp://typo", "https://a b", 'https://x"y']:
    os.environ["DRAWER_INSERT_APP_URL"] = bad
    m4, _, _ = load()
    assert m4.APP_URL == m.APP_URL, (bad, m4.APP_URL)
del os.environ["DRAWER_INSERT_APP_URL"]

page.on_message({"type": "hello", "id": 1})
assert sent[-1] == {"type": "reply", "id": 1, "ok": True, "result": {"bridgeVersion": m.BRIDGE_VERSION}}, sent[-1]
page.on_message(json.dumps({"type": "hello", "id": 2}))
assert sent[-1]["id"] == 2 and sent[-1]["ok"], sent[-1]
page.on_message("not json")
page.on_message([1])
assert sent[-1]["id"] == 2

for kind in ["exportTo", "exportFolder", "pickFolder", "showFolder", "openDesignFile", "nope"]:
    page.on_message({"type": kind, "id": 3, "folder": store, "files": []})
    assert not sent[-1]["ok"] and "Unknown request" in sent[-1]["error"], sent[-1]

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

m3, page3, sent3 = load()
page3.on_message({"type": "listDesigns", "id": 40})
assert [x["id"] for x in sent3[-1]["result"]] == [did], sent3[-1]
assert "Drawer Organizer" in m.page_html()


def tree(folder):
    out = {}
    for dirpath, _, files in os.walk(folder):
        for f in files:
            with open(os.path.join(dirpath, f), encoding="utf-8") as fh:
                out[os.path.relpath(os.path.join(dirpath, f), folder)] = fh.read()
    return out


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def old_storage():
    data = os.path.join(tempfile.mkdtemp(), "plugin_data")
    old = os.path.join(data, "drawer_insert")
    write(os.path.join(old, "designs", "kitchen.json"), '{"name": "kitchen"}')
    write(os.path.join(old, "designs", "garage.json"), '{"name": "garage"}')
    write(os.path.join(old, "designs", "bad id!.json"), '{"name": "skipped"}')
    write(os.path.join(old, "settings.json"), '{"defaults": {"wall": 3}}')
    return data, old


HUB_KEY = os.path.join("_subscribed", "user42", "3f2b8c1e-9d4a-4f6e-8b7a-2c1d0e9f8a7b")
for key in ["drawer-organizer_any", HUB_KEY]:
    data, old = old_storage()
    before = tree(old)
    store = os.path.join(data, key)
    mm, pp, ss = load()
    pp.on_message({"type": "listDesigns", "id": 50})
    assert sorted(x["name"] for x in ss[-1]["result"]) == ["garage", "kitchen"], (key, ss[-1])
    pp.on_message({"type": "getDefaults", "id": 51})
    assert ss[-1]["result"] == {"wall": 3}, ss[-1]
    assert tree(old) == before
    with open(os.path.join(store, mm.MIGRATION_MARKER), encoding="utf-8") as fh:
        done = json.load(fh)
    assert done["found"] and done["designs"] == 2 and done["skipped"] == 0, done
    assert not os.path.exists(os.path.join(store, mm.MIGRATION_IN_PROGRESS))
    assert not [f for f in os.listdir(os.path.join(store, "designs")) if f.endswith(".tmp")]
    mm.delete_design("garage")
    write(os.path.join(old, "designs", "later.json"), '{"name": "later"}')
    mm, pp, ss = load()
    pp.on_message({"type": "listDesigns", "id": 52})
    assert [x["name"] for x in ss[-1]["result"]] == ["kitchen"], ss[-1]

data, old = old_storage()
store = os.path.join(data, HUB_KEY)
write(os.path.join(store, "migrated-from-drawer_insert.json"), '{"from": "drawer_insert", "designs": 0}')
mm, _, _ = load()
assert mm.migrate_old_storage() == 2

data, old = old_storage()
store = os.path.join(data, HUB_KEY)
write(os.path.join(store, "designs", "garage.json"), '{"name": "garage, already copied"}')
write(os.path.join(store, "copying-from-drawer_insert.json"), "{}")
mm, pp, ss = load()
pp.on_message({"type": "listDesigns", "id": 55})
assert sorted(x["name"] for x in ss[-1]["result"]) == ["garage, already copied", "kitchen"], ss[-1]
assert not os.path.exists(os.path.join(store, mm.MIGRATION_IN_PROGRESS))
assert os.path.exists(os.path.join(store, mm.MIGRATION_MARKER))

data, old = old_storage()
write(os.path.join(old, "designs", "huge.json"), json.dumps({"name": "huge", "pad": "x" * 500}))
store = os.path.join(data, "drawer-organizer_any")
mm, _, _ = load()
mm.MAX_DESIGN_BYTES = 100
mm.MAX_DESIGNS = 1
assert mm.migrate_old_storage() == 1
with open(os.path.join(store, mm.MIGRATION_MARKER), encoding="utf-8") as fh:
    done = json.load(fh)
assert done["designs"] == 1 and done["skipped"] == 2, done

data = tempfile.mkdtemp()
write(os.path.join(data, "drawer_insert", "designs", "kitchen.json"), '{"name": "old kitchen"}')
store = os.path.join(data, "drawer-organizer_any")
write(os.path.join(store, "designs", "kitchen.json"), '{"name": "new kitchen"}')
mm, pp, ss = load()
pp.on_message({"type": "listDesigns", "id": 53})
assert [x["name"] for x in ss[-1]["result"]] == ["new kitchen"], ss[-1]
assert os.path.exists(os.path.join(store, mm.MIGRATION_MARKER))
src = os.path.join(data, "drawer_insert", "designs", "kitchen.json")
assert not mm._copy_new(src, os.path.join(store, "designs", "kitchen.json"))
assert tree(store)[os.path.join("designs", "kitchen.json")] == '{"name": "new kitchen"}'

data = tempfile.mkdtemp()
store = os.path.join(data, "drawer_insert")
write(os.path.join(store, "designs", "kitchen.json"), '{"name": "kitchen"}')
mm, _, _ = load()
assert mm.migrate_old_storage() == 0 and not os.path.exists(os.path.join(store, mm.MIGRATION_MARKER))
store = os.path.join(tempfile.mkdtemp(), "plugin_data", HUB_KEY)
mm, pp, ss = load()
pp.on_message({"type": "listDesigns", "id": 54})
assert ss[-1]["ok"] and ss[-1]["result"] == [], ss[-1]
with open(os.path.join(store, mm.MIGRATION_MARKER), encoding="utf-8") as fh:
    assert json.load(fh)["found"] is False


def sized(target, fill):
    """A design of exactly target UTF-8 bytes, filled with fill as far as it goes."""
    room = target - len('{"n":""}')
    width = len(fill.encode("utf-8"))
    return '{"n":"' + fill * (room // width) + "x" * (room % width) + '"}'


with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "design-text.json"), encoding="utf-8") as fh:
    design_text = json.load(fh)["vectors"]
for v in design_text:
    text = v["text"] if "text" in v else sized(m.MAX_DESIGN_BYTES + (v["size"] == "limit+1"), v["fill"])
    try:
        m._check_design_text(text)
        ok = True
    except ValueError as exc:
        assert str(exc).startswith("Design must be"), (v["name"], exc)
        ok = False
    assert ok == v["ok"], v["name"]

icon = page.get_icon()
assert icon == os.path.join(store, m.TAB_ICON_FILE) and os.path.isabs(icon), icon
with open(icon, encoding="utf-8") as fh:
    assert fh.read() == m.TAB_ICON
with open(icon, "w", encoding="utf-8") as fh:
    fh.write("stale")
assert page.get_icon() == icon
with open(icon, encoding="utf-8") as fh:
    assert fh.read() == m.TAB_ICON, "a stale icon is rewritten"
assert not [n for n in os.listdir(store) if n.endswith(".tmp")]
fresh = tempfile.mkdtemp()
orca.host.plugin.storage = lambda: fresh
page.get_icon()
assert os.listdir(fresh) == [m.TAB_ICON_FILE] and m._storage_is_empty(fresh), "the icon never blocks the drawer_insert copy"
orca.host.plugin.storage = lambda: (_ for _ in ()).throw(RuntimeError("no storage"))
assert page.get_icon() == ""
print("host smoke ok")
