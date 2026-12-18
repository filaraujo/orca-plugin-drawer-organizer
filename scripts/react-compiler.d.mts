import type { Plugin } from "esbuild";

export function compileReact(source: string, filename: string): Promise<string>;
export const reactCompiler: Plugin;
