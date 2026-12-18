import type { Plugin } from "esbuild";

export function compileReact(path: string): Promise<string>;
export const reactCompiler: Plugin;
