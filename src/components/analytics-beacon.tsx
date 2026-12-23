"use client";

import { useEffect } from "react";

import { useConsent } from "@/lib/consent";

const SCRIPT_ID = "cf-analytics";

/**
 * Loads the statistics script once consent is there. A loaded script can't
 * be taken back, so withdrawing consent reloads the page without it.
 */
const AnalyticsBeacon = ({ token }: { token: string }) => {
  const { analytics } = useConsent();

  useEffect(() => {
    const loaded = document.getElementById(SCRIPT_ID);
    if (analytics && !loaded) {
      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.defer = true;
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.dataset.cfBeacon = JSON.stringify({ token });
      document.head.appendChild(script);
    } else if (!analytics && loaded) {
      window.location.reload();
    }
  }, [analytics, token]);

  return null;
};

export { AnalyticsBeacon };
