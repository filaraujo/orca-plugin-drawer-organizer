import babelParser from "@babel/eslint-parser";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";

// Only the React rules (ADR 0031): the hooks rules and the React Compiler's, over the app's code and the React stories.
// Babel parses the TSX, since typescript-eslint doesn't run on TypeScript 7.
export default defineConfig([
  {
    files: ["src/app/**/*.{ts,tsx}", "stories/views/**/*.tsx"],
    languageOptions: {
      parser: babelParser,
      parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ["jsx", "typescript"] } } },
    },
    extends: [reactHooks.configs.flat.recommended],
  },
]);
