// Which address the site is being visited at. Links, sitemap and share data
// always use the canonical address (lib/site.ts); only the sign-in chain has
// to come back to the address the visitor is on.
// Server-only module — never import from client components.

import { siteUrl } from "./site";

/** Hosts sign-in may return to: the canonical one, this machine, and the ones
 *  the owner lists in ALLOWED_HOSTS (separated by commas or spaces). */
export function isAllowedHost(host: string): boolean {
  const { hostname } = new URL(`http://${host}`);
  if (hostname === "localhost" || hostname === "127.0.0.1") return true;
  const allowed = [
    new URL(siteUrl).host,
    ...(process.env.ALLOWED_HOSTS ?? "").split(/[\s,]+/),
  ];
  return allowed.some((entry) => entry.toLowerCase() === host.toLowerCase());
}

/** The origin of this request, or null when the host isn't one of ours. */
export function signInOrigin(request: Request): string | null {
  const { origin, host } = new URL(request.url);
  return isAllowedHost(host) ? origin : null;
}

/**
 * The visitor's address as Cloudflare saw it (the header can't be set from
 * outside). IPv6 is cut to its /64: one connection owns that whole range.
 */
export function clientAddress(headers: Headers): string {
  const ip = headers.get("cf-connecting-ip") ?? "local";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = ip.includes("::")
    ? Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0")
    : [];
  return `${[...start, ...gap, ...end]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
