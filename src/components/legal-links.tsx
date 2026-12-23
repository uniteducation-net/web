import Link from "next/link";
import { Fragment } from "react";

import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/en/terms/impressum", label: "Impressum" },
  { href: "/en/terms/privacy", label: "Privacy Policy" },
  { href: "/en/terms/terms", label: "Terms of Service" },
];

/** The legal pages on one line, for the English app pages without the site's
 *  footer. */
const LegalLinks = ({ className }: { className?: string }) => (
  <p className={cn("text-xs text-muted-foreground", className)}>
    {LINKS.map(({ href, label }, i) => (
      <Fragment key={href}>
        {i > 0 && " · "}
        <Link
          href={href}
          className="underline underline-offset-2 transition-colors hover:text-foreground"
        >
          {label}
        </Link>
      </Fragment>
    ))}
  </p>
);

export { LegalLinks };
