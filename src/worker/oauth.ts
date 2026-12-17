import { decodeIdToken, GitHub, Google, MicrosoftEntraId } from "arctic";
import type { Identity, Provider } from "./store.js";

/** One SSO provider: where to send the browser, and who came back. */
export interface OAuthProvider {
  authorizationURL(state: string, codeVerifier: string): URL;
  identify(code: string, codeVerifier: string): Promise<Identity>;
}

/** The Worker's secrets, set with `wrangler secret put`. A provider without both is off. */
export interface OAuthEnv {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  MICROSOFT_CLIENT_ID?: string;
  MICROSOFT_CLIENT_SECRET?: string;
}

/** Microsoft's tenant for personal accounts, whose email is the verified sign-in address. */
const MICROSOFT_CONSUMERS = "9188040d-6c67-4c5b-b112-36a304b66dad";

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function oauthProviders(env: OAuthEnv, origin: string): Partial<Record<Provider, OAuthProvider>> {
  const redirect = (p: Provider) => `${origin}/auth/${p}/callback`;
  const out: Partial<Record<Provider, OAuthProvider>> = {};

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    const google = new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, redirect("google"));
    out.google = {
      authorizationURL: (state, verifier) => google.createAuthorizationURL(state, verifier, ["openid", "email", "profile"]),
      async identify(code, verifier) {
        const claims = decodeIdToken((await google.validateAuthorizationCode(code, verifier)).idToken()) as Record<
          string,
          unknown
        >;
        return {
          provider: "google",
          subject: String(claims.sub),
          email: text(claims.email) ?? "",
          emailVerified: claims.email_verified === true,
          name: text(claims.name),
          picture: text(claims.picture),
        };
      },
    };
  }

  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    const github = new GitHub(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, redirect("github"));
    out.github = {
      authorizationURL: (state) => github.createAuthorizationURL(state, ["read:user", "user:email"]),
      async identify(code) {
        const token = (await github.validateAuthorizationCode(code)).accessToken();
        const get = async (path: string) => {
          const res = await fetch(`https://api.github.com${path}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "drawer-organizer" },
          });
          if (!res.ok) throw new Error(`GitHub ${path}: ${res.status}`);
          return res.json();
        };
        const user = (await get("/user")) as { id: number; name?: string; login?: string; avatar_url?: string };
        const emails = (await get("/user/emails")) as { email: string; primary: boolean; verified: boolean }[];
        const best = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified) ?? emails.find((e) => e.primary);
        return {
          provider: "github",
          subject: String(user.id),
          email: best?.email ?? "",
          emailVerified: !!best?.verified,
          name: text(user.name) ?? text(user.login),
          picture: text(user.avatar_url),
        };
      },
    };
  }

  if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
    const ms = new MicrosoftEntraId("common", env.MICROSOFT_CLIENT_ID, env.MICROSOFT_CLIENT_SECRET, redirect("microsoft"));
    out.microsoft = {
      authorizationURL: (state, verifier) => ms.createAuthorizationURL(state, verifier, ["openid", "email", "profile"]),
      async identify(code, verifier) {
        const claims = decodeIdToken((await ms.validateAuthorizationCode(code, verifier)).idToken()) as Record<
          string,
          unknown
        >;
        return {
          provider: "microsoft",
          subject: String(claims.sub),
          email: text(claims.email) ?? "",
          emailVerified: !!text(claims.email) && (claims.tid === MICROSOFT_CONSUMERS || claims.xms_edov === true),
          name: text(claims.name),
          // Microsoft's picture is behind Graph with a token, not an address the page can load.
          picture: null,
        };
      },
    };
  }

  return out;
}
