import type { Editor } from "../../editor.js";
import type { Home } from "../../home.js";
import { useRoute } from "../../router.js";
import { ToastsView, type ToastStack } from "../../toasts.js";
import { EditorPage } from "../EditorPage/EditorPage.js";
import { HomeScreen } from "../Home/Home.js";

/**
 * The app, on its one React root (#397): the router's route shows Home (Designs, the guide or
 * Settings) or the Editor; the other stays mounted, hidden. `home` and `editor` are missing until
 * the app has started, while only the toasts show.
 */
export function App({ toasts, home, editor }: { toasts: ToastStack; home?: Home; editor?: Editor }) {
  return (
    <>
      {home && editor && <Pages home={home} editor={editor} />}
      <ToastsView stack={toasts} />
    </>
  );
}

function Pages({ home, editor }: { home: Home; editor: Editor }) {
  const { route } = useRoute(home.router);
  const editing = route.view === "design";
  return (
    <>
      <HomeScreen home={home} hidden={editing} />
      <EditorPage editor={editor} hidden={!editing} />
    </>
  );
}
