import "server-only";

import { cache } from "react";
import type { ComponentType } from "react";

import { i18n, type Locale } from "@/i18n-config";

/**
 * File-based content layer.
 *
 * Content lives in `src/content/<type>/<slug>/<locale>.mdx`. Slugs must be
 * identical across locales so the language switcher can swap the locale
 * segment. The default-locale (en) file holds all shared fields (media,
 * links, ordering); other locale files only override translatable text.
 * When `<locale>.mdx` is missing entirely, the default locale (en) is used
 * as a fallback. Images live in `public/media` — frontmatter refers to them by
 * the short paths described in src/lib/media.ts.
 *
 * A Worker has no file system: Vite indexes the folder at build time
 * (import.meta.glob), so the list below is part of the bundle.
 */

export type ContentType = "updates" | "team" | "terms" | "events" | "milestones";

const MODULES = import.meta.glob("/src/content/*/*/*.mdx");
const SOURCES = import.meta.glob<string>("/src/content/*/*/*.mdx", {
  query: "?raw",
  import: "default",
});

const contentPath = (type: ContentType, slug: string, locale: Locale) =>
  `/src/content/${type}/${slug}/${locale}.mdx`;

// ---------------------------------------------------------------------------
// Frontmatter schemas (parsed by remark-frontmatter + remark-mdx-frontmatter,
// exported from each .mdx as `frontmatter`)
// ---------------------------------------------------------------------------

export interface UpdateFrontmatter {
  title: string;
  description: string;
  /** ISO date, e.g. "2026-09-10" */
  date: string;
  /** Slug of a team member in src/content/team/ */
  author?: string;
  tags?: string[];
  /** Media path, e.g. "/illustrations/together.svg" */
  cover?: string;
  /** Cover crop anchor in the article hero (CSS object-position) — raster
   *  covers only; SVG covers stay centered in their contain box. */
  coverPosition?: "top" | "center" | "bottom";
  /** Featured in the "Highlights" carousel on the updates overview. */
  highlight?: boolean;
  draft?: boolean;
}

export interface TeamFrontmatter {
  name: string;
  role: string;
  tags?: string[];
  links?: {
    linkedin?: string;
    github?: string;
    website?: string;
  };
  /** Media paths, e.g. "/team/kiarash/kiarash1.jpg" */
  image?: string;
  hoverImage?: string;
  order?: number;
  /** Separated sections for the member page — kept out of the MDX body so
   *  they can be rendered individually. */
  whyUnited?: string;
  bio?: string;
  other?: string;
}

export interface LegalFrontmatter {
  title: string;
  description: string;
  /** ISO date, e.g. "2026-09-10" */
  lastUpdated: string;
}

export interface EventFrontmatter {
  title: string;
  description: string;
  /** ISO datetime, e.g. "2026-10-14T09:00" */
  startDate: string;
  endDate?: string;
  location?: string;
  tags?: string[];
  registrationUrl?: string;
  cover?: string;
}

export interface MilestoneFrontmatter {
  /** Free-text slider tab label — a year ("2024"), "Today", anything. */
  tag: string;
  /** Eyebrow above the slide title. */
  tagline: string;
  title: string;
  description: string;
  /** Read-more button label. */
  buttonText: string;
  /** Internal target of the read-more button, e.g. "/updates/launch" —
   *  the locale prefix is added at render time. */
  href: string;
  /** Media path, e.g. "/illustrations/together.svg" */
  image: string;
  order?: number;
  draft?: boolean;
}

interface FrontmatterByType {
  updates: UpdateFrontmatter;
  team: TeamFrontmatter;
  terms: LegalFrontmatter;
  events: EventFrontmatter;
  milestones: MilestoneFrontmatter;
}

export type Frontmatter<T extends ContentType> = FrontmatterByType[T];

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

interface MdxModule<FM> {
  default: ComponentType;
  frontmatter: FM;
}

export interface ContentEntry<FM> {
  slug: string;
  /** Locale the content was actually loaded in (differs from the requested
   *  locale when the EN fallback kicked in). */
  locale: Locale;
  frontmatter: FM;
  /** Estimated reading time of the MDX body, in minutes (min 1). */
  readingTime: number;
  Content: ComponentType;
}

const WORDS_PER_MINUTE = 200;

/** Rough word-count reading time: counts words containing at least one letter
 *  or digit. */
const estimateReadingTime = (body: string): number => {
  const words = body.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  return Math.max(1, Math.round(words.length / WORDS_PER_MINUTE));
};

const SLUGS = new Map<string, Set<string>>();
for (const file of Object.keys(MODULES)) {
  const [, , , type, slug] = file.split("/");
  SLUGS.set(type, (SLUGS.get(type) ?? new Set()).add(slug));
}

/** Folder names = slugs, for all content of a type. */
export const getSlugs = (type: ContentType): string[] => [
  ...(SLUGS.get(type) ?? []),
];

/** The MDX source of one item without frontmatter, null when that locale has
 *  no file of its own. */
export const getSource = async (
  type: ContentType,
  slug: string,
  locale: Locale,
): Promise<string | null> => {
  const load = SOURCES[contentPath(type, slug, locale)];
  if (!load) return null;
  return (await load()).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
};

/** Load one content item, falling back to the default locale. Null if the
 *  slug does not exist at all. Memoized per request via React cache().
 *
 *  The default-locale (en) file is the source of truth for shared fields
 *  (images, links, order, dates): when a locale file exists alongside it,
 *  the two frontmatter objects are merged — the locale file only needs to
 *  carry the translated text fields. */
export const getContent = cache(
  async <T extends ContentType>(
    type: T,
    slug: string,
    locale: Locale,
  ): Promise<ContentEntry<Frontmatter<T>> | null> => {
    const has = (l: Locale) => contentPath(type, slug, l) in MODULES;
    const resolvedLocale = has(locale)
      ? locale
      : has(i18n.defaultLocale)
        ? i18n.defaultLocale
        : null;
    if (!resolvedLocale) return null;

    const load = async (l: Locale) =>
      (await MODULES[contentPath(type, slug, l)]()) as MdxModule<
        Frontmatter<T>
      >;

    const [mod, base, source] = await Promise.all([
      load(resolvedLocale),
      resolvedLocale !== i18n.defaultLocale && has(i18n.defaultLocale)
        ? load(i18n.defaultLocale)
        : null,
      getSource(type, slug, resolvedLocale),
    ]);

    return {
      slug,
      locale: resolvedLocale,
      frontmatter: { ...base?.frontmatter, ...mod.frontmatter },
      readingTime: estimateReadingTime(source ?? ""),
      Content: mod.default,
    };
  },
);

/** `draft: true` keeps an item off every public surface: listings, its
 *  detail page, sitemap.xml and llms-full.txt. */
export const isDraft = (entry: { frontmatter: unknown } | null): boolean =>
  Boolean((entry?.frontmatter as { draft?: boolean } | undefined)?.draft);

/** All items of a type for a locale (EN fallback per item), drafts excluded. */
export const getAllContent = cache(
  async <T extends ContentType>(
    type: T,
    locale: Locale,
  ): Promise<ContentEntry<Frontmatter<T>>[]> => {
    const entries = await Promise.all(
      getSlugs(type).map((slug) => getContent(type, slug, locale)),
    );
    return entries.filter(
      (entry): entry is ContentEntry<Frontmatter<T>> =>
        entry !== null && !isDraft(entry),
    );
  },
);
