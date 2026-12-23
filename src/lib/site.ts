/**
 * Single source of truth for the site's public address and brand name — used
 * by the metadata files (robots, sitemap, layouts) and JSON-LD. Always the
 * canonical address, also on other hosts: search engines and shared links
 * must point there. Only the sign-in return address follows the current host
 * (src/lib/host.ts).
 */
export const siteUrl = "https://uniteducation.net";

export const siteName = "UnitEd";

/**
 * Canonical + hreflang cluster for a localized route. `path` is the
 * locale-less route ("" for home, "/about", "/updates/launch"). Slugs are
 * identical across locales by design (src/lib/content.ts), so every route
 * exists in both languages; x-default points at English.
 */
export function localeAlternates(lang: string, path: string) {
  const en = `${siteUrl}/en${path}`;
  const de = `${siteUrl}/de${path}`;
  return {
    canonical: lang === "de" ? de : en,
    languages: { en, de, "x-default": en } as Record<string, string>,
  };
}

/**
 * JSON for an inline `<script type="application/ld+json">`. JSON.stringify
 * leaves `<` alone, so a title containing "</script>" (doc titles come from
 * the Resources repo) would close the tag and run as HTML. `<` is the
 * same character to every JSON parser, so the structured data is unchanged.
 * (Next.js JSON-LD guide: node_modules/next/dist/docs/app/guides/json-ld.md)
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
