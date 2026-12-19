// A component imports its CSS for the bundle (#424); Vite adds it to the page.
declare module "*.css";

// `?raw` imports a file as text (Vite, in every build and in Vitest).
declare module "*?raw" {
  const text: string;
  export default text;
}
