import { handleAuth } from "./auth.js";
import { oauthProviders, type OAuthEnv } from "./oauth.js";
import type { D1Database } from "./store.js";

export interface Env extends OAuthEnv {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const providers = oauthProviders(env, new URL(request.url).origin);
    return (await handleAuth(request, { db: env.DB, providers })) ?? env.ASSETS.fetch(request);
  },
};
