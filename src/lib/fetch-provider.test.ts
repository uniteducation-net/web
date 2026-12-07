import type { LookupAddress } from "node:dns";
import { afterEach, describe, expect, it, vi } from "vitest";

// Fake DNS: public-looking names that resolve to internal addresses — the
// case URL checks alone can't see.
const RECORDS: Record<string, LookupAddress[]> = {
  "metadata.attacker.test": [{ address: "169.254.169.254", family: 4 }],
  "intranet.attacker.test": [{ address: "10.0.0.5", family: 4 }],
  "mixed.attacker.test": [
    { address: "93.184.215.14", family: 4 },
    { address: "127.0.0.1", family: 4 },
  ],
  "v6.attacker.test": [{ address: "::ffff:127.0.0.1", family: 6 }],
};

vi.mock("node:dns", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:dns")>();
  return {
    ...actual,
    lookup: (
      hostname: string,
      _options: unknown,
      callback: (err: Error | null, addresses: LookupAddress[]) => void,
    ) => {
      const records = RECORDS[hostname];
      if (records) callback(null, records);
      else callback(Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" }), []);
    },
  };
});

import { fetchProviderExcerpt } from "./fetch-provider";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fetchProviderExcerpt SSRF guard", () => {
  it.each([
    "https://127.0.0.1/",
    "https://localhost/",
    "https://[::1]/",
    "http://example.com/",
  ])("refuses %s before any request", async (url) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(fetchProviderExcerpt(url)).resolves.toEqual({
      text: null,
      isPdf: false,
    });
    if (url.startsWith("https://")) expect(warn).toHaveBeenCalled();
  });

  it.each([
    "https://metadata.attacker.test/latest/meta-data/",
    "https://intranet.attacker.test/",
    "https://mixed.attacker.test/",
    "https://v6.attacker.test/",
  ])("refuses %s when its DNS answer is internal", async (url) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(fetchProviderExcerpt(url)).resolves.toEqual({
      text: null,
      isPdf: false,
    });
    const logged = warn.mock.calls.map((args) => args.join(" ")).join("\n");
    // The guard's own refusal (not a DNS failure) is what stopped it.
    expect(logged).toMatch(/is not allowed/);
  });
});
