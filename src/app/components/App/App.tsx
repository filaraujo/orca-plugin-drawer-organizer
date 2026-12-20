import { AppContext, EditorContext, HomeContext, useApp } from "../../contexts.js";
import type { Editor } from "../../editor.js";
import type { Home } from "../../home.js";
import { useRoute, type Router } from "../../router.js";
import { ToastsView, type ToastStack } from "../../toasts.js";
import { EditorPage } from "../EditorPage/EditorPage.js";
import { HomeScreen } from "../Home/Home.js";
import { StartFailed } from "./StartFailed.js";

/**
 * The app, on its one React root (#397): the router's route shows Home (Designs, the guide or
 * Settings) or the Editor; the other stays mounted, hidden. It gives the router and toasts, Home
 * and the Editor to the components under it as contexts (#437). `home` and `editor` are missing
 * until the app has started, while only the toasts show; `failed` says why it couldn't start (#481).
 */
export function App({ toasts, router, home, editor, failed }: { toasts: ToastStack; router: Router; home?: Home; editor?: Editor; failed?: string }) {
  return (
    <AppContext value={{ router, toast: toasts.toast }}>
      {failed !== undefined && <StartFailed reason={failed} />}
      {home && editor && (
        <HomeContext value={home}>
          <EditorContext value={editor}>
            <Pages />
          </EditorContext>
        </HomeContext>
      )}
      <ToastsView stack={toasts} />
    </AppContext>
  );
}

function Pages() {
  const { route } = useRoute(useApp().router);
  const editing = route.view === "design";
  return (
    <>
      <HomeScreen hidden={editing} />
      <EditorPage hidden={!editing} />
    </>
  );
}
