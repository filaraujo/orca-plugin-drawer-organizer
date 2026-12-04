// The URL the plugin's Python shim loads the app from (scripts/build.mjs): the
// hosted app (deploy.yml), always the latest deploy. Override per build with
// `--app-url` / APP_URL, per run with the DRAWER_INSERT_APP_URL environment variable.
export const DEFAULT_APP_URL = "https://drawer-organizer.exactfit-6e6.workers.dev/";
