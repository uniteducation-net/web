// Step 1 of the GitHub App auth chain: start the OAuth web flow.
// Generates CSRF `state` + a PKCE pair, stashes them in a short-lived cookie,
// and redirects to GitHub's authorize screen (which doubles as account signup
// for teachers who don't have GitHub yet). Plan: 02-auth.md step 2.

import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectProblem } from "@/lib/auth-redirect";
import { signInOrigin } from "@/lib/host";
import { requireEnv } from "@/lib/server-key";
import {
  COOKIE_OPTIONS,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_MAX_AGE,
  isSignInConfigured,
  sanitizeNext,
  sealOAuthState,
} from "@/lib/session";

const base64url = (buf: Buffer) => buf.toString("base64url");

export async function GET(request: NextRequest) {
  if (!isSignInConfigured()) return connectProblem(request, "not-configured");
  const origin = signInOrigin(request);
  if (!origin) {
    console.error("sign-in: this host is not in ALLOWED_HOSTS");
    return connectProblem(request, "not-configured");
  }

  const next = sanitizeNext(request.nextUrl.searchParams.get("next"));

  const state = base64url(randomBytes(16));
  const verifier = base64url(randomBytes(32));
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", requireEnv("GITHUB_CLIENT_ID"));
  // GitHub compares this with the callback URLs registered on the app exactly;
  // an unregistered one ends in a 404 page at GitHub, without coming back.
  authorizeUrl.searchParams.set(
    "redirect_uri",
    new URL("/api/auth/github/callback", origin).toString(),
  );
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("code_challenge", challenge);
  authorizeUrl.searchParams.set("code_challenge_method", "S256");
  // Explicit: most teachers won't have a GitHub account — the authorize
  // screen doubles as their signup. No `scope` param: GitHub Apps use
  // fine-grained permissions configured on the app itself.
  authorizeUrl.searchParams.set("allow_signup", "true");

  const response = NextResponse.redirect(authorizeUrl);
  // Signed (lib/session.ts#sealOAuthState) so a planted cookie can't smuggle
  // a forged state/verifier/next into the callback.
  response.cookies.set(
    OAUTH_STATE_COOKIE,
    await sealOAuthState({ state, verifier, next }),
    { ...COOKIE_OPTIONS, maxAge: OAUTH_STATE_MAX_AGE },
  );
  return response;
}
