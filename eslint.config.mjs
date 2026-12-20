import babelParser from "@babel/eslint-parser";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";

// The React rules (ADR 0031), the hooks rules and the React Compiler's, and jsx-a11y's recommended rules (#541),
// over the app's code and the React stories. A disable in the code says why the rule doesn't fit there.
// Babel parses the TSX, since typescript-eslint doesn't run on TypeScript 7.
export default defineConfig([
  {
    files: ["src/app/**/*.{ts,tsx}", "stories/views/**/*.tsx"],
    languageOptions: {
      parser: babelParser,
      parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ["jsx", "typescript"] } } },
    },
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
  },
]);
