import { readFileSync } from "node:fs";
import { transformAsync } from "@babel/core";

/** Runs the React Compiler (a Babel plugin, ADR 0031) over one TSX file, keeping the TSX for esbuild to compile. */
export async function compileReact(path) {
  const result = await transformAsync(readFileSync(path, "utf8"), {
    filename: path,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["jsx", "typescript"] },
    plugins: ["babel-plugin-react-compiler"],
  });
  return result?.code ?? "";
}

/** The esbuild plugin: every `src/app/**\/*.tsx` goes through the compiler, so components need no memo or useCallback. */
export const reactCompiler = {
  name: "react-compiler",
  setup(build) {
    build.onLoad({ filter: /[\\/]src[\\/]app[\\/].*\.tsx$/ }, async ({ path }) => ({ contents: await compileReact(path), loader: "tsx" }));
  },
};
