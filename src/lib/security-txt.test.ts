import { describe, expect, it } from "vitest";

import { SECURITY_TXT_EXPIRES, buildSecurityTxt } from "./security-txt";

const DAY = 24 * 60 * 60 * 1000;

describe("security.txt (RFC 9116)", () => {
  const txt = buildSecurityTxt();
  const fields = txt
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split(": ")[0]);

  it("has the required fields, each Expires/Canonical/Policy once", () => {
    expect(fields).toContain("Contact");
    for (const once of ["Expires", "Preferred-Languages", "Canonical", "Policy"]) {
      expect(fields.filter((f) => f === once)).toHaveLength(1);
    }
  });

  it("uses https or mailto contacts only", () => {
    for (const line of txt.split("\n").filter((l) => l.startsWith("Contact: "))) {
      expect(line).toMatch(/^Contact: (https:\/\/|mailto:)/);
    }
  });

  it("serves a canonical URL under /.well-known/", () => {
    expect(txt).toMatch(/^Canonical: https?:\/\/[^/]+\/\.well-known\/security\.txt$/m);
  });

  it("has an Expires date that is valid, under a year ahead and not about to pass", () => {
    const expires = Date.parse(SECURITY_TXT_EXPIRES);
    expect(Number.isNaN(expires)).toBe(false);
    expect(SECURITY_TXT_EXPIRES).toBe(new Date(expires).toISOString());
    // Renew the date in src/lib/security-txt.ts when this fails.
    expect(expires - Date.now()).toBeGreaterThan(30 * DAY);
    expect(expires - Date.now()).toBeLessThan(366 * DAY);
  });
});
