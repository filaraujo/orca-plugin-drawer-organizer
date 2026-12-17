import { afterEach, describe, expect, it, vi } from "vitest";
import { oauthProviders } from "../../src/worker/oauth.js";

const env = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "gs", GITHUB_CLIENT_ID: "h", GITHUB_CLIENT_SECRET: "hs" };
const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

/** Answers the providers' token and user endpoints the way they do. */
function stubProviders(google: object, github: { user: object; emails: object[] }) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.host === "oauth2.googleapis.com")
      return json({ access_token: "t", token_type: "Bearer", id_token: `${b64url({ alg: "none" })}.${b64url(google)}.sig` });
    if (url.host === "github.com") return json({ access_token: "t", token_type: "bearer" });
    if (url.pathname === "/user") return json(github.user);
    if (url.pathname === "/user/emails") return json(github.emails);
    return new Response("not found", { status: 404 });
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("what a provider says about who signed in", () => {
  it("takes the picture from google's id token and github's avatar", async () => {
    stubProviders(
      { sub: "1", email: "ada@example.com", email_verified: true, name: "Ada", picture: "https://lh3.googleusercontent.com/a/ada" },
      { user: { id: 7, login: "ada", avatar_url: "https://avatars.githubusercontent.com/u/7?v=4" }, emails: [{ email: "ada@example.com", primary: true, verified: true }] },
    );
    const p = oauthProviders(env, "https://drawers.exactfit.design");
    expect((await p.google!.identify("code", "verifier")).picture).toBe("https://lh3.googleusercontent.com/a/ada");
    expect((await p.github!.identify("code", "verifier")).picture).toBe("https://avatars.githubusercontent.com/u/7?v=4");
  });

  it("has no picture when the provider gives none", async () => {
    stubProviders(
      { sub: "1", email: "ada@example.com", email_verified: true },
      { user: { id: 7, login: "ada" }, emails: [{ email: "ada@example.com", primary: true, verified: true }] },
    );
    const p = oauthProviders(env, "https://drawers.exactfit.design");
    expect((await p.google!.identify("code", "verifier")).picture).toBeNull();
    expect((await p.github!.identify("code", "verifier")).picture).toBeNull();
  });
});
