import { afterEach, describe, expect, it, vi } from "vitest";

let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
vi.mock("botid/server", () => ({
  checkBotId: async () => ({ isBot: false }),
}));

import { isBotRequest } from "./botid";

const withHeaders = (init: Record<string, string>) => {
  requestHeaders = new Headers(init);
};

afterEach(() => {
  requestHeaders = new Headers();
});

describe("isBotRequest — cross-origin guard", () => {
  it("allows same-origin browser requests", async () => {
    withHeaders({ "sec-fetch-site": "same-origin", host: "uniteducation.net" });
    await expect(isBotRequest()).resolves.toBe(false);
  });

  it("blocks cross-site and same-site browser requests", async () => {
    withHeaders({ "sec-fetch-site": "cross-site", host: "uniteducation.net" });
    await expect(isBotRequest()).resolves.toBe(true);
    withHeaders({ "sec-fetch-site": "same-site", host: "uniteducation.net" });
    await expect(isBotRequest()).resolves.toBe(true);
  });

  it("falls back to Origin vs host without Fetch Metadata", async () => {
    withHeaders({ origin: "https://evil.example", host: "uniteducation.net" });
    await expect(isBotRequest()).resolves.toBe(true);
    withHeaders({
      origin: "https://uniteducation.net",
      "x-forwarded-host": "uniteducation.net",
      host: "internal.vercel",
    });
    await expect(isBotRequest()).resolves.toBe(false);
  });

  it("lets non-browser clients through to the BotID check", async () => {
    withHeaders({ host: "uniteducation.net" });
    await expect(isBotRequest()).resolves.toBe(false);
  });
});
