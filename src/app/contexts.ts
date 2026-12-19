import { createContext, useContext } from "react";
import type { Editor } from "./editor.js";
import type { Home } from "./home.js";
import type { Router } from "./router.js";

/** What the whole app shares (#437): the router, and `toast` for the stack at the bottom of the window. */
export interface AppShared {
  router: Router;
  toast(text: string, kind?: "ok" | "err"): void;
}

/** The app's router and toasts, given by `App`. */
export const AppContext = createContext<AppShared | null>(null);
/** Home's designs, defaults and account, given by `App` around `HomeScreen`. */
export const HomeContext = createContext<Home | null>(null);
/** The open Editor, given by `App` around `EditorPage`; stories give one of their own. */
export const EditorContext = createContext<Editor | null>(null);

function used<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`${name} is read outside its provider`);
  return value;
}

export const useApp = () => used(useContext(AppContext), "AppContext");
export const useHome = () => used(useContext(HomeContext), "HomeContext");
export const useEditor = () => used(useContext(EditorContext), "EditorContext");

