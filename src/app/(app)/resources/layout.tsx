import type { Metadata } from "next";
import { getDictionary } from "@/app/(site)/[lang]/dictionaries";
import { ConsentAnalytics } from "@/components/consent-analytics";
import { CookieBanner } from "@/components/cookie-banner";
import { CookieSettingsButton } from "@/components/cookie-settings-button";
import { FeedbackButton } from "@/components/feedback-button";
import { LegalLinks } from "@/components/legal-links";
import { SkipLink } from "@/components/skip-link";
import { fontVariables } from "@/lib/fonts";
import { shareImage } from "@/lib/media";
import { siteName, siteUrl } from "@/lib/site";
import "../../globals.css";

// Root layout for the public resources explorer subtree. Sibling of the
// workspace root layout (same multiple-root-layout mechanism), but public
// and indexable, and scrollable (min-h-dvh) so the reader page can scroll —
// the explorer clamps itself to h-dvh in its own shell.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Resources — UnitEd",
    template: "%s — UnitEd Resources",
  },
  description:
    "Explore the UnitEd open teaching-resources collection as an interactive graph.",
  openGraph: {
    siteName,
    type: "website",
    images: [shareImage("resources")],
  },
  twitter: { card: "summary_large_image" },
};

export default async function ResourcesRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { common, footer, cookieBanner } = await getDictionary("en");
  return (
    <html lang="en" className={`${fontVariables} h-full antialiased`}>
      <body className="min-h-dvh bg-background text-foreground">
        <SkipLink label={common.skipToContent} />
        <main id="content" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <footer className="container flex flex-wrap items-center gap-x-6 gap-y-2 border-t py-8 text-xs text-muted-foreground">
          <LegalLinks />
          <CookieSettingsButton label={footer.cookieSettings} />
          <FeedbackButton />
        </footer>
        <CookieBanner {...cookieBanner} privacyHref="/en/terms/privacy" />
        <ConsentAnalytics />
      </body>
    </html>
  );
}
