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
assert "Export STL" in m.page_html()
print("host smoke ok")
