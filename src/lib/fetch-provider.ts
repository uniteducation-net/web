// Provider fetch (16): when a step serves a small part of a big provider's
// site, grab that page live AT STEP CREATION and quote the small part into
// the step file with attribution (Resources repo contract:
// 20-resources/30_providers/CONTEXT.md). PDFs can't be text-extracted
// without a dependency, so they degrade to the card's description + link —
// the contract's documented fallback. Never throws: an unreachable provider
// degrades to link-out.

// Server-only module — never import from client components.

import { lookup, type LookupAddress } from "node:dns";
import {
  fetchUntrustedUrl,
  validateDownloadUrl,
} from "@ai-sdk/provider-utils";
import { Agent, fetch as undiciFetch } from "undici";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_000_000;
const MAX_EXCERPT_CHARS = 2000;

export interface ProviderExcerpt {
  /** Extracted readable text, null when the page can't be used. */
  text: string | null;
  /** True when the provider page is a PDF — extraction unsupported. */
  isPdf: boolean;
}

/** Naive HTML → text: drop script/style, block tags become line breaks,
 *  strip the rest, collapse whitespace. Good enough for a quoted excerpt —
 *  the source link is always shown alongside. */
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|section|article|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

// ─── SSRF guard ─────────────────────────────────────────────────────────
// Provider URLs come from repo content and the fetch runs for anonymous
// callers (template-step), so it must never reach localhost, private
// networks or cloud metadata. Two layers:
// 1. fetchUntrustedUrl (AI SDK) follows redirects itself and validates every
//    hop's URL (scheme, localhost/.local names, private IP literals), and
//    sends no credentials.
// 2. This dispatcher checks every address a hostname resolves to, at connect
//    time — so a public-looking name pointing at 10.x / 169.254.169.254, or
//    DNS rebinding between check and connect, fails too.
// undici is imported statically (not left to the library's runtime
// createRequire, which the Next server bundle can't resolve on Vercel).

/** Throws for private/loopback/link-local/CGNAT/multicast/metadata IPs. */
function assertPublicAddress({ address, family }: LookupAddress) {
  validateDownloadUrl(`https://${family === 6 ? `[${address}]` : address}/`);
}

const guardedDispatcher = new Agent({
  connect: {
    lookup: (hostname, options, callback) => {
      lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error, "", 0);
        try {
          if (addresses.length === 0) {
            throw new Error(`${hostname} did not resolve to an address`);
          }
          addresses.forEach(assertPublicAddress);
        } catch (err) {
          return callback(err as Error, "", 0);
        }
        if ((options as { all?: boolean }).all) {
          (callback as unknown as (e: null, a: LookupAddress[]) => void)(
            null,
            addresses,
          );
        } else {
          callback(null, addresses[0].address, addresses[0].family);
        }
      });
    },
  },
});

const guardedFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  undiciFetch(input as Parameters<typeof undiciFetch>[0], {
    ...(init as Parameters<typeof undiciFetch>[1]),
    dispatcher: guardedDispatcher,
  })) as unknown as typeof fetch;

const excerptCache = new Map<string, { expiresAt: number; value: ProviderExcerpt }>();

/**
 * Fetch one provider page and return a small readable excerpt. Caller picks
 * the card's "What we take" part; this just produces clean, capped text.
 */
export async function fetchProviderExcerpt(url: string): Promise<ProviderExcerpt> {
  const hit = excerptCache.get(url);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await fetchExcerptUncached(url);
  // Usable results for an hour, failures for a minute. The key set is
  // bounded: URLs only come from the curated Resources index.
  const ttl = value.text || value.isPdf ? 60 * 60_000 : 60_000;
  excerptCache.set(url, { expiresAt: Date.now() + ttl, value });
  return value;
}

async function fetchExcerptUncached(url: string): Promise<ProviderExcerpt> {
  try {
    if (!url.startsWith("https://")) return { text: null, isPdf: false };
    // See "SSRF guard" above: hop URLs validated by fetchUntrustedUrl,
    // resolved addresses by guardedDispatcher.
    const res = await fetchUntrustedUrl({
      url,
      fetch: guardedFetch,
      abortSignal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "user-agent": "UnitEd-Resource-Fetch/1.0" },
    });
    if (!res.ok) return { text: null, isPdf: false };

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("pdf") || url.toLowerCase().endsWith(".pdf")) {
      return { text: null, isPdf: true };
    }

    const reader = res.body?.getReader();
    if (!reader) return { text: null, isPdf: false };
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      chunks.push(value);
      if (received >= MAX_BYTES) {
        await reader.cancel();
        break;
      }
    }
    const html = new TextDecoder().decode(
      Buffer.concat(chunks.map((c) => Buffer.from(c))),
    );
    const text = htmlToText(html).slice(0, MAX_EXCERPT_CHARS);
    return { text: text.length > 0 ? text : null, isPdf: false };
  } catch (err) {
    // Degrade to link-out, but leave a trace: a silent failure here once
    // hid every excerpt going missing.
    const cause = err instanceof Error ? (err.cause as Error | undefined) : undefined;
    console.warn(
      "provider fetch failed:",
      url,
      err instanceof Error ? err.message : err,
      cause?.message ?? "",
    );
    return { text: null, isPdf: false };
  }
}
