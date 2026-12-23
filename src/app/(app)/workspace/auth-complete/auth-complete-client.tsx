"use client";

// See page.tsx for why this page exists and where it lives.

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import {
  AUTH_COMPLETE_MESSAGE,
  CONNECT_PROBLEMS,
  authStartUrl,
  type ConnectProblem,
} from "@/lib/auth-popup";

/** What happened and what to do now, in the teacher's words. */
const PROBLEMS: Record<
  ConnectProblem,
  { title: string; text: string; retry?: string }
> = {
  "wrong-account": {
    title: "Almost — you connected UnitEd to an organization.",
    text: "Your workspace lives in your own GitHub account. On the GitHub screen, pick your own username instead of the organization.",
    retry: "Try again",
  },
  "not-configured": {
    title: "Signing in isn't set up yet.",
    text: "You can already try everything in the template workspace. Your work stays in this browser until signing in is ready.",
  },
  cancelled: {
    title: "You stopped at GitHub — nothing changed.",
    text: "Log in whenever you're ready. Your draft is still here.",
    retry: "Log in with GitHub",
  },
  expired: {
    title: "This sign-in took too long.",
    text: "For your safety each sign-in only works for 30 minutes and in the browser it was started in.",
    retry: "Start again",
  },
  failed: {
    title: "GitHub couldn't finish the sign-in.",
    text: "This is usually a short hiccup on their side. Nothing was changed.",
    retry: "Try again",
  },
};

export function AuthCompleteClient() {
  // window.opener only exists client-side and never changes during this
  // page's life — useSyncExternalStore's separate server/client snapshots
  // read it without a hydration mismatch or an effect setState.
  const hasOpener = useSyncExternalStore(
    () => () => {},
    () => Boolean(window.opener),
    () => false,
  );

  // The sign-in chain lands here with ?connect=… when it didn't work out. That
  // must NOT message the opener or close by itself — the teacher needs the
  // explanation and the next step, both inside this window.
  const connect = useSearchParams().get("connect");
  const problem = CONNECT_PROBLEMS.find((entry) => entry === connect);

  useEffect(() => {
    if (problem || !window.opener) return;
    window.opener.postMessage(AUTH_COMPLETE_MESSAGE, window.location.origin);
    // Give the message event a beat to dispatch before the window dies.
    const timer = setTimeout(() => window.close(), 150);
    return () => clearTimeout(timer);
  }, [problem]);

  if (problem) {
    const { title, text, retry } = PROBLEMS[problem];
    return (
      <main className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <Logo />
        <h1 className="text-sm font-medium">{title}</h1>
        <p className="max-w-xs text-xs text-muted-foreground">{text}</p>
        {retry && (
          // Restarts the chain inside this window.
          <Button size="sm" asChild>
            <a href={authStartUrl("/workspace/auth-complete")}>{retry}</a>
          </Button>
        )}
        {hasOpener ? (
          <button
            type="button"
            onClick={() => window.close()}
            className="text-xs text-muted-foreground underline underline-offset-2"
          >
            Close this window
          </button>
        ) : (
          <Link
            href={
              problem === "not-configured" ? "/workspace/template" : "/workspace"
            }
            className="text-xs text-muted-foreground underline underline-offset-2"
          >
            Continue to your workspace
          </Link>
        )}
      </main>
    );
  }

  return (
    <main className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <Logo />
      <p className="text-sm font-medium">
        You&apos;re connected — this window closes by itself.
      </p>
      <p className="text-xs text-muted-foreground">
        If it doesn&apos;t, you can close it now.
      </p>
      {hasOpener ? (
        <Button size="sm" onClick={() => window.close()}>
          Close
        </Button>
      ) : (
        <Button size="sm" asChild>
          <Link href="/workspace">Continue to your workspace</Link>
        </Button>
      )}
    </main>
  );
}
