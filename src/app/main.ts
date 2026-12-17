import wasmBytes from "manifold-3d/manifold.wasm";
import { DEFAULTS, initGeometry, loadDefaults, openDesign, serializeDesign, type Design, type UserDefaults } from "../core/index.js";
import { accountClient } from "./account.js";
import { call, hasHost, hostCall, onDesignsChanged } from "./bridge.js";
import { h } from "./dom.js";
import { createEditor } from "./editor.js";
import { EDITOR_HELP } from "./guidelinks.js";
import { createHome, type SavedDesign } from "./home.js";
import { href, parseUrl, type Route } from "./route.js";
import { createSync } from "./sync.js";
import { drawerParams, track } from "./track.js";

const $ = (id: string) => document.getElementById(id) as HTMLElement;

const toasts = h("div", { class: "toasts", "aria-live": "polite" });
document.body.append(toasts);
function toast(text: string, kind: "ok" | "err" = "ok") {
  const el = h("div", { class: `toast ${kind}` }, text);
  toasts.append(el);
  setTimeout(() => el.remove(), kind === "err" ? 8000 : 4000);
}

const canRoute = /^https?:$/.test(location.protocol);
const here = () => parseUrl(location.pathname, location.hash);
const start = here();
if (canRoute && start.redirect) history.replaceState(null, "", href(start.base, start.route));
const routeHref = (r: Route) => (canRoute ? href(start.base, r) : "#");
function navigate(r: Route) {
  if (!canRoute) return;
  const to = href(start.base, r);
  if (to !== location.pathname + location.hash) history.pushState(null, "", to);
}

async function main() {
  try {
    await initGeometry(wasmBytes);
  } catch (e) {
    toast(`WASM failed to load: ${(e as Error).message}`, "err");
    return;
  }

  const host = hasHost();
  let defaults: UserDefaults = structuredClone(DEFAULTS) as UserDefaults;
  let designs: SavedDesign[] = [];
  const homeEl = $("home");
  const editorEl = $("editor");

  async function listDesigns() {
    if (!host) return;
    try {
      designs = await call<SavedDesign[]>("listDesigns");
    } catch (e) {
      toast(`Could not list designs: ${(e as Error).message}`, "err");
    }
  }

  async function readSaved(id: string): Promise<Design> {
    const { text } = await call<{ text: string }>("readDesign", { designId: id });
    return opened(text);
  }

  function opened(text: string): Design {
    const { design, simplified } = openDesign(text);
    if (simplified) toast("This design was saved by an older version: stepped walls, merges and crossing cuts were removed. Check its layout.", "err");
    return design;
  }

  function showHome() {
    editorEl.hidden = true;
    homeEl.hidden = false;
    home.show(designs);
  }

  function showEditor(d: Design, id: string | null) {
    homeEl.hidden = true;
    editorEl.hidden = false;
    navigate({ view: "home" });
    editor.open(d, id);
  }

  function resumeEditor() {
    homeEl.hidden = true;
    editorEl.hidden = false;
    navigate({ view: "home" });
  }

  async function openSaved(id: string) {
    try {
      const d = await readSaved(id);
      if (!editorEl.hidden) await editor.flush();
      track("design_open", { source: "saved", ...drawerParams(d) });
      showEditor(d, id);
    } catch (e) {
      toast(`Could not open design: ${(e as Error).message}`, "err");
    }
  }

  async function openFile() {
    if (!host) return toast("Opening files needs a host", "err");
    try {
      const res = await call<{ cancelled: true } | { cancelled: false; path: string; text: string }>("openDesignFile");
      if (res.cancelled) return;
      const d = opened(res.text);
      if (!editorEl.hidden) await editor.flush();
      track("design_open", { source: "file", ...drawerParams(d) });
      showEditor(d, null);
    } catch (e) {
      toast(`Could not open file: ${(e as Error).message}`, "err");
    }
  }

  async function saveCopy(d: Design): Promise<string | undefined> {
    d.name = `${d.name} copy`;
    try {
      const { id } = await call<{ id: string }>("writeDesign", { designId: null, text: serializeDesign(d) });
      await listDesigns();
      return id;
    } catch (e) {
      toast(`Duplicate failed: ${(e as Error).message}`, "err");
    }
  }

  async function setDefaults(next: UserDefaults) {
    defaults = next;
    home.defaultsChanged();
    if (!host) return;
    try {
      await call("setDefaults", { defaults });
    } catch (e) {
      toast(`Could not save settings: ${(e as Error).message}`, "err");
    }
  }

  const home = createHome(homeEl, {
    host,
    navigate,
    href: routeHref,
    toast,
    defaults: () => defaults,
    setDefaults: (d) => void setDefaults(d),
    create: (d) => showEditor(d, null),
    open: (id) => void openSaved(id),
    openFile: () => void openFile(),
    read: readSaved,
    async rename(id, name) {
      try {
        const d = await readSaved(id);
        d.name = name;
        await call("writeDesign", { designId: id, text: serializeDesign(d) });
      } catch (e) {
        toast(`Rename failed: ${(e as Error).message}`, "err");
      }
      await listDesigns();
      home.show(designs);
    },
    async duplicate(id) {
      try {
        await saveCopy(await readSaved(id));
      } catch (e) {
        toast(`Duplicate failed: ${(e as Error).message}`, "err");
      }
      home.show(designs);
    },
    async remove(id) {
      try {
        await call("deleteDesign", { designId: id });
        editor.forget(id);
      } catch (e) {
        toast(`Delete failed: ${(e as Error).message}`, "err");
      }
      await listDesigns();
      home.show(designs);
    },
  });

  const editor = createEditor(editorEl, {
    host,
    toast,
    goHome: () => void listDesigns().then(showHome),
    async openGuide(name) {
      await listDesigns();
      showHome();
      home.openGuide(EDITOR_HELP, { name, resume: resumeEditor });
    },
    openFile: () => void openFile(),
    async duplicate(d) {
      await editor.flush();
      const id = await saveCopy(d);
      if (id) showEditor(d, id);
    },
  });

  if (host) {
    try {
      await call("hello");
      defaults = loadDefaults(await call("getDefaults"));
      await listDesigns();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  showHome();
  home.go(start.route);

  // Design sync (#322) needs the Worker on this origin; the account UI (#323) drives sign-in and sign-out.
  if (host && canRoute) {
    const sync = createSync({ host: hostCall, storage: localStorage });
    onDesignsChanged(() => sync.changed());
    sync.on((e) => {
      if (e.type !== "designs-changed") return;
      void listDesigns().then(() => {
        if (!homeEl.hidden) home.show(designs);
      });
    });
    window.addEventListener("online", () => void sync.sync());
    accountClient()
      .me()
      .then(
        (account) => account && sync.start(account.id),
        () => sync.start(), // offline: resume as the account last signed in here, if any
      );
  }

  window.addEventListener("popstate", async () => {
    const { route } = here();
    if (!editorEl.hidden) {
      if (route.view === "home") return;
      await editor.flush();
      await listDesigns();
      showHome();
    }
    home.go(route);
  });
}

main();
