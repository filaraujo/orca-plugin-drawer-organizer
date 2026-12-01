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
one = [{"name": "kitchen.stl", "base64": base64.b64encode(b"xyz").decode()}]
target = os.path.join(d, "out")
os.makedirs(target)
# Export folder: per design, else the last folder, else the Desktop.
page.on_message({"type": "exportFolder", "id": 1, "designId": "k1"})
assert sent[-1]["result"] == {"folder": m.DEFAULT_FOLDER}, sent[-1]
page.on_message({"type": "exportTo", "id": 2, "folder": target, "designId": "k1", "files": one})
r = sent[-1]["result"]
assert r == {"folder": target, "written": [os.path.join(target, "kitchen.stl")]}, sent[-1]
assert open(r["written"][0], "rb").read() == b"xyz"
other_dir = os.path.join(d, "other")
os.makedirs(other_dir)
page.on_message({"type": "exportTo", "id": 3, "folder": other_dir, "designId": "k2", "files": one})
# Existing files are only replaced when asked; otherwise nothing is written.
two = [{"name": "kitchen.stl", "base64": base64.b64encode(b"new").decode()}, {"name": "kitchen.json", "base64": ""}]
page.on_message({"type": "exportTo", "id": 31, "folder": target, "designId": "k1", "files": two})
assert sent[-1]["result"] == {"folder": target, "exists": ["kitchen.stl"]}, sent[-1]
assert open(os.path.join(target, "kitchen.stl"), "rb").read() == b"xyz" and not os.path.exists(os.path.join(target, "kitchen.json"))
# Only the names agreed to are replaced; any other existing file asks again.
three = two + [{"name": "kitchen_map.svg", "base64": ""}]
open(os.path.join(target, "kitchen_map.svg"), "w").close()
page.on_message({"type": "exportTo", "id": 34, "folder": target, "designId": "k1", "files": three, "overwrite": ["kitchen.stl"]})
assert sent[-1]["result"] == {"folder": target, "exists": ["kitchen_map.svg"]}, sent[-1]
page.on_message({"type": "exportTo", "id": 32, "folder": target, "designId": "k1", "files": two, "overwrite": ["kitchen.stl"]})
assert len(sent[-1]["result"]["written"]) == 2 and open(os.path.join(target, "kitchen.stl"), "rb").read() == b"new", sent[-1]
# Export to the other folder again, so it is the last one used.
page.on_message({"type": "exportTo", "id": 33, "folder": other_dir, "designId": "k2", "files": one, "overwrite": ["kitchen.stl"]})
page.on_message({"type": "exportFolder", "id": 4, "designId": "k1"})
assert sent[-1]["result"] == {"folder": target}, sent[-1]
page.on_message({"type": "exportFolder", "id": 5, "designId": "new"})
assert sent[-1]["result"] == {"folder": other_dir}, sent[-1]
page.on_message({"type": "hello", "id": 6})
assert sent[-1]["result"]["lastFolder"] == other_dir, sent[-1]
# Folder picker: cancelled or chosen; it starts at the given folder.
picked = []
m.ask_folder = lambda start: (picked.append(start), None)[1]
page.on_message({"type": "pickFolder", "id": 7, "start": target})
assert sent[-1]["result"] == {"cancelled": True} and picked[-1] == target, sent[-1]
m.ask_folder = lambda start: other_dir
page.on_message({"type": "pickFolder", "id": 8})
assert sent[-1]["result"] == {"cancelled": False, "folder": other_dir}, sent[-1]
# Show folder: a missing folder is an error.
shown = []
m.show_folder = lambda f: shown.append(f)
page.on_message({"type": "showFolder", "id": 9, "designId": "k1"})
assert sent[-1]["ok"] and shown == [target], (sent[-1], shown)
spec.loader.exec_module(m)
page = m.DrawerInsertPage()
page.post_message = sent.append
# A remembered folder that was deleted falls back to the Desktop; nothing is created.
import shutil
shutil.rmtree(target)
shutil.rmtree(other_dir)
page.on_message({"type": "exportFolder", "id": 10, "designId": "k1"})
assert sent[-1]["result"] == {"folder": m.DEFAULT_FOLDER}, sent[-1]
page.on_message({"type": "exportTo", "id": 12, "folder": target, "files": one})
assert not sent[-1]["ok"] and not os.path.exists(target), sent[-1]
assert m.DEFAULT_FOLDER.lower().endswith("desktop"), m.DEFAULT_FOLDER
# Settings that cannot be written must not fail an export whose files were saved.
os.makedirs(target)
m.save_settings = lambda _s: (_ for _ in ()).throw(OSError("read-only"))
page.on_message({"type": "exportTo", "id": 13, "folder": target, "files": one})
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
assert "Drawer Insert" in m.page_html()
print("host smoke ok")
