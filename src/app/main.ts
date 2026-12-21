// Tailwind, the tokens and the shared primitives come first (ADR 0033); components have no CSS of their own.
import "./app.css";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { initGeometry, loadDefaults, openDesign, serializeDesign, type Design, type UserDefaults } from "../core/index.js";
import { hasOrca } from "../web/orca.js";
import { accountClient, type Account } from "./account.js";
import { accountState } from "./accountstate.js";
import type { AccountUiDeps } from "./accountui.js";
import { call, hasHost, hostCall, onDesignsChanged } from "./bridge.js";
import { createEditor } from "./editor.js";
import { workerMeshBuild, type MeshBuild } from "./meshbuild.js";
import { EDITOR_HELP } from "./guidelinks.js";
import { followPulls } from "./followpulls.js";
import { createHome, type SavedDesign } from "./home.js";
import { createRouter } from "./router.js";
import { pullWhileOpen } from "./livepull.js";
import { createSync } from "./sync.js";
import { createDevices } from "./devices.js";
import { toastStack } from "./toasts.js";
import { drawerParams, track } from "./track.js";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { App } from "./components/App/App.js";

const toasts = toastStack();
const toast = toasts.toast;
const canRoute = /^https?:$/.test(location.protocol);
/** Set while the page is away at a provider, so coming back starts sync as a sign-in. */
const SIGNING_IN = "drawer-organizer:signing-in";
/** The signed-in account, so an offline open still shows whose designs these are. */
const ACCOUNT = "drawer-organizer:account";
const router = createRouter(canRoute);
// The app's one React root (#397): the toasts at once, Home and the Editor once it has started.
const root = createRoot(document.getElementById("app")!);
root.render(createElement(App, { toasts, router }));

