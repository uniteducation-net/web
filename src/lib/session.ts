// Who is signed in: an encrypted httpOnly cookie holding the GitHub identity,
// the user access + refresh token, the app installation id and the connected
// workspace repo. The teacher's repo is the state; the server only keeps a
// list of live session ids per login (SessionRegistry), so that a session can
// be ended for good. A session ends 30 days after signing in at the latest.

// Server-only module — never import from client components.

import { exports } from "cloudflare:workers";
import { cookies } from "next/headers";
import { EncryptJWT, jwtDecrypt } from "jose";
import { euObject } from "./eu-object";
import {
  pseudonym,
  requireEnv,
  secretKey,
  signToken,
  verifyToken,
} from "./server-key";

/** `__Host-`: only this exact host can set or read it, over https only. */
export const SESSION_COOKIE = "__Host-session";
/** Short-lived cookie carrying { state, verifier, next } through the OAuth bounce. */
export const OAUTH_STATE_COOKIE = "__Host-oauth-state";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** What every cookie of ours has in common. */
export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

/** Left in browsers by the site before December 2026. They run out by January
 *  2027 and aren't read any more; signing out removes them earlier. */
const FORMER_COOKIES = ["session", "oauth_state", "auth_next", "fu"];

/** Browsers only accept the removal of a `__Host-` cookie with the same
 *  attributes it was set with. */
export const EXPIRED_COOKIE = { ...COOKIE_OPTIONS, maxAge: 0 } as const;

export type SessionUser = {
  login: string;
  name: string | null;
  avatarUrl: string;
};

export type SessionRepo = {
  owner: string;
  name: string;
};

/** BYOK providers supported in Settings (12 step 2); factories land in 13. */
export type ByokProvider = "openai" | "anthropic" | "google";

export type Session = {
  /** Listed in the SessionRegistry while the session is live. */
  sid: string;
  /** Epoch seconds of the last sign-in; the session ends 30 days later. */
  signedInAt: number;
  user: SessionUser;
  userToken: string;
  /** Epoch seconds at which `userToken` expires (GitHub: 8h after issue). */
  userTokenExpiresAt: number;
  refreshToken: string;
  installationId?: number;
  repo?: SessionRepo;
  /** AI provider choice (12/13). Presence activates the provider — resolution
   *  order (openrouterKey → byokKey → free tier) lives in lib/llm.ts.
   *  Keys live ONLY in this encrypted cookie; never logged, never returned to
   *  the client beyond the last 4 characters. */
  byokProvider?: ByokProvider;
  byokKey?: string;
  openrouterKey?: string;
  /** Model choice from the Settings picker (13 step 3) — validated against
   *  the curated list for the active provider in lib/llm.ts; anything else
   *  falls back to that provider's cheapest default. */
  model?: string;
};

async function registryOf(login: string) {
  const name = await pseudonym(`sessions:${login.toLowerCase()}`);
  return euObject(exports.SessionRegistry, name);
}

/** The session, or null when there is none or it has ended. */
export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  let session: Session;
  try {
    const { payload } = await jwtDecrypt(raw, secretKey());
    const { iat: _iat, exp: _exp, ...data } = payload;
    session = data as unknown as Session;
  } catch {
    return null;
  }
  if (!session.sid || !session.user?.login) return null;
  const registry = await registryOf(session.user.login);
  return (await registry.isLive(session.sid)) ? session : null;
}

/** Whether this browser still holds a session that ended, or one from the site
 *  before the move, which nothing here can read. */
export async function wasSignedIn(): Promise<boolean> {
  const jar = await cookies();
  return jar.has(SESSION_COOKIE) || jar.has("session");
}

/** Encrypt and store the session cookie. Its end stays where signing in put
 *  it. A session that was ended while this request ran stays ended. Only
 *  callable where cookies can be set (Route Handlers), not while a Server
 *  Component renders. */
