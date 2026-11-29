/**
 * Browser half of "Continue with Lunemo": OAuth 2.0 authorization code + PKCE (S256).
 * Spec: lunemo-chat/docs/login-with-lunemo.md
 * The verifier never leaves this tab; only its digest travels.
 */
const VERIFIER_KEY = "casinosim.lunemo.verifier";
const STATE_KEY = "casinosim.lunemo.state";

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomValue(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export function redirectUri(): string {
  return `${location.origin}${location.pathname}`;
}

export function authorizeUrl(opts: {
  issuer: string;
  clientId: string;
  state: string;
  challenge: string;
}): string {
  const url = new URL(`${opts.issuer.replace(/\/+$/, "")}/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: opts.clientId,
    redirect_uri: redirectUri(),
    scope: "openid profile",
    state: opts.state,
    code_challenge: opts.challenge,
    code_challenge_method: "S256"
  }).toString();
  return url.toString();
}

export async function startLunemoSignIn(issuer: string, clientId: string): Promise<void> {
  const verifier = randomValue(48);
  const state = randomValue(24);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  location.assign(authorizeUrl({ issuer, clientId, state, challenge: await codeChallenge(verifier) }));
}

export type LunemoCallback =
  | { kind: "code"; code: string; verifier: string }
  | { kind: "error"; message: string }
  | null;

// The callback is cached so a caller that reads it before config has loaded
// does not consume it: the next call still sees the same code/error.
let cached: LunemoCallback | undefined;

/** Reads the callback query once, clears it from the address bar and returns it. */
export function readLunemoCallback(): LunemoCallback {
  if (cached !== undefined) return cached;
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  const error = params.get("error");
  if (!code && !error) return (cached = null);

  const expected = sessionStorage.getItem(STATE_KEY) ?? "";
  const verifier = sessionStorage.getItem(VERIFIER_KEY) ?? "";
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  history.replaceState({}, "", redirectUri());

  if (error) {
    return (cached = {
      kind: "error",
      message:
        error === "access_denied"
          ? "Lunemo sign-in was cancelled."
          : params.get("error_description") || "Lunemo could not complete that sign-in."
    });
  }
  if (!verifier)
    return (cached = { kind: "error", message: "Start “Continue with Lunemo” again from this page." });
  const returned = params.get("state") ?? "";
  if (!expected || returned !== expected) {
    return (cached = { kind: "error", message: "That Lunemo sign-in did not match this tab. Try again." });
  }
  return (cached = { kind: "code", code: code as string, verifier });
}
