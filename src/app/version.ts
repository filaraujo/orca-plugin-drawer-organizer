// The plugin's version: package.json's, put in at build time (esbuild and vitest `define`).
declare const __APP_VERSION__: string;

export const APP_VERSION: string = __APP_VERSION__;
