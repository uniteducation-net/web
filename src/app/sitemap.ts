import type { MetadataRoute } from "next";
import { i18n } from "@/i18n-config";
import {
  getContent,
  getSlugs,
  isDraft,
  type ContentType,
} from "@/lib/content";
import { getResourcesSnapshot, isPublishedResource } from "@/lib/resources-graph";
import { siteUrl } from "@/lib/site";

const STATIC_ROUTES = [
  "",
  "/about",
  "/team",
  "/updates",
  "/events",
  "/get-involved",
  "/get-involved/volunteer",
  "/get-involved/volunteer/join",
  "/get-involved/partner",
  "/get-involved/membership",
  "/get-involved/membership/join",
  "/get-involved/donate",
  "/get-involved/share-knowledge",
  "/terms",
];

const CONTENT_TYPES: ContentType[] = ["team", "updates", "events", "terms"];

// Built per request, so it always carries the current resources snapshot.
export const dynamic = "force-dynamic";

/** hreflang cluster for a localized route — slugs are identical across
 *  locales by design, so every route exists in both languages. */
function languagesFor(route: string) {
  return {
    en: `${siteUrl}/en${route}`,
    de: `${siteUrl}/de${route}`,
    "x-default": `${siteUrl}/en${route}`,
  };
}

/** Real content-modified date per frontmatter type (updates `date`, terms
 *  `lastUpdated`, events `startDate`); undefined when unknown — never fake. */
function contentDate(frontmatter: Record<string, unknown>): Date | undefined {
  const raw =
    frontmatter.date ?? frontmatter.lastUpdated ?? frontmatter.startDate;
  if (typeof raw !== "string") return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  for (const route of STATIC_ROUTES) {
    for (const lang of i18n.locales) {
      entries.push({
        url: `${siteUrl}/${lang}${route}`,
        alternates: { languages: languagesFor(route) },
        changeFrequency: route === "" ? "weekly" : "monthly",
        priority: route === "" ? 1 : 0.7,
      });
    }
  }

  for (const type of CONTENT_TYPES) {
    for (const slug of getSlugs(type)) {
      const entry = await getContent(type, slug, "en");
      if (isDraft(entry)) continue;
      for (const lang of i18n.locales) {
        entries.push({
          url: `${siteUrl}/${lang}/${type}/${slug}`,
          lastModified: entry
            ? contentDate(
                entry.frontmatter as unknown as Record<string, unknown>,
              )
            : undefined,
          alternates: { languages: languagesFor(`/${type}/${slug}`) },
          changeFrequency: "monthly",
          priority: 0.5,
        });
      }
    }
  }

  // Locale-independent app routes (the resources explorer is English-only).
  entries.push({
    url: `${siteUrl}/resources`,
    changeFrequency: "weekly",
    priority: 0.7,
  });
  entries.push({
    url: `${siteUrl}/resources/all`,
    changeFrequency: "weekly",
    priority: 0.6,
  });

  // The explorer's interactive tree is not crawlable on its own, so the
  // sitemap (plus the on-page index) carries every published document. No
  // snapshot must never break the sitemap: skip silently.
  const snapshot = await getResourcesSnapshot();
  if (snapshot.status === "ready") {
    for (const doc of snapshot.data.docs.filter(isPublishedResource)) {
      entries.push({
        url: `${siteUrl}${doc.href}`,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  }

  return entries;
}
