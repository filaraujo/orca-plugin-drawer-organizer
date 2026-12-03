"""Host smoke test with a stub orca module. Run: npm run test:host (needs npm run build)."""
import sys, types, base64, importlib.util, tempfile, os, time, threading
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
def send(msg):
    """Send a request and wait for its reply: dialogs answer from a worker thread off Windows."""
    page.on_message(msg)
    for _ in range(200):
        if any(r.get("id") == msg["id"] for r in sent):
            break
        time.sleep(0.02)
    reply = [r for r in sent if r.get("id") == msg["id"]][-1]
    sent.remove(reply); sent.append(reply)  # sent[-1] is this reply
    return reply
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
send({"type": "pickFolder", "id": 7, "start": target})
assert sent[-1]["result"] == {"cancelled": True} and picked[-1] == target, sent[-1]
m.ask_folder = lambda start: other_dir
send({"type": "pickFolder", "id": 8})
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
# The Desktop, or the home folder when there is none (common on Linux).
home = os.path.expanduser("~")
expected = os.path.join(home, "Desktop") if os.name == "nt" or os.path.isdir(os.path.join(home, "Desktop")) else home
assert m.DEFAULT_FOLDER == expected or (os.name == "nt" and m.DEFAULT_FOLDER.lower().endswith("desktop")), m.DEFAULT_FOLDER
real_home = os.environ.get("HOME")
os.environ["HOME"] = tempfile.mkdtemp()
assert m.desktop_folder() == os.environ["HOME"] or os.name == "nt"
os.makedirs(os.path.join(os.environ["HOME"], "Desktop"))
assert m.desktop_folder() == os.path.join(os.environ["HOME"], "Desktop") or os.name == "nt"
if real_home is not None: os.environ["HOME"] = real_home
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
# The dialog only picks (on a worker thread off Windows); the main thread then
# reads that one file, and nothing else.
assert send({"type": "openDesignFile", "id": 26})["result"] == {"cancelled": False, "path": src}, sent[-1]
other_file = os.path.join(d, "other.json")
open(other_file, "w").write("{}")
assert not send({"type": "readDesignFile", "id": 261, "path": other_file})["ok"], sent[-1]
assert not send({"type": "readDesignFile", "id": 262, "path": src})["ok"], "a refused read must end the pick"
send({"type": "openDesignFile", "id": 263})
page.on_message({"type": "readDesignFile", "id": 264, "path": src})
assert sent[-1]["id"] == 264 and sent[-1]["result"] == {"path": src, "text": '{"name": "exported"}'}, sent[-1]
page.on_message({"type": "readDesignFile", "id": 265, "path": src})
assert not sent[-1]["ok"] and "just picked" in sent[-1]["error"], "read twice"
m.ask_open_path = lambda folder: None
send({"type": "openDesignFile", "id": 27})
assert sent[-1]["result"] == {"cancelled": True}, sent[-1]
page.on_message({"type": "readDesignFile", "id": 271, "path": src})
assert not sent[-1]["ok"], "read after a cancelled pick"

# Defaults live in settings.json beside lastFolder.
page.on_message({"type": "getDefaults", "id": 28})
assert sent[-1]["ok"] and sent[-1]["result"] is None, sent[-1]
page.on_message({"type": "setDefaults", "id": 29, "defaults": {"wall": 2}})
page.on_message({"type": "getDefaults", "id": 30})
assert sent[-1]["result"] == {"wall": 2}, sent[-1]
assert "lastFolder" in m.load_settings()
page.on_message({"type": "setDefaults", "id": 31, "defaults": [1]})
assert not sent[-1]["ok"]
# macOS and Linux dialogs, run for real against fake programs on PATH that
# record what they were given (arguments, one per line, then stdin).
spec.loader.exec_module(m)  # the real dialogs, not the stubs above
fake = tempfile.mkdtemp()
answer_file = os.path.join(fake, "answer")
def fake_program(name):
    path = os.path.join(fake, name)
    with open(path, "w") as fh:
        fh.write("#!/bin/sh\nprintf '%s\\n' \"$@\" > \"$0.args\"\ncat > \"$0.stdin\"\n"
                 "code=$(head -n1 \"" + answer_file + "\"); tail -n +2 \"" + answer_file + "\"; exit $code\n")
    os.chmod(path, 0o755)
for name in ["osascript", "zenity", "kdialog", "open", "xdg-open"]:
    fake_program(name)
os.environ["PATH"] = fake + os.pathsep + os.environ["PATH"]
def answer(code, out=""):
    with open(answer_file, "w") as fh: fh.write(f"{code}\n{out}")
def given(name):
    return open(os.path.join(fake, name + ".args")).read().splitlines()
def stdin_of(name):
    return open(os.path.join(fake, name + ".stdin")).read()
pick_dir = os.path.join(tempfile.mkdtemp(), 'odd "name" $HOME `x`')
os.makedirs(pick_dir)
# Every program is called by its bare name, the name declared up front.
called = []
real_run, real_spawn = m._run, m._spawn
m._run = lambda argv, stdin=None: (called.append(argv[0]), real_run(argv, stdin))[1]
m._spawn = lambda argv: (called.append(argv[0]), real_spawn(argv))[1]

