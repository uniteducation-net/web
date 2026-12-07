// RFC 9116 security.txt, served at /.well-known/security.txt. The reporting
// policy itself lives in SECURITY.md at the repo root.
//
// `Expires` is required. The route is prerendered at build time, so every
// deploy sets it SECURITY_TXT_VALID_DAYS ahead: an update to the code base
// renews it. If nothing is deployed for that long, the file lapses, which
// correctly tells researchers the contacts may be stale. Re-check the
// contacts with each update.

import { siteUrl } from "@/lib/site";

/** Matches the project's update cycle; RFC 9116 asks for under a year. */
export const SECURITY_TXT_VALID_DAYS = 120;

const REPO_URL = "https://github.com/uniteducation-net/web";

/** Midnight UTC, SECURITY_TXT_VALID_DAYS after `now`. */
export function securityTxtExpires(now: Date = new Date()): string {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + SECURITY_TXT_VALID_DAYS,
    ),
  ).toISOString();
}

export function buildSecurityTxt(now: Date = new Date()): string {
  return [
    // Contacts in order of preference.
    "Contact: mailto:hello@uniteducation.net",
    `Contact: ${REPO_URL}/security/advisories/new`,
    `Expires: ${securityTxtExpires(now)}`,
    "Preferred-Languages: en, de",
    `Canonical: ${siteUrl}/.well-known/security.txt`,
    `Policy: ${REPO_URL}/blob/main/SECURITY.md`,
    "",
  ].join("\n");
}
