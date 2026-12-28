"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

const STRINGS = {
  en: {
    title: "Something went wrong",
    lead: "This page couldn't be shown. Please try again in a moment.",
    retry: "Try again",
    home: "Go to homepage",
  },
  de: {
    title: "Etwas ist schiefgelaufen",
    lead: "Diese Seite konnte nicht angezeigt werden. Bitte versuchen Sie es gleich noch einmal.",
    retry: "Erneut versuchen",
    home: "Zur Startseite",
  },
} as const;

interface ErrorViewProps {
  error: Error & { digest?: string };
}

/** Shown instead of a page that failed. Error boundaries get no locale, so
 *  it comes from the address. */
const ErrorView = ({ error }: ErrorViewProps) => {
  useEffect(() => {
    console.error("page failed:", error);
  }, [error]);
  const lang =
    typeof window !== "undefined" &&
    /^\/de(\/|$)/.test(window.location.pathname)
      ? "de"
      : "en";
  const t = STRINGS[lang];

  return (
    <section
      lang={lang}
      className="container flex min-h-[70vh] flex-col items-center justify-center gap-6 py-24 text-center"
    >
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-title font-semibold">{t.title}</h1>
        <p className="text-lead text-muted-foreground">{t.lead}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {/* Not reset(): it shows the same failed answer of the server again. */}
        <Button size="lg" onClick={() => window.location.reload()}>
          {t.retry}
        </Button>
        <Button size="lg" variant="outline" asChild>
          {/* A full load: whatever broke this page is gone afterwards. */}
          <a href={`/${lang}`}>{t.home}</a>
        </Button>
      </div>
    </section>
  );
};

export { ErrorView };
