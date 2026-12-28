import { ArrowRight, BadgeCheck, FileCheck2, Scale, Users } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n-config";
import { cn } from "@/lib/utils";

/** Icon + link target per item, in dictionary order (donatePage.trust.items).
    Root-relative hrefs get the locale prefix; `null` renders no link. */
const ITEMS = [
  { icon: BadgeCheck, href: "/updates/recognized-as-non-profit" },
  { icon: Scale, href: null },
  {
    icon: FileCheck2,
    href: "mailto:hello@uniteducation.net?subject=Donation%20receipt",
  },
  { icon: Users, href: "/team" },
] as const;

interface DonateTrustProps {
  heading: string;
  items: { title: string; description: string; linkText: string }[];
  lang: Locale;
  className?: string;
}

/** "Your donation in good hands" — status, accountability, receipts, people. */
const DonateTrust = ({ heading, items, lang, className }: DonateTrustProps) => (
  <section className={cn("py-16 md:py-24", className)}>
    <div className="container">
      <h2 className="text-center font-heading text-title font-semibold text-balance">
        {heading}
      </h2>
      <ul className="mx-auto mt-10 grid max-w-4xl gap-4 md:grid-cols-2">
        {items.map((item, index) => {
          const { icon: Icon, href } = ITEMS[index % ITEMS.length];
          return (
            <li
              key={item.title}
              className="flex gap-4 rounded-2xl border border-border bg-card p-6"
            >
              <span className="h-fit rounded-lg bg-muted p-2.5 shadow-sm">
                <Icon className="size-5 text-muted-foreground" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="font-heading text-lg font-medium">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {item.description}
                </p>
                {href && item.linkText && (
                  <Link
                    href={href.startsWith("/") ? `/${lang}${href}` : href}
                    className="group mt-3 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {item.linkText}
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);

export { DonateTrust };
