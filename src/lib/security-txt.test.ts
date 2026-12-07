import { describe, expect, it } from "vitest";

import {
  SECURITY_TXT_VALID_DAYS,
  buildSecurityTxt,
  securityTxtExpires,
} from "./security-txt";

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

  it("sets Expires 120 days after the build, at midnight UTC", () => {
    expect(SECURITY_TXT_VALID_DAYS).toBe(120);
    const now = new Date("2026-12-07T17:30:00.000Z");
    expect(securityTxtExpires(now)).toBe("2027-04-06T00:00:00.000Z");
    expect(buildSecurityTxt(now)).toContain("Expires: 2027-04-06T00:00:00.000Z");
  });

  it("keeps Expires in the future and under a year ahead (RFC 9116)", () => {
    const expires = Date.parse(securityTxtExpires());
    expect(expires - Date.now()).toBeGreaterThan(SECURITY_TXT_VALID_DAYS * DAY - DAY);
    expect(expires - Date.now()).toBeLessThan(366 * DAY);
  });
});
