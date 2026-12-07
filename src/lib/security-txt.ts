// RFC 9116 security.txt, served at /.well-known/security.txt. The reporting
// policy itself lives in SECURITY.md at the repo root.
//
// `Expires` is required and must be less than a year ahead. Renew it (and
// re-check the contacts) before it passes — src/lib/security-txt.test.ts
// fails once it is within 30 days.

import { siteUrl } from "@/lib/site";

export const SECURITY_TXT_EXPIRES = "2027-12-01T00:00:00.000Z";

const REPO_URL = "https://github.com/uniteducation-net/web";

export function buildSecurityTxt(): string {
  return [
    // Contacts in order of preference.
    `Contact: ${REPO_URL}/security/advisories/new`,
    "Contact: mailto:hello@uniteducation.net",
    `Expires: ${SECURITY_TXT_EXPIRES}`,
    "Preferred-Languages: en, de",
    `Canonical: ${siteUrl}/.well-known/security.txt`,
    `Policy: ${REPO_URL}/blob/main/SECURITY.md`,
    "",
  ].join("\n");
}
