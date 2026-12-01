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
f = [{"name": "a_r1c1.stl", "base64": base64.b64encode(b"xyz").decode()}]
starts = []
m.pick_folder = lambda start=None: (starts.append(start), None)[1]
page.on_message({"type": "export", "id": 1, "files": f})
assert sent[-1] == {"type": "reply", "id": 1, "ok": True, "result": {"cancelled": True}, "error": None}, sent[-1]
target = os.path.join(d, "out")
os.makedirs(target)
m.pick_folder = lambda start=None: (starts.append(start), target)[1]
page.on_message({"type": "export", "id": 2, "files": f})
r = sent[-1]["result"]
assert r["folder"] == target and open(r["written"][0], "rb").read() == b"xyz", sent[-1]
page.on_message({"type": "hello", "id": 3})
assert sent[-1]["result"]["lastFolder"] == target, sent[-1]
page.on_message({"type": "export", "id": 4, "files": f})
assert starts[0] == m.DEFAULT_FOLDER and starts[-1] == target, starts
assert "Export STL" in m.page_html()
print("host smoke ok")
