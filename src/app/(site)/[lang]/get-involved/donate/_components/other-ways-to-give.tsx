import { ArrowRight, ArrowUpRight, HandHeart, HeartHandshake, UserPlus } from "lucide-react";
import Link from "next/link";

import type { Locale } from "@/i18n-config";
import { cn } from "@/lib/utils";

interface OtherWaysToGiveProps {
  heading: string;
  /** Copy in card order: GoFundMe, membership, get involved. */
  items: { title: string; description: string; linkText: string }[];
  gofundmeUrl: string;
  lang: Locale;
  className?: string;
}

const cardClassName =
  "group flex h-full flex-col gap-6 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/60 hover:bg-muted/40";

/** Secondary options below the bank transfer: GoFundMe, membership, time. */
const OtherWaysToGive = ({
  heading,
  items,
  gofundmeUrl,
  lang,
  className,
}: OtherWaysToGiveProps) => {
  const cards = [
    { icon: HeartHandshake, href: gofundmeUrl, external: true },
    { icon: UserPlus, href: `/${lang}/get-involved/membership`, external: false },
    { icon: HandHeart, href: `/${lang}/get-involved`, external: false },
  ];

  return (
    <section className={cn("py-16 md:py-24", className)}>
      <div className="container">
        <h2 className="text-center font-heading text-title font-semibold text-balance">
          {heading}
        </h2>
        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {cards.map(({ icon: Icon, href, external }, index) => {
            const item = items[index];
            if (!item) return null;
            const body = (
              <>
                <span className="w-fit rounded-lg bg-muted p-3 shadow-sm">
                  <Icon className="size-6 text-muted-foreground transition-colors group-hover:text-foreground" />
                </span>
                <div className="flex flex-1 flex-col">
                  <h3 className="font-heading text-lg font-medium">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {item.description}
                  </p>
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-medium">
                    {item.linkText}
                    {external ? (
                      <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    ) : (
                      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                    )}
                  </span>
                </div>
              </>
            );
            return (
              <li key={href}>
                {external ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cardClassName}
                  >
                    {body}
                  </a>
                ) : (
                  <Link href={href} className={cardClassName}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export { OtherWaysToGive };
