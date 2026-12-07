// The entire "user system": an encrypted httpOnly cookie holding the GitHub
// user identity, user access token + refresh token, app installation id, and
// the connected workspace repo. No database — the user's GitHub repo is state.
// Plan: docs/plans/icm-workspace-plan/02-auth.md

// Server-only module — never import from client components.

import { cookies } from "next/headers";
import { EncryptJWT, SignJWT, jwtDecrypt, jwtVerify } from "jose";

export const SESSION_COOKIE = "session";
/** Short-lived cookie carrying { state, verifier, next } through the OAuth bounce. */
export const OAUTH_STATE_COOKIE = "oauth_state";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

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
  user: SessionUser;
  userToken: string;
  /** Epoch seconds at which `userToken` expires (GitHub: 8h after issue). */
  userTokenExpiresAt: number;
  refreshToken: string;
  installationId?: number;
  repo?: SessionRepo;
  /** AI provider choice (12/13). Presence activates the provider — resolution
   *  order (openrouterKey → byokKey → gateway free tier) lives in lib/llm.ts.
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

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. See docs/plans/icm-workspace-plan/01-setup.md.`,
    );
  }
  return value;
}

function sessionKey(): Uint8Array {
  const secret = requireEnv("SESSION_SECRET"); // 32-byte hex (openssl rand -hex 32)
  return new Uint8Array(Buffer.from(secret, "hex"));
}

async function encryptSession(data: Session): Promise<string> {
  return new EncryptJWT({ ...data })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .encrypt(sessionKey());
}

/** Server-only. Returns the decrypted session, or null if absent/invalid/expired. */
export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const { payload } = await jwtDecrypt(raw, sessionKey());
    const { iat: _iat, exp: _exp, ...data } = payload;
    return data as unknown as Session;
  } catch {
    return null;
  }
}

/** Encrypt and persist the session cookie. Only callable where cookies can be
 *  set (Route Handlers / Server Functions) — not during Server Component render. */
export async function setSession(data: Session): Promise<void> {
  const jwt = await encryptSession(data);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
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

/**
 * Merge fresh auth fields into the existing session. Same GitHub login →
 * preserve everything else (`repo`, BYOK keys, model choice). Different login
 * (account switch) or no existing session → fresh object: never carry one
 * account's workspace or keys into another account's session.
 */
export function mergeAuthSession(
  existing: Session | null,
  auth: AuthSessionFields,
): Session {
  if (!existing || existing.user.login !== auth.user.login) {
    return { ...auth };
  }
  const merged: Session = { ...existing, ...auth };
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

const OAUTH_STATE_MAX_AGE_S = 60 * 30; // 30 min — matches the cookie maxAge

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

export async function sealOAuthState(data: OAuthStatePayload): Promise<string> {
  return new SignJWT({ ...data })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_STATE_MAX_AGE_S}s`)
    .sign(sessionKey());
}

/** Returns the verified payload, or null if absent/invalid/expired. */
export async function unsealOAuthState(
  raw: string,
): Promise<OAuthStatePayload | null> {
  try {
    const { payload } = await jwtVerify(raw, sessionKey());
    const { state, verifier, next } = payload;
    if (
      typeof state !== "string" ||
      typeof verifier !== "string" ||
      typeof next !== "string"
    ) {
      return null;
    }
    return { state, verifier, next };
  } catch {
    return null;
  }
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

export const AUTH_NEXT_COOKIE = "auth_next";
export const AUTH_NEXT_MAX_AGE = 60 * 10; // 10 min — one install round-trip

export async function sealAuthNext(next: string): Promise<string> {
  return new SignJWT({ next })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${AUTH_NEXT_MAX_AGE}s`)
    .sign(sessionKey());
}

/** Returns the verified `next`, or null if absent/invalid/expired. Callers
 *  must still run it through sanitizeNext (defense in depth). */
export async function unsealAuthNext(raw: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(raw, sessionKey());
    return typeof payload.next === "string" ? payload.next : null;
  } catch {
    return null;
  }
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

  const now = Math.floor(Date.now() / 1000);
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
  });
  const data = (await res.json()) as RefreshResponse;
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
