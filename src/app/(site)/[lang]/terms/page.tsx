import type { Metadata } from "next";
import { BadgeCheck, Copyright, Scale, ScrollText, ShieldCheck, Users } from "lucide-react";
import { notFound } from "next/navigation";

import { BreadcrumbNav } from "@/components/breadcrumb-nav";
import { LegalOverview } from "@/components/terms/legal-overview";
import { hasLocale } from "@/i18n-config";
import { getContent } from "@/lib/content";
import { localeAlternates } from "@/lib/site";
import { formatDate } from "@/lib/utils";
import { getDictionary } from "../dictionaries";

const itemIcons = {
  impressum: <Scale />,
  privacy: <ShieldCheck />,
  terms: <ScrollText />,
  copyright: <Copyright />,
  licence: <BadgeCheck />,
  community: <Users />,
};

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/terms">): Promise<Metadata> {
  const { lang } = await params;
  const dict = await getDictionary(hasLocale(lang) ? lang : "en");
  return {
    title: dict.legalOverview.metaTitle,
    description: dict.legalOverview.metaDescription,
    alternates: localeAlternates(lang, "/terms"),
  };
}

export default async function LegalPage({
  params,
}: PageProps<"/[lang]/terms">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();

  const dict = await getDictionary(lang);
  // The date comes from the document itself, so the two can't drift apart.
  const items = await Promise.all(
    dict.legalOverview.items.map(async (item) => {
      const document = await getContent("terms", item.id, lang);
      return {
        ...item,
        lastUpdated:
          document && formatDate(document.frontmatter.lastUpdated, lang),
        link: `/${lang}/terms/${item.id}`,
        icon: itemIcons[item.id as keyof typeof itemIcons],
      };
    }),
  );

  return (
    <>
      <BreadcrumbNav
        homeLabel={dict.common.home}
        homeHref={`/${lang}`}
        current={dict.legalOverview.heading}
        className="container pt-8"
      />
      <LegalOverview
        heading={dict.legalOverview.heading}
        readText={dict.legalOverview.readText}
        lastUpdatedText={dict.legalOverview.lastUpdatedText}
        items={items}
        className="pt-10 md:pt-14"
      />
    </>
  );
}
