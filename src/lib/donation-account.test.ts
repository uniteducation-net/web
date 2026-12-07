import { describe, expect, it } from "vitest";

import {
  buildEpcQrPayload,
  donationAccount,
  formatIban,
} from "./donation-account";

/** ISO 13616 mod-97 check — guards against a typo when the account changes. */
const ibanIsValid = (iban: string) => {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  );
  // Digit-by-digit remainder keeps every step within Number precision.
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
};

describe("donationAccount", () => {
  it("has a valid IBAN", () => {
    expect(ibanIsValid(donationAccount.iban)).toBe(true);
  });
});

describe("formatIban", () => {
  it("groups into blocks of four", () => {
    expect(formatIban("DE48120300001209109410")).toBe(
      "DE48 1203 0000 1209 1094 10",
    );
  });
});

describe("buildEpcQrPayload", () => {
  it("builds an amount-less GiroCode with a text reference", () => {
    expect(
      buildEpcQrPayload({
        name: donationAccount.holder,
        iban: donationAccount.iban,
        bic: donationAccount.bic,
        reference: donationAccount.reference,
      }),
    ).toBe(
      [
        "BCD",
        "002",
        "1",
        "SCT",
        "BYLADEM1001",
        "Josephine Gercke",
        "DE48120300001209109410",
        "",
        "",
        "",
        "Donation UnitEd",
      ].join("\n"),
    );
  });

  it("formats an amount and drops trailing empty fields", () => {
    expect(
      buildEpcQrPayload({ name: "A", iban: "de48 1203", amount: 12.5 }),
    ).toBe(["BCD", "002", "1", "SCT", "", "A", "DE481203", "EUR12.50"].join("\n"));
  });

  it("rejects an over-long reference", () => {
    expect(() =>
      buildEpcQrPayload({ name: "A", iban: "DE48", reference: "x".repeat(141) }),
    ).toThrow();
  });
});
