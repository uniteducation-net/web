import { describe, expect, it } from "vitest";
import { secureAddress } from "./security-headers";

describe("secureAddress", () => {
  it.each([
    [
      "http://uniteducation.net/en/about?a=1",
      "https://uniteducation.net/en/about?a=1",
    ],
    ["http://uniteducation.net//evil.example", "https://uniteducation.net//evil.example"],
    ["https://uniteducation.net/en", null],
    ["http://localhost:3000/en", null],
  ])("%s → %s", (from, to) => {
    expect(secureAddress(new URL(from))).toBe(to);
  });
});
