import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("cloudflare:workers", async (original) => ({
  ...(await original<object>()),
  waitUntil: (promise: Promise<unknown>) => held.push(promise),
}));

import { getInstallationOctokit } from "./github";
import { keepRunning } from "./keep-running";

beforeEach(() => {
  held.length = 0;
});

describe("keepRunning", () => {
  it("holds the whole save, not only its start", async () => {
    let saved = false;
    const route = keepRunning(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      saved = true;
      return new Response("saved");
    });
    void route(new Request("https://uniteducation.net/"));
    expect(held).toHaveLength(1);
    await held[0];
    expect(saved).toBe(true);
  });

  it("passes an error to the caller only", async () => {
    const route = keepRunning(() => Promise.reject(new Error("broken")));
    await expect(
      route(new Request("https://uniteducation.net/")),
    ).rejects.toThrow("broken");
    await expect(held[0]).resolves.toBeUndefined();
  });
});

describe("getInstallationOctokit", () => {
  it("holds the request for a new token, and asks only once", async () => {
    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    vi.stubEnv("GITHUB_APP_ID", "1");
    vi.stubEnv("GITHUB_APP_PRIVATE_KEY", privateKey);
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(new URL(url).pathname);
      return Response.json(
        url.endsWith("/access_tokens")
          ? {
              token: "t",
              expires_at: new Date(Date.now() + 3_600_000).toISOString(),
              permissions: {},
            }
          : { total_count: 0, repositories: [] },
      );
    });

    const octokit = await getInstallationOctokit(7);
    expect(held).toHaveLength(1);
    await held[0];
    expect(asked).toEqual(["/app/installations/7/access_tokens"]);
    await octokit.rest.apps.listReposAccessibleToInstallation();
    expect(asked).toHaveLength(2);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
