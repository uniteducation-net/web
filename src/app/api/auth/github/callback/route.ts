// Step 2 of the GitHub App auth chain: OAuth callback.
// Verifies `state`, exchanges the code (with PKCE verifier) for a user access
// token + refresh token, fetches the user's identity and installations, writes
// the encrypted session cookie, then either continues to `next` (app already
// installed) or bounces the user to the app's install screen. Plan: 02-auth.md
// step 3. IMPORTANT: no repo is created here — that happens in 07.

import { NextRequest, NextResponse } from "next/server";
import { connectProblem } from "@/lib/auth-redirect";
import {
  getTokenOwner,
  getUserInstallations,
  isPersonalInstallation,
} from "@/lib/github";
import { signInOrigin } from "@/lib/host";
import { requireEnv } from "@/lib/server-key";
import {
  AUTH_NEXT_COOKIE,
  AUTH_NEXT_MAX_AGE,
  COOKIE_OPTIONS,
  EXPIRED_COOKIE,
  OAUTH_STATE_COOKIE,
  getSession,
  isSignInConfigured,
  sanitizeNext,
  sealAuthNext,
  signIn,
  unsealAuthNext,
  unsealOAuthState,
} from "@/lib/session";

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
};

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  if (!code) {
    const denied = searchParams.get("error") === "access_denied";
    return connectProblem(request, denied ? "cancelled" : "failed");
  }

  // Two callback shapes (02-auth):
  // - User-initiated: code + state — state verified against the sealed
  //   cookie, the exchange uses its PKCE verifier, `next` restored from it.
  // - GitHub-initiated (install / permission update with "Request user
  //   authorization during installation" enabled): code + installation_id +
  //   setup_action, NO state — GitHub started the flow, so there is no cookie
  //   to verify against and no PKCE challenge was sent. Rejecting these
  //   strands the user right after they approve permissions on GitHub — the
  //   fresh code carrying the upgraded token gets discarded (99 #11).
  let verifier: string | undefined;
  let next = "/workspace";
  if (state) {
    const rawState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
    if (!rawState) return connectProblem(request, "expired");
    // The cookie is signed (02 step 2) — a forged or expired one never parses.
    const oauthState = await unsealOAuthState(rawState);
    if (!oauthState) return connectProblem(request, "expired");
    if (oauthState.state !== state) return connectProblem(request, "expired");
    verifier = oauthState.verifier;
    next = oauthState.next;
  } else if (
    !searchParams.get("installation_id") &&
    !searchParams.get("setup_action")
  ) {
    return connectProblem(request, "failed");
  }

  if (!isSignInConfigured()) return connectProblem(request, "not-configured");
  const origin = signInOrigin(request);
  if (!origin) return connectProblem(request, "not-configured");

  // Exchange the code for a user access token + refresh token.
  let token: TokenResponse;
  try {
    const response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: requireEnv("GITHUB_CLIENT_ID"),
        client_secret: requireEnv("GITHUB_CLIENT_SECRET"),
        code,
        // Only the user-initiated flow sent a PKCE challenge — GitHub-initiated
        // callbacks exchange without a verifier.
        ...(verifier ? { code_verifier: verifier } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    token = (await response.json()) as TokenResponse;
  } catch {
    return connectProblem(request, "failed");
  }
  // GitHub answers a refused code with 200 and an `error` field.
  if (!token.access_token || !token.refresh_token) {
    console.error("sign-in: GitHub refused the code:", token.error);
    return connectProblem(request, "failed");
  }

  // Identify the user.
  const githubUser = await getTokenOwner(token.access_token).catch(() => null);
  if (!githubUser) return connectProblem(request, "failed");

  if (!state) {
    // GitHub-initiated leg (no state, no PKCE): the code is not bound to this
    // browser, so it could be an attacker's own code planted via a link
    // (login CSRF — the victim would end up working in the attacker's repo).
    // It may only refresh tokens for the account this browser is ALREADY
    // signed in as (the permission-update leg, 99 #11, and the post-install
    // leg of the popup flow). Anything else restarts the state + PKCE flow,
    // which GitHub auto-approves for an already-authorized user; the signed
    // auth_next cookie is left in place so a popup still ends on its
    // auto-close page.
    const existing = await getSession();
    if (!existing || existing.user.login !== githubUser.login) {
      const rawAuthNext = request.cookies.get(AUTH_NEXT_COOKIE)?.value;
      const sealedNext = rawAuthNext ? await unsealAuthNext(rawAuthNext) : null;
      const restart = new URL("/api/auth/github", origin);
      restart.searchParams.set("next", sanitizeNext(sealedNext));
      return NextResponse.redirect(restart);
    }
  }

  // Is the app already installed on the user's personal account?
  const installations = await getUserInstallations(token.access_token).catch(
    () => null,
  );
  // Unknown is not "none": sending someone who has the app to the install
  // screen would only confuse.
  if (!installations) return connectProblem(request, "failed");
  const installationId = installations.find((installation) =>
    isPersonalInstallation(installation, githubUser.login),
  )?.id;

  const now = Math.floor(Date.now() / 1000);
  // Merges into an existing session (lib/session.ts#mergeAuthSession): this
  // route runs on every connect leg, and a wholesale write would drop the repo
  // or keys a concurrent request just stored.
  await signIn({
    user: {
      login: githubUser.login,
      name: githubUser.name,
      avatarUrl: githubUser.avatar_url,
    },
    userToken: token.access_token,
    userTokenExpiresAt: now + (token.expires_in ?? 28800),
    refreshToken: token.refresh_token,
    ...(installationId ? { installationId } : {}),
  });

  let destination: URL;
  if (installationId) {
    // Already installed → continue where the flow started. The stashed
    // auth_next (set by the not-installed branch of an earlier leg) wins over
    // the state `next`: it carries the popup flow's auto-close page, so the
    // post-install leg — GitHub-initiated, no state, when the registration
    // has OAuth-during-install on and no Setup URL — still lands on
    // /workspace/auth-complete and the small window closes itself instead of
    // loading the full app inside the popup. Re-sanitized (defense in depth).
    const rawAuthNext = request.cookies.get(AUTH_NEXT_COOKIE)?.value;
    const sealedNext = rawAuthNext ? await unsealAuthNext(rawAuthNext) : null;
    destination = new URL(sanitizeNext(sealedNext ?? next), origin);
  } else {
    // Not installed → one click on GitHub's install screen (personal
    // account, "All repositories" pre-selected). GitHub then bounces to
    // the app's Setup URL = /api/auth/github/installed (when configured) or
    // back here GitHub-initiated.
    destination = new URL(`https://github.com/apps/${requireEnv("GITHUB_APP_SLUG")}/installations/new`);
  }

  const response = NextResponse.redirect(destination);
  response.cookies.set(OAUTH_STATE_COOKIE, "", EXPIRED_COOKIE);
  if (installationId) {
    response.cookies.set(AUTH_NEXT_COOKIE, "", EXPIRED_COOKIE); // consumed above (or stale)
  } else {
    // The install screen bounces to the Setup URL without our query params —
    // stash `next` (signed) so /installed can return the user where the flow
    // started. Popup flows (lib/auth-popup.ts) pass the auto-close page as
    // next, so the small window closes itself even after an install.
    response.cookies.set(AUTH_NEXT_COOKIE, await sealAuthNext(sanitizeNext(next)), {
      ...COOKIE_OPTIONS,
      maxAge: AUTH_NEXT_MAX_AGE,
    });
  }
  return response;
}
