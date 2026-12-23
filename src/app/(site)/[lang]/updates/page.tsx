import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { hasLocale } from "@/i18n-config";
import { getAllContent } from "@/lib/content";
import { localeAlternates } from "@/lib/site";
import { formatDate } from "@/lib/utils";
import { getDictionary } from "../dictionaries";
import { Highlights } from "./_components/highlights";
import { LatestUpdates } from "./_components/latest-updates";
import { UpdatesNewsletter } from "./_components/updates-newsletter";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/updates">): Promise<Metadata> {
  const { lang } = await params;
  const dict = await getDictionary(hasLocale(lang) ? lang : "en");
  return {
    title: dict.updates.metaTitle,
    description: dict.updates.metaDescription,
    alternates: localeAlternates(lang, "/updates"),
  };
}

export default async function UpdatesPage({
  params,
}: PageProps<"/[lang]/updates">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const [dict, updates] = await Promise.all([
    getDictionary(lang),
    getAllContent("updates", lang),
  ]);
  updates.sort((a, b) =>
    b.frontmatter.date.localeCompare(a.frontmatter.date),
  );

  const toPost = (entry: (typeof updates)[number]) => ({
    slug: entry.slug,
    title: entry.frontmatter.title,
    description: entry.frontmatter.description,
    summary: entry.frontmatter.description,
    label: entry.frontmatter.tags?.[0],
    published: formatDate(entry.frontmatter.date, lang),
    image: entry.frontmatter.cover,
    href: `/${lang}/updates/${entry.slug}`,
  });

  const highlighted = updates
    .filter((entry) => entry.frontmatter.highlight)
    .map(toPost);

  return (
    <>
      <h1 className="sr-only">{dict.updates.heading}</h1>
      <Highlights
        heading={dict.updates.highlightsHeading}
        items={highlighted}
      />
      <UpdatesNewsletter
        newsletterLabel={dict.updates.newsletter.label}
        newsletterHeading={dict.updates.newsletter.heading}
        newsletterDescription={dict.updates.newsletter.description}
        emailPlaceholder={dict.updates.newsletter.emailPlaceholder}
        subscribeLabel={dict.updates.newsletter.subscribe}
        successLabel={dict.updates.newsletter.success}
        errorLabel={dict.updates.newsletter.error}
        unavailableLabel={dict.updates.newsletter.unavailable}
        disclaimer={dict.updates.newsletter.disclaimer}
        postsLabel={dict.updates.newsletter.postsLabel}
        allPostsLabel={dict.updates.newsletter.allPostsLabel}
        posts={updates.slice(0, 4).map((entry) => ({
          id: entry.slug,
          category: entry.frontmatter.tags?.[0] ?? "",
          title: entry.frontmatter.title,
          date: formatDate(entry.frontmatter.date, lang),
          readTime: `${entry.readingTime} ${dict.updates.minRead}`,
          href: `/${lang}/updates/${entry.slug}`,
        }))}
      />
      <LatestUpdates
        heading={dict.updates.latestHeading}
        description={dict.updates.latestDescription}
        posts={updates.map(toPost)}
      />
    </>
  );
}
