import { handleAuth } from "./auth.js";
import { handleDesigns, purgeTombstones } from "./designs.js";
import { handleProjects } from "./projects.js";
import { oauthProviders, type OAuthEnv } from "./oauth.js";
import type { D1Database } from "./store.js";

export interface Env extends OAuthEnv {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const providers = oauthProviders(env, new URL(request.url).origin);
    const deps = { db: env.DB, providers };
    return (await handleAuth(request, deps)) ?? (await handleDesigns(request, deps)) ?? (await handleProjects(request, deps)) ?? env.ASSETS.fetch(request);
  },
  /** The daily cron in `wrangler.jsonc`. */
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    await purgeTombstones(env.DB, Date.now());
  },
};