m._platform = lambda: "mac"
answer(0, pick_dir + "/\n")
assert m.ask_folder(pick_dir) == pick_dir
assert given("osascript") == ["-"], given("osascript")
script = stdin_of("osascript")
assert "choose folder" in script and m._applescript_text(pick_dir) in script, script
answer(0, "/x/plan.json\n")
assert m.ask_open_path(None) == "/x/plan.json"
assert "choose file" in stdin_of("osascript") and "default location" not in stdin_of("osascript")
saved_run = m._run
m._run = lambda argv, stdin=None: (1, "", "execution error: User canceled. (-128)")
assert m.ask_folder(pick_dir) is None
m._run = lambda argv, stdin=None: (1, "", "syntax error")
try: m.ask_folder(pick_dir); raise SystemExit("mac dialog error swallowed")
except OSError: pass
m._run = saved_run
assert m._applescript_text('a"b\\c') == '"a\\"b\\\\c"'

m._platform = lambda: "linux"
os.environ["XDG_CURRENT_DESKTOP"] = "GNOME"
answer(0, pick_dir + "\n")
assert m.ask_folder(pick_dir) == pick_dir
args = given("zenity")
assert args[:4] == ["--file-selection", "--title", "Export folder", "--filename"] and args[4] == pick_dir + "/" and "--directory" in args, args
answer(0, "/x/plan.json\n")
assert m.ask_open_path(pick_dir) == "/x/plan.json"
assert "--directory" not in given("zenity") and "Design files (*.json) | *.json" in given("zenity"), given("zenity")
answer(1)
assert m.ask_folder(pick_dir) is None
answer(5)
try: m.ask_folder(pick_dir); raise SystemExit("zenity failure swallowed")
except OSError: pass
os.environ["XDG_CURRENT_DESKTOP"] = "KDE"
answer(0, pick_dir + "\n")
assert m.ask_folder(None) == pick_dir
assert given("kdialog") == ["--title", "Export folder", "--getexistingdirectory", os.path.expanduser("~")], given("kdialog")
answer(0, "/x/plan.json\n")
assert m.ask_open_path(pick_dir) == "/x/plan.json"
assert given("kdialog")[2:] == ["--getopenfilename", pick_dir, "*.json|Design files"], given("kdialog")
# A folder named like an option is passed as an absolute path.
cwd = os.getcwd()
os.chdir(os.path.dirname(pick_dir))
os.makedirs("-x", exist_ok=True)
answer(0, pick_dir + "\n")
assert m.ask_folder("-x") == pick_dir and given("kdialog")[-1] == os.path.abspath("-x"), given("kdialog")
os.chdir(cwd)
# The file managers, for real: the folder arrives as one absolute argument.
for system, program in [("mac", "open"), ("linux", "xdg-open")]:
    m._platform = lambda: system
    answer(0)
    m.show_folder(pick_dir)
    for _ in range(100):
        if os.path.exists(os.path.join(fake, program + ".args")) and given(program) == [pick_dir]: break
        time.sleep(0.05)
    assert given(program) == [pick_dir], given(program)
assert set(called) <= {"osascript", "open", "zenity", "kdialog", "xdg-open"}, called
assert set(called) == set(m.process_permissions("mac") + m.process_permissions("linux")), called

# Through the page, off Windows: the dialog runs on a worker thread, so
# on_message returns at once and the reply comes when the dialog closes.
m._platform = lambda: "linux"
gate = threading.Event()
m.ask_folder = lambda start, title="Export folder": (gate.wait(5), pick_dir)[1]
page.on_message({"type": "pickFolder", "id": 41, "start": pick_dir})
assert not any(r.get("id") == 41 for r in sent), "replied before the dialog closed"
gate.set()
assert send({"type": "pickFolder", "id": 42})["result"] == {"cancelled": False, "folder": pick_dir}, sent[-1]
assert any(r.get("id") == 41 and r["ok"] for r in sent), sent[-3:]
# A dialog program that hangs is given up on.
spec.loader.exec_module(m)
m.DIALOG_TIMEOUT = 0.5
try: m._run([sys.executable, "-c", "import time; time.sleep(5)"]); raise SystemExit("no dialog timeout")
except OSError as e: assert "too long" in str(e)
# No dialog program: an error the page can show.
spec.loader.exec_module(m)
m._platform = lambda: "linux"
m._which = lambda p: None
try: m.ask_folder(pick_dir); raise SystemExit("no dialog program accepted")
except OSError as e: assert "zenity or kdialog" in str(e)
reply = send({"type": "pickFolder", "id": 40, "start": pick_dir})
assert not reply["ok"] and "zenity or kdialog" in reply["error"], reply
try: m.show_folder(pick_dir); raise SystemExit("show folder without xdg-open")
except OSError: pass
# Declared up front: this OS's programs, by bare name, and the worker thread; nothing on Windows.
assert m.process_permissions("windows") == []
assert m.process_permissions("mac") == ["osascript", "open"]
assert m.process_permissions("linux") == ["zenity", "kdialog", "xdg-open"]
requested = []
orca.request_permissions = lambda **kw: requested.append(kw)
orca.register_capability = lambda c: None
m._platform = lambda: "linux"
m.DrawerInsertPlugin().register_capabilities()
assert requested == [{"process": ["zenity", "kdialog", "xdg-open"], "threading": True}], requested
m._platform = lambda: "windows"
m.DrawerInsertPlugin().register_capabilities()
assert len(requested) == 1, requested
spec.loader.exec_module(m)
assert "Drawer Insert" in m.page_html()
print("host smoke ok")
