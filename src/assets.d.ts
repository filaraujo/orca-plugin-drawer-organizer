// A component imports its CSS for the bundle (#424); Vite adds it to the page.
declare module "*.css";

// `?raw` imports a file as text (Vite, in every build and in Vitest).
declare module "*?raw" {
  const text: string;
  export default text;
}

// `?worker&inline` bundles a Web Worker into the script that imports it (Vite), so the app stays one script.
declare module "*?worker&inline" {
  const BuiltWorker: new () => Worker;
  export default BuiltWorker;
}
