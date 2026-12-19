// A component imports its CSS for the bundle (#424); esbuild and Vite add it to the page.
declare module "*.css";

// `?raw` imports a file as text: Vite and Vitest do it themselves, scripts/build-web.mjs with its `raw` plugin.
declare module "*?raw" {
  const text: string;
  export default text;
}
