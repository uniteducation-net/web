import { siteUrl } from "./site";

/** The only host search engines may index. */
const CANONICAL_HOST = new URL(siteUrl).host;

/**
 * Content Security Policy for one answer. Scripts need the nonce of that
 * answer (vinext and React put it on every script tag they write), so an
 * injected inline script does not run. Styles stay inline-friendly: React,
 * Radix and motion set style attributes.
 */
export function contentSecurityPolicy(nonce: string, dev = false): string {
  return [
    "default-src 'self'",
    // tally.so = feedback popup, challenges = Turnstile bot check,
    // cloudflareinsights = visitor statistics after consent.
    `script-src 'self' ${dev ? "'unsafe-inline' 'unsafe-eval'" : `'nonce-${nonce}'`} https://tally.so https://challenges.cloudflare.com https://static.cloudflareinsights.com`,
    "style-src 'self' 'unsafe-inline'",
    // avatars.githubusercontent = the signed-in teacher's own picture.
    "img-src 'self' data: blob: https://avatars.githubusercontent.com",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    // openrouter.ai = the browser-side key exchange in Settings.
    `connect-src 'self' https://openrouter.ai https://cloudflareinsights.com${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "frame-src 'self' https://www.youtube-nocookie.com https://tally.so https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * Where a plain http request belongs, or null. The zone's "Always Use HTTPS"
 * answers these first; without it the policy above would send every style and
 * script to https, where the http page may not load them.
 */
export function secureAddress(url: URL): string | null {
  if (url.protocol !== "http:" || url.host !== CANONICAL_HOST) return null;
  return `https://${url.host}${url.pathname}${url.search}`;
}

/** Headers every answer carries, whatever produced it. */
export function applySecurityHeaders(headers: Headers, host: string): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  if (host !== CANONICAL_HOST) headers.set("X-Robots-Tag", "noindex");
}
