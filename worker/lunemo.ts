/**
 * Server half of "Continue with Lunemo" — OAuth 2.0 authorization code + PKCE (S256).
 * Spec: lunemo-chat/docs/login-with-lunemo.md. Tokens never reach the browser.
 */
import type { Env } from "./types.js";

const DEFAULT_ISSUER = "https://lunemo.vercel.app";
const DEFAULT_CLIENT_ID = "casinosim";
const TIMEOUT_MS = 12_000;

export type LunemoSettings = { enabled: boolean; issuer: string; clientId: string };

export function lunemoSettings(env: Env): LunemoSettings {
  const issuer = (env.LUNEMO_ISSUER || DEFAULT_ISSUER).trim().replace(/\/+$/, "");
  const clientId = (env.LUNEMO_CLIENT_ID || DEFAULT_CLIENT_ID).trim();
  return { enabled: Boolean(issuer && clientId), issuer, clientId };
}

export type LunemoProfile = {
  sub: string;
  preferred_username?: string | null;
  name?: string | null;
  picture?: string | null;
};

function timeout(): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(TIMEOUT_MS);
  } catch {
    return undefined;
  }
}

function safeRedirect(uri: string): boolean {
  if (!uri || uri.length > 300) return false;
  try {
    const u = new URL(uri);
    return (u.protocol === "https:" || u.protocol === "http:") && u.pathname === "/" && !u.search && !u.hash;
  } catch {
    return false;
  }
}

export async function exchangeLunemoCode(
  env: Env,
  code: string,
  verifier: string,
  redirectUri: string
): Promise<{ profile: LunemoProfile } | { error: string }> {
  const { issuer, clientId } = lunemoSettings(env);
  if (!code || code.length > 512) return { error: "Lunemo did not return a sign-in code." };
  if (!verifier || verifier.length < 43 || verifier.length > 128)
    return { error: "This Lunemo sign-in expired. Try again." };
  if (!safeRedirect(redirectUri)) return { error: "That redirect address is not allowed." };

  try {
    const tokenRes = await fetch(`${issuer}/api/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        code_verifier: verifier
      }),
      signal: timeout()
    });
    if (!tokenRes.ok) return { error: "Lunemo rejected that sign-in. Please try again." };
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens?.access_token) return { error: "Lunemo did not return an access token." };

    const profileRes = await fetch(`${issuer}/api/oauth/userinfo`, {
      headers: { authorization: `Bearer ${tokens.access_token}` },
      signal: timeout()
    });
    if (!profileRes.ok) return { error: "Lunemo did not return a profile for that account." };
    const profile = (await profileRes.json()) as LunemoProfile;
    if (!profile || typeof profile.sub !== "string" || !profile.sub)
      return { error: "Lunemo did not return an account id." };
    return {
      profile: {
        sub: profile.sub,
        preferred_username: typeof profile.preferred_username === "string" ? profile.preferred_username : null,
        name: typeof profile.name === "string" ? profile.name : null,
        picture: typeof profile.picture === "string" ? profile.picture : null
      }
    };
  } catch (e) {
    console.error("lunemo exchange failed", e);
    return { error: "Could not reach Lunemo. Try again in a moment." };
  }
}
