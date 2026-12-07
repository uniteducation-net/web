// Request guard for every state-changing route handler: rejects cross-origin
// browser requests, then runs the Vercel BotID server-side check (docs:
// vercel.com/docs/botid/get-started). Only routes listed in
// src/instrumentation-client.ts carry the BotID challenge headers — adding a
// protected route requires updating both files.
//
// Returns true when the request must be blocked. The origin check always
// runs; BotID is bypassed outside production (local dev) or when
// BOTID_DISABLED=1 (preview/e2e kill-switch — unset by default, set
// per-environment in Vercel only if needed).

import { checkBotId } from "botid/server";
import { headers } from "next/headers";

/**
 * CSRF backstop. Route handlers get no built-in Origin check (only Server
 * Actions do), and `req.json()` parses a text/plain body just as happily —
 * so a cross-site HTML form could otherwise post JSON-shaped data that rides
 * the SameSite=Lax session cookie. Every in-app caller uses a relative URL,
 * which browsers always mark `Sec-Fetch-Site: same-origin`.
 */
async function isCrossOriginRequest(): Promise<boolean> {
  const h = await headers();
  const site = h.get("sec-fetch-site");
  if (site) return site !== "same-origin";
  // Older browsers without Fetch Metadata: compare Origin with the host.
  const origin = h.get("origin");
  // No Origin and no Sec-Fetch-Site → not a browser cross-site request
  // (curl, server-to-server), so there is no ambient cookie to abuse.
  if (!origin) return false;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function isBotRequest(): Promise<boolean> {
  if (await isCrossOriginRequest()) return true;
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.BOTID_DISABLED === "1"
  ) {
    return false;
  }
  return (await checkBotId()).isBot;
}