async function main() {
  let build: MeshBuild;
  try {
    // Fetched from its URL, a file of its own beside the script (ADR 0032). A file a deploy has replaced
    // answers with the app's page, not a 404, so the type says whether this is the WASM.
    const res = await fetch(wasmUrl);
    if (!res.ok || !res.headers.get("content-type")?.includes("wasm")) throw new Error("the app was updated; reload the page");
    const wasm = new Uint8Array(await res.arrayBuffer());
    const copy = wasm.slice();
    await initGeometry(wasm);
    // The Editor's meshes are built in a Worker (#552), which loads the WASM from a copy of these bytes.
    build = workerMeshBuild(copy);
  } catch (e) {
    // The page built ahead of the app goes too, as its controls would do nothing (#481).
    flushSync(() => root.render(createElement(App, { toasts, router, failed: e instanceof Error ? e.message : String(e) })));
    document.getElementById("static")?.remove();
    return;
  }

  const host = hasHost();
  const editing = () => router.get().view === "design";

  async function readSaved(id: string): Promise<Design> {
    const { text } = await call<{ text: string }>("readDesign", { designId: id });
    return opened(text);
  }

  function opened(text: string): Design {
    const { design, simplified } = openDesign(text);
    if (simplified) toast("This design was saved by an older version: stepped walls, merges and crossing cuts were removed. Check its layout.", "err");
    return design;
  }

  /** The project a design opened with no id goes into once it's saved (#399): the one Home was filtered to. */
  let newInto: string | null = null;

  /** A design not saved yet has a history entry of its own, at Home's URL, that its first save takes over. */
  let unsavedEntry = false;

  /**
   * Opens `d` in the Editor, at `design/<id>`. A design not saved yet stays at Home's URL, or the
   * design's it replaced, until it's saved (`created`).
   */
  function showEditor(d: Design, id: string | null) {
    newInto = id === null ? home.project() : null;
    const keepUrl = id === null && editing() && host;
    unsavedEntry = id === null && !keepUrl;
    // Shown first, at once: the view fits the design to the size it's shown at.
    flushSync(() => router.go({ view: "design", id }, { keepUrl, push: unsavedEntry }));
    editor.open(d, id);
  }

  async function openSaved(id: string) {
    try {
      const d = await readSaved(id);
      if (editing()) await editor.flush();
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
      if (editing()) await editor.flush();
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
      return id;
    } catch (e) {
      toast(`Duplicate failed: ${(e as Error).message}`, "err");
    }
  }

  async function saveDefaults(defaults: UserDefaults) {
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
  const account = sync && accountState(sync, { nameOf: (id) => home.store.get().designs.find((d) => d.id === id)?.name, toast: (text) => toast(text, "synced") });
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
            if (editing()) void editor.flush().then(() => home.openDevices());
            else home.openDevices();
          },
        }
      : undefined;

  const home = createHome({
    intro: !hasOrca(),
    account: account && accountUi ? { state: account, ui: accountUi, devices } : undefined,
    host,
    router,
    toast,
    list: async () => (host ? call<SavedDesign[]>("listDesigns") : []),
    saveDefaults: (d) => void saveDefaults(d),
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
    },
    async duplicate(id) {
      try {
        await saveCopy(await readSaved(id), id);
      } catch (e) {
        toast(`Duplicate failed: ${(e as Error).message}`, "err");
      }
    },
    async remove(id) {
      try {
        await call("deleteDesign", { designId: id });
        editor.forget(id);
      } catch (e) {
        toast(`Delete failed: ${(e as Error).message}`, "err");
      }
    },
  });

  const editor = createEditor({
    host,
    toast,
    build,
    goHome() {
      router.go({ view: "home" });
    },
    openGuide(name) {
      home.openGuide(EDITOR_HELP, { name, resume: () => router.go({ view: "design", id: editor.currentId() }) });
    },
    openFile: () => void openFile(),
    created(id) {
      if (newInto) void sync?.moveToProject(id, newInto);
      newInto = null;
      // Saved while still shown, with no back or forward on its way: the design's URL takes over.
      const at = router.get();
      if (at.view === "design" && at.id === null && router.settled()) router.go({ view: "design", id }, { replace: unsavedEntry });
      unsavedEntry = false;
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
      home.defaultsLoaded(loadDefaults(await call("getDefaults")));
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  await home.reloadDesigns();
  // A reload at `design/<id>` opens that design again.
  const at = router.get();
  let reopen: Design | null = null;
  if (at.view === "design" && at.id !== null) {
    try {
      reopen = await readSaved(at.id);
    } catch (e) {
      toast(`Could not open design: ${(e as Error).message}`, "err");
      router.go({ view: "home" }, { replace: true });
    }
  }
  flushSync(() => root.render(createElement(App, { toasts, router, home, editor })));
  if (reopen && at.view === "design") editor.open(reopen, at.id);
  document.getElementById("static")?.remove();

  if (sync && account) {
    onDesignsChanged(() => sync.changed());
    sync.on(follow.event);
    sync.on((e) => {
      if (e.type === "status" && e.status === "signed-out") localStorage.removeItem(ACCOUNT);
      if (e.type === "designs-changed") home.designsChanged();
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

  // Back and forward: the Editor saves before it's left, and opens the design it comes back to.
  router.onPop(async (to, from, latest) => {
    if (from.view === "design") {
      if (to.view === "design" && to.id === editor.currentId()) return to;
      await editor.flush();
    }
    // Home lists its designs again as it comes back into view.
    if (to.view !== "design") return to;
    if (to.id === null) return to;
    if (to.id === editor.currentId()) {
      // Back into the design the hidden Editor still holds: Home may have renamed it since (#447).
      let name: string;
      try {
        const { text } = await call<{ text: string }>("readDesign", { designId: to.id });
        name = openDesign(text).design.name;
      } catch (e) {
        // The hosts say "gone" in their own words, so the list decides: still listed is unreadable now,
        // and the Editor keeps what it holds; not listed was deleted elsewhere (a sync pull), and the
        // Editor lets it go, or its next save would bring it back (#482).
        const listed = await call<SavedDesign[]>("listDesigns").then((l) => l.some((d) => d.id === to.id), () => true);
        if (listed) return to;
        editor.forget(to.id);
        toast(`Could not open design: ${(e as Error).message}`, "err");
        void home.reloadDesigns();
        return { view: "home" };
      }
      if (!latest()) return null;
      editor.renamedElsewhere(name);
      return to;
    }
    try {
      const d = await readSaved(to.id);
      if (!latest()) return null;
      newInto = null;
      flushSync(() => router.go(to, { replace: true }));
      editor.open(d, to.id);
      return null;
    } catch (e) {
      toast(`Could not open design: ${(e as Error).message}`, "err");
      // It may be gone (deleted elsewhere): its row goes too.
      void home.reloadDesigns();
      return { view: "home" };
    }
  });
}

main();