export async function setSession(data: Session): Promise<void> {
  const registry = await registryOf(data.user.login);
  if (!(await registry.isLive(data.sid))) return;
  const expires = data.signedInAt + SESSION_MAX_AGE;
  const jwt = await new EncryptJWT({ ...data })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(expires)
    .encrypt(secretKey());
  (await cookies()).set(SESSION_COOKIE, jwt, {
    ...COOKIE_OPTIONS,
    maxAge: Math.max(0, expires - nowSeconds()),
  });
}

/** Sign in: merge the fresh GitHub identity into the existing session (or
 *  start a new one) and list it as live for another 30 days. */
export async function signIn(auth: AuthSessionFields): Promise<void> {
  const existing = await getSession();
  const merged = mergeAuthSession(existing, auth);
  if (existing && existing.user.login !== auth.user.login) {
    // Another account in the same browser: the first session ends here.
    await (await registryOf(existing.user.login)).close(existing.sid);
  }
  const session: Session = {
    ...merged,
    sid: merged.sid ?? crypto.randomUUID(),
    signedInAt: nowSeconds(),
  };
  const registry = await registryOf(session.user.login);
  await registry.open(session.sid, session.signedInAt + SESSION_MAX_AGE);
  await setSession(session);
}

/** Sign out: ends the session on the server, then removes the cookie.
 *  `everywhere` also ends this person's sessions on other devices. */
