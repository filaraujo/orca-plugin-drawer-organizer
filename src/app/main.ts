import wasmBytes from "manifold-3d/manifold.wasm";
import { DEFAULTS, initGeometry, loadDefaults, openDesign, serializeDesign, type Design, type UserDefaults } from "../core/index.js";
import { hasOrca } from "../web/orca.js";
import { accountClient, type Account } from "./account.js";
import { accountState } from "./accountstate.js";
import type { AccountUiDeps } from "./accountui.js";
import { call, hasHost, hostCall, onDesignsChanged } from "./bridge.js";
import { createEditor } from "./editor.js";
import { EDITOR_HELP } from "./guidelinks.js";
import { followPulls } from "./followpulls.js";
import { createHome, type SavedDesign } from "./home.js";
import { href, parseUrl, type Route } from "./route.js";
import { pullWhileOpen } from "./livepull.js";
import { createSync } from "./sync.js";
import { createDevices } from "./devices.js";
import { toastStack } from "./toasts.js";
import { drawerParams, track } from "./track.js";

const $ = (id: string) => document.getElementById(id) as HTMLElement;

const toasts = toastStack();
document.body.append(toasts.el);
const toast = toasts.toast;

const canRoute = /^https?:$/.test(location.protocol);
/** Set while the page is away at a provider, so coming back starts sync as a sign-in. */
const SIGNING_IN = "drawer-organizer:signing-in";
/** The signed-in account, so an offline open still shows whose designs these are. */
const ACCOUNT = "drawer-organizer:account";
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

  /** The project a design opened with no id goes into once it's saved (#399): the one Home was filtered to. */
  let newInto: string | null = null;

  function showEditor(d: Design, id: string | null) {
    newInto = id === null ? home.project() : null;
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

  /** Saves a copy of `d`; it goes into the project of `from`, the design it copies (#399). */
  async function saveCopy(d: Design, from: string | null): Promise<string | undefined> {
    d.name = `${d.name} copy`;
    try {
      const { id } = await call<{ id: string }>("writeDesign", { designId: null, text: serializeDesign(d) });
      const project = from && sync?.projectOf(from);
      if (project) void sync!.moveToProject(id, project);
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

  // Accounts and design sync (#320) need the Worker on this origin.
  const follow = followPulls({
    currentId: () => editor.currentId(),
    flush: () => editor.flush(),
    async reload(id) {
      editor.reload(await readSaved(id));
    },
  });
  const sync = host && canRoute ? createSync({ host: hostCall, storage: localStorage, beforePass: follow.beforePass }) : null;
  const client = accountClient();
  const account = sync && accountState(sync, { nameOf: (id) => designs.find((d) => d.id === id)?.name, toast: (text) => toast(text, "synced") });
  function signedIn(a: Account, viaSignIn: boolean) {
    localStorage.setItem(ACCOUNT, JSON.stringify(a));
    account!.signedIn(a, viaSignIn);
  }
  const devices = sync && account ? createDevices({ client, toast: (text, kind) => toast(text, kind), sessionGone: () => void sync.sync() }) : undefined;
  const accountUi: AccountUiDeps | undefined =
    sync && account
      ? {
          state: account,
          client,
          orca: hasOrca(),
          signInHere(provider) {
            sessionStorage.setItem(SIGNING_IN, "1");
            location.assign(client.signInUrl(provider, location.pathname + location.hash));
          },
          signedIn(a) {
            signedIn(a, true);
            void sync.start(a.id, "sign-in");
          },
          signOut: () => sync.signOut(),
          devices: () => {
            if (!editorEl.hidden) void editor.flush().then(() => (showHome(), home.openDevices()));
            else home.openDevices();
          },
        }
      : undefined;

  const home = createHome(homeEl, {
    intro: !hasOrca(),
    account: account && accountUi ? { state: account, ui: accountUi, devices } : undefined,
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
        await saveCopy(await readSaved(id), id);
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
    created(id) {
      if (newInto) void sync?.moveToProject(id, newInto);
      newInto = null;
    },
    async duplicate(d) {
      await editor.flush();
      const id = await saveCopy(d, editor.currentId());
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
  document.getElementById("static")?.remove();
  showHome();
  home.go(start.route);

  if (sync && account) {
    onDesignsChanged(() => sync.changed());
    sync.on(follow.event);
    sync.on((e) => {
      if (e.type === "status" && e.status === "signed-out") localStorage.removeItem(ACCOUNT);
      if (e.type !== "designs-changed") return;
      void listDesigns().then(() => {
        if (!homeEl.hidden) home.show(designs);
      });
    });
    window.addEventListener("online", () => void sync.sync());
    pullWhileOpen(() => sync.poll());
    const viaSignIn = sessionStorage.getItem(SIGNING_IN) !== null;
    sessionStorage.removeItem(SIGNING_IN);
    client.me().then(
      (a) => {
        if (!a) {
          // Signed out from another device, or the session ran out: the normal sign-out's cleanup (#338).
          localStorage.removeItem(ACCOUNT);
          return sync.sessionEnded();
        }
        signedIn(a, viaSignIn);
        return sync.start(a.id, viaSignIn ? "sign-in" : "open");
      },
      async () => {
        // Offline: resume as the account last signed in here, if any.
        await sync.start();
        const kept = localStorage.getItem(ACCOUNT);
        if (kept && sync.status !== "signed-out") signedIn(JSON.parse(kept) as Account, false);
      },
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
