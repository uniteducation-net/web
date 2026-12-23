import { afterEach, describe, expect, it, vi } from "vitest";

// Fake DNS: public-looking names that resolve to internal addresses — the
// case URL checks alone can't see.
const { A, AAAA } = vi.hoisted(() => {
  const A: Record<string, string[]> = {
  "metadata.attacker.test": ["169.254.169.254"],
  "intranet.attacker.test": ["10.0.0.5"],
  "mixed.attacker.test": ["93.184.215.14", "127.0.0.1"],
  "redirect.attacker.test": ["93.184.215.14"],
  "fine.test": ["93.184.215.14"],
};
const AAAA: Record<string, string[]> = {
  "v6.attacker.test": ["::ffff:127.0.0.1"],
};
  return { A, AAAA };
});

vi.mock("node:dns/promises", () => {
  const from = (records: Record<string, string[]>) => async (name: string) => {
    if (!records[name]) throw new Error("ENOTFOUND");
    return records[name];
  };
  return { resolve4: from(A), resolve6: from(AAAA) };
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

  it("checks the target of a redirect as well", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "https://intranet.attacker.test/" },
      }),
    );
    await expect(
      fetchProviderExcerpt("https://redirect.attacker.test/"),
    ).resolves.toEqual({ text: null, isPdf: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.flat().join(" ")).toMatch(/is not allowed/);
  });

  it("returns the text of a public page", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<style>x</style><p>Hello &amp; welcome</p>", {
        headers: { "content-type": "text/html" },
      }),
    );
    await expect(fetchProviderExcerpt("https://fine.test/")).resolves.toEqual({
      text: "Hello & welcome",
      isPdf: false,
    });
  });
});
