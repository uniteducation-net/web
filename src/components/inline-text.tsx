import Link from "next/link";
import type { ReactNode } from "react";

import type { Locale } from "@/i18n-config";

const LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g;

const linkClassName = "underline underline-offset-4 hover:text-primary";

/**
 * Renders `[label](href)` markdown links inside dictionary text.
 * Root-relative hrefs get the locale prefix; mailto/external stay as-is.
 */
const renderInline = (text: string, lang: Locale): ReactNode[] => {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [raw, label, href] = match;
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    nodes.push(
      href.startsWith("/") ? (
        <Link
          key={match.index}
          href={`/${lang}${href}`}
          className={linkClassName}
        >
          {label}
        </Link>
      ) : (
        <a
          key={match.index}
          href={href}
          className={linkClassName}
          {...(href.startsWith("http")
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        >
          {label}
        </a>
      ),
    );
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
};

/** Dictionary text with inline markdown links, as a fragment. */
const InlineText = ({ text, lang }: { text: string; lang: Locale }) => (
  <>{renderInline(text, lang)}</>
);

export { InlineText };
