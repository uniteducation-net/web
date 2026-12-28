// The first line of every route that changes something: same origin only, a
// rate limit, and for the routes named below proof that a person is there
// (Cloudflare Turnstile). Routes call it before they read the body.
// Server-only module — never import from client components.

import { logError } from "./log";
import { env } from "cloudflare:workers";
import { cookies } from "next/headers";
import { HUMAN_CHECK_HEADER, WORKSPACE_HEADER } from "./human-check";
import { clientAddress } from "./host";
import { pseudonym, signToken, verifyToken } from "./server-key";

/** "tight" 5, "normal" 20, "wide" 60 requests a minute per person. */
export type RateClass = "tight" | "normal" | "wide";

interface GuardOptions {
  /** Name of the route: each has its own count. */
  route: string;
  rate: RateClass;
  /** Signed-in routes count per login, the others per address. */
  login?: string;
  /** The workspace this request writes into. Refused when the calling tab
   *  still shows another one: the choice is shared by all tabs. */
  workspace?: { owner: string; name: string };
  /** Ask for the human check (once an hour per visitor). */
  human?: boolean;
}

const HUMAN_COOKIE = "__Host-human";
const HUMAN_MAX_AGE = 60 * 60;

const refuse = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status });

/**
 * Route handlers get no built-in origin check, and a cross-site form can post
 * text that parses as JSON while the browser sends the session cookie along.
 * Our own pages always call with `Sec-Fetch-Site: same-origin`.
 */
export function isCrossOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin";
  // Older browsers without Fetch Metadata: compare Origin with the host.
  const origin = request.headers.get("origin");
  // Neither header: not a browser, so there is no cookie to abuse.
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}

/** Refuses when the calling tab shows another workspace than the one this
 *  request would write into. */
export function refuseOtherWorkspace(
  request: Request,
  workspace: { owner: string; name: string },
): Response | null {
  const shown = request.headers.get(WORKSPACE_HEADER);
  if (!shown || shown === `${workspace.owner}/${workspace.name}`) return null;
  return refuse(
    409,
    "workspace_changed",
    "You switched to another workspace in a different tab. Copy anything you still need, then reload this page.",
  );
}

/** Null when the request may go on, otherwise the answer to send. */
export async function guardRequest(
  request: Request,
  { route, rate, login, workspace, human }: GuardOptions,
): Promise<Response | null> {
  if (isCrossOrigin(request)) {
    return refuse(403, "access_denied", "This request was not accepted.");
  }

  const otherWorkspace = workspace && refuseOtherWorkspace(request, workspace);
  if (otherWorkspace) return otherWorkspace;

  const address = clientAddress(request.headers);
  const limiter = {
    tight: env.RATE_TIGHT,
    normal: env.RATE_NORMAL,
    wide: env.RATE_WIDE,
  }[rate];
  const { success } = await limiter.limit({
    key: `${route}:${login ?? address}`,
  });
  if (!success) {
    return refuse(
      429,
      "rate_limited",
      "That was a lot at once — please wait a minute and try again.",
    );
  }

  return human ? checkHuman(request, address) : null;
}

async function checkHuman(
  request: Request,
  address: string,
): Promise<Response | null> {
  const jar = await cookies();
  const visitor = await pseudonym(`human:${address}`);
  const seen = await verifyToken("human", jar.get(HUMAN_COOKIE)?.value);
  if (seen?.sub === visitor) return null;

  const token = request.headers.get(HUMAN_CHECK_HEADER);
  if (!token || token.length > 2048) {
    return refuse(
      403,
      "human_check_required",
      "Please save anything you typed, reload this page, then try again. Your draft is kept.",
    );
  }

  const verdict = await verifyTurnstile(token, request);
  if (verdict === "unavailable") {
    return refuse(
      503,
      "human_check_unavailable",
      "We couldn't run the security check just now — please try again in a moment.",
    );
  }
  if (verdict === "failed") {
    return refuse(
      403,
      "human_check_failed",
      "The security check didn't work — please reload the page and try again.",
    );
  }

  jar.set(
    HUMAN_COOKIE,
    await signToken("human", { sub: visitor }, HUMAN_MAX_AGE),
    {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
      maxAge: HUMAN_MAX_AGE,
    },
  );
  return null;
}

async function verifyTurnstile(
  token: string,
  request: Request,
): Promise<"passed" | "failed" | "unavailable"> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    console.error("human check: TURNSTILE_SECRET_KEY is not set");
    return "unavailable";
  }
  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret,
          response: token,
          remoteip: request.headers.get("cf-connecting-ip") ?? undefined,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    const result = (await response.json()) as {
      success: boolean;
      hostname?: string;
      "error-codes"?: string[];
      metadata?: { result_with_testing_key?: boolean };
    };
    if (!result.success) {
      const codes = result["error-codes"] ?? [];
      // Our own set-up is wrong, the visitor did nothing wrong.
      if (codes.some((code) => /secret|internal/.test(code))) {
        console.error("human check: refused by Turnstile", codes);
        return "unavailable";
      }
      return "failed";
    }
    const { hostname } = new URL(request.url);
    // Cloudflare's test key accepts everything and names a made-up host.
    if (result.metadata?.result_with_testing_key) {
      if (hostname === "localhost") return "passed";
      console.error("human check: TURNSTILE_SECRET_KEY is the test key");
      return "unavailable";
    }
    // A token solved on another site doesn't count.
    return result.hostname === hostname ? "passed" : "failed";
  } catch (error) {
    logError("human check: Turnstile not reachable", error);
    return "unavailable";
  }
}
