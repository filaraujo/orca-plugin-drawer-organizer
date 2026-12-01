"""Host smoke test with a stub orca module. Run: npm run test:host (needs npm run build)."""
import sys, types, base64, importlib.util, tempfile, os
store = tempfile.mkdtemp()
orca = types.ModuleType("orca")
orca.plugin = lambda c: c
orca.base = object
orca.pages = types.SimpleNamespace(PagesPluginCapabilityBase=object)
orca.host = types.SimpleNamespace(plugin=types.SimpleNamespace(storage=lambda: store))
sys.modules["orca"] = orca
spec = importlib.util.spec_from_file_location("host", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
d = tempfile.mkdtemp()
for bad in ["../x.stl", "a/b.stl", "..", "c:" + chr(92) + "x.stl"]:
    try: m.save_files(d, [{"name": bad, "base64": ""}]); raise SystemExit(f"accepted {bad}")
    except ValueError: pass
page = m.DrawerInsertPage()
sent = []
page.post_message = sent.append
one = [{"suffix": ".stl", "base64": base64.b64encode(b"xyz").decode()}]
asked = []
m.ask_save_path = lambda folder, name: (asked.append((folder, name)), None)[1]
page.on_message({"type": "export", "id": 1, "defaultName": "kitchen", "files": one})
assert sent[-1] == {"type": "reply", "id": 1, "ok": True, "result": {"cancelled": True}, "error": None}, sent[-1]
assert asked[-1] == (m.DEFAULT_FOLDER, "kitchen"), asked
target = os.path.join(d, "out")
os.makedirs(target)
m.ask_save_path = lambda folder, name: (asked.append((folder, name)), os.path.join(target, "top drawer.stl"))[1]
page.on_message({"type": "export", "id": 2, "defaultName": "kitchen", "files": one})
r = sent[-1]["result"]
assert r["written"] == [os.path.join(target, "top drawer.stl")], r
assert open(r["written"][0], "rb").read() == b"xyz"
tiles = [{"suffix": "_r1c1.stl", "base64": ""}, {"suffix": "_r1c2.stl", "base64": ""}]
page.on_message({"type": "export", "id": 3, "defaultName": "kitchen", "files": tiles})
names = [os.path.basename(p) for p in sent[-1]["result"]["written"]]
assert names == ["top drawer_r1c1.stl", "top drawer_r1c2.stl"], names
page.on_message({"type": "hello", "id": 4})
assert sent[-1]["result"]["lastFolder"] == target, sent[-1]
assert asked[-1][0] == target, asked
# A remembered folder that was deleted falls back to the Desktop; nothing is created.
import shutil
shutil.rmtree(target)
page.on_message({"type": "hello", "id": 5})
assert sent[-1]["result"]["lastFolder"] == m.DEFAULT_FOLDER, sent[-1]
assert not os.path.exists(target)
try: m.save_files(target, one); raise SystemExit("created a missing folder")
except ValueError: pass
assert not os.path.exists(target)
assert m.DEFAULT_FOLDER.lower().endswith("desktop"), m.DEFAULT_FOLDER
assert m.safe_file_name('a/b:c*?"<>|') == "a_b_c______"
assert m.safe_file_name(" .. ") == "drawer"
assert m.safe_file_name("top drawer") == "top drawer"
# Settings that cannot be written must not fail an export whose files were saved.
os.makedirs(target)
m.save_settings = lambda _s: (_ for _ in ()).throw(OSError("read-only"))
page.on_message({"type": "export", "id": 6, "defaultName": "kitchen", "files": one})
assert sent[-1]["ok"] and sent[-1]["result"]["written"], sent[-1]
spec.loader.exec_module(m)  # reload: restores save_settings and the dialogs
page = m.DrawerInsertPage()
page.post_message = sent.append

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

# Open a design JSON from any folder.
src = os.path.join(d, "from export.json")
with open(src, "w", encoding="utf-8") as fh: fh.write('{"name": "exported"}')
m.ask_open_path = lambda folder: src
page.on_message({"type": "openDesignFile", "id": 26})
assert sent[-1]["result"] == {"cancelled": False, "path": src, "text": '{"name": "exported"}'}, sent[-1]
m.ask_open_path = lambda folder: None
page.on_message({"type": "openDesignFile", "id": 27})
assert sent[-1]["result"] == {"cancelled": True}, sent[-1]

# Defaults live in settings.json beside lastFolder.
page.on_message({"type": "getDefaults", "id": 28})
assert sent[-1]["ok"] and sent[-1]["result"] is None, sent[-1]
page.on_message({"type": "setDefaults", "id": 29, "defaults": {"wall": 2}})
page.on_message({"type": "getDefaults", "id": 30})
assert sent[-1]["result"] == {"wall": 2}, sent[-1]
assert "lastFolder" in m.load_settings()
page.on_message({"type": "setDefaults", "id": 31, "defaults": [1]})
assert not sent[-1]["ok"]
assert "Export STL" in m.page_html()
print("host smoke ok")
