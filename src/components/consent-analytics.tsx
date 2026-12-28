import { AnalyticsBeacon } from "./analytics-beacon";

/**
 * Cloudflare Web Analytics, off unless the Worker variable
 * CF_WEB_ANALYTICS_TOKEN is set — and then only after the visitor agreed to
 * the "analytics" category.
 */
const ConsentAnalytics = () => {
  const token = process.env.CF_WEB_ANALYTICS_TOKEN?.trim();
  return token ? <AnalyticsBeacon token={token} /> : null;
};

export { ConsentAnalytics };