export async function signOut({ everywhere = false } = {}): Promise<void> {
  const session = await getSession();
  if (session) {
    const registry = await registryOf(session.user.login);
    await (everywhere ? registry.closeAll() : registry.close(session.sid));
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", EXPIRED_COOKIE);
  for (const name of FORMER_COOKIES) jar.set(name, "", EXPIRED_COOKIE);
}

/** Signing in needs the GitHub App's five values on the Worker. */
export function isSignInConfigured(): boolean {
  return [
    "GITHUB_APP_ID",
    "GITHUB_APP_SLUG",
    "GITHUB_APP_PRIVATE_KEY",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
  ].every((name) => Boolean(process.env[name]?.trim()));
}

// ---------------------------------------------------------------------------
// Session merge on (re)authorization. The OAuth callback runs on EVERY connect
// leg — the popup flow can hit it twice (user-initiated, then GitHub-initiated
// post-install) — and must never wholesale-replace the session: a leg
// completing after the create route persisted `repo` would clobber it, leaving
// the workspace shell rendering while every repo API 409s (no_workspace).
// ---------------------------------------------------------------------------

/** The fields a (re)authorization is authoritative for. */
export type AuthSessionFields = {
  user: SessionUser;
  userToken: string;
  userTokenExpiresAt: number;
  refreshToken: string;
  installationId?: number;
};

type MergedSession = Omit<Session, "sid" | "signedInAt"> &
  Partial<Pick<Session, "sid" | "signedInAt">>;

/**
 * Merge fresh auth fields into the existing session. Same GitHub login →
 * preserve everything else (`repo`, BYOK keys, model choice). Different login
 * (account switch) or no existing session → fresh object: never carry one
 * account's workspace or keys into another account's session.
 */
export function mergeAuthSession(
  existing: Session | null,
  auth: AuthSessionFields,
): MergedSession {
  if (!existing || existing.user.login !== auth.user.login) {
    return { ...auth };
  }
  const merged: MergedSession = { ...existing, ...auth };
  if (!auth.installationId) {
    // No personal installation found this leg — a real uninstall must not
    // leave a stale id behind. `repo` is kept: the workspace still exists
    // and rebinds on reinstall.
    delete merged.installationId;
  }
  return merged;
}

// ---------------------------------------------------------------------------
// OAuth bounce state. The short-lived `oauth_state` cookie carries
// { state, verifier, next } through the GitHub authorize redirect. It is
// SIGNED (HS256, same SESSION_SECRET) so a planted cookie — cookie tossing
// from a sibling subdomain, say — fails verification instead of passing a
// forged state/verifier/next into the callback.
// ---------------------------------------------------------------------------

export type OAuthStatePayload = {
  state: string;
  verifier: string;
  next: string;
};

// 30 min: signing up for GitHub and confirming the email takes a while.
export const OAUTH_STATE_MAX_AGE = 60 * 30;

/** Only allow same-site paths — never an open redirect. Applied when the
 *  flow starts AND again in the callback (defense in depth). Resolved with
 *  the same WHATWG parser the redirect uses: it reads `\` as `/` and drops
 *  tabs/newlines, so "/\evil.com" or "/\t/evil.com" would otherwise become
 *  "//evil.com" — another host. Anything that leaves the origin is refused. */
export function sanitizeNext(next: string | null | undefined): string {
  const fallback = "/workspace";
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  try {
    const base = "https://next.invalid";
    const url = new URL(next, base);
    if (url.origin !== base) return fallback;
    // Dot segments normalise away ("/.//evil.com" → "//evil.com"), which
    // would be protocol-relative again where the caller resolves it.
    const path = `${url.pathname}${url.search}${url.hash}`;
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}

export function sealOAuthState(data: OAuthStatePayload): Promise<string> {
  return signToken("oauth-state", { ...data }, OAUTH_STATE_MAX_AGE);
}

/** Returns the verified payload, or null if absent/invalid/expired. */
export async function unsealOAuthState(
  raw: string,
): Promise<OAuthStatePayload | null> {
  const payload = await verifyToken("oauth-state", raw);
  if (!payload) return null;
  const { state, verifier, next } = payload;
  return typeof state === "string" &&
    typeof verifier === "string" &&
    typeof next === "string"
    ? { state, verifier, next }
    : null;
}

// ---------------------------------------------------------------------------
// Post-install destination. When the OAuth callback must bounce the user to
// GitHub's install screen, GitHub's Setup-URL redirect does NOT round-trip
// our query params — so the callback stashes `next` in this short-lived
// SIGNED cookie (same HS256 posture as oauth_state: a planted cookie fails
// verification) and /installed consumes it. This is what lets the popup
// connect flow (lib/auth-popup.ts) end on the auto-close page even when an
// install happens mid-flow.
// ---------------------------------------------------------------------------

export const AUTH_NEXT_COOKIE = "__Host-auth-next";
export const AUTH_NEXT_MAX_AGE = 60 * 10; // 10 min — one install round-trip

export function sealAuthNext(next: string): Promise<string> {
  return signToken("auth-next", { next }, AUTH_NEXT_MAX_AGE);
}

/** Returns the verified `next`, or null if absent/invalid/expired. Callers
 *  must still run it through sanitizeNext (defense in depth). */
export async function unsealAuthNext(raw: string): Promise<string | null> {
  const payload = await verifyToken("auth-next", raw);
  return typeof payload?.next === "string" ? payload.next : null;
}

type RefreshResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
};

/**
 * Returns a valid GitHub user access token, rotating it via the refresh token
 * when it is expired (or within 60s of expiry). GitHub rotates BOTH tokens on
 * refresh — the old refresh token dies on use — so both are persisted before
 * returning. Returns null when the session is gone or the refresh token itself
 * has expired (6 months) → treat as logged out, the user must re-authenticate.
 */
export async function getValidUserToken(): Promise<string | null> {
  const session = await getSession();
  if (!session) return null;

  const now = nowSeconds();
  if (session.userTokenExpiresAt - now > 60) return session.userToken;

  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: requireEnv("GITHUB_CLIENT_ID"),
      client_secret: requireEnv("GITHUB_CLIENT_SECRET"),
      grant_type: "refresh_token",
      refresh_token: session.refreshToken,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as RefreshResponse;
  if (res.status >= 500) throw new Error(`GitHub token refresh: ${res.status}`);
  if (!res.ok || !data.access_token || !data.refresh_token) {
    // Refresh token expired or revoked — treat as logged out.
    return null;
  }

  const rotated: Session = {
    ...session,
    userToken: data.access_token,
    userTokenExpiresAt: now + (data.expires_in ?? 28800),
    refreshToken: data.refresh_token,
  };
  await setSession(rotated);
  return data.access_token;
}
