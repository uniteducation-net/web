import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { guardRequest, isCrossOrigin } from "./request-guard";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => void jar.set(name, value),
  }),
}));

const request = (headers: Record<string, string> = {}) =>
  new Request("https://uniteducation.net/api/chat", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.9", ...headers },
  });

const siteverify = vi.fn();
const limit = vi.fn();

beforeEach(() => {
  jar.clear();
  vi.stubEnv("SESSION_SECRET", "ab".repeat(32));
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.stubGlobal("fetch", siteverify);
  vi.spyOn(console, "error").mockImplementation(() => {});
  limit.mockReset().mockResolvedValue({ success: true });
  siteverify
    .mockReset()
    .mockImplementation(async () =>
      Response.json({ success: true, hostname: "uniteducation.net" }),
    );
  for (const name of ["RATE_TIGHT", "RATE_NORMAL", "RATE_WIDE"]) {
    (env as unknown as Record<string, unknown>)[name] = { limit };
  }
});

describe("isCrossOrigin", () => {
  it.each([
    [{ "sec-fetch-site": "same-origin" }, false],
    [{ "sec-fetch-site": "same-site" }, true],
    [{ "sec-fetch-site": "cross-site" }, true],
    [{ "sec-fetch-site": "none" }, true],
    [{ origin: "https://uniteducation.net" }, false],
    [{ origin: "https://evil.example" }, true],
    [{ origin: "null" }, true],
    [{}, false],
  ])("%o → %s", (headers, expected) => {
    expect(isCrossOrigin(request(headers as Record<string, string>))).toBe(
      expected,
    );
  });
});

describe("guardRequest", () => {
  const options = { route: "chat", rate: "normal", human: true } as const;
  const refusal = async (response: Response | null) => [
    response?.status,
    ((await response?.json()) as { error: string } | undefined)?.error,
  ];
  const withToken = (extra = {}) =>
    request({ "X-Turnstile-Token": "token", ...extra });

  it("counts per route and person", async () => {
    await guardRequest(request(), { route: "chat", rate: "wide" });
    expect(limit).toHaveBeenLastCalledWith({ key: "chat:203.0.113.9" });
    await guardRequest(request(), {
      route: "agent",
      rate: "wide",
      login: "ada",
    });
    expect(limit).toHaveBeenLastCalledWith({ key: "agent:ada" });
  });

  it("refuses above the limit before asking Turnstile", async () => {
    limit.mockResolvedValue({ success: false });
    expect(await refusal(await guardRequest(withToken(), options))).toEqual([
      429,
      "rate_limited",
    ]);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("asks for the check once, then remembers it for this address", async () => {
    expect(await refusal(await guardRequest(request(), options))).toEqual([
      403,
      "human_check_required",
    ]);
    expect(await guardRequest(withToken(), options)).toBeNull();
    expect(await guardRequest(request(), options)).toBeNull();
    expect(siteverify).toHaveBeenCalledTimes(1);
    const elsewhere = request({ "cf-connecting-ip": "203.0.113.10" });
    expect((await guardRequest(elsewhere, options))?.status).toBe(403);
  });

  it("refuses a token from another site", async () => {
    siteverify.mockResolvedValue(
      Response.json({ success: true, hostname: "evil.example" }),
    );
    expect(await refusal(await guardRequest(withToken(), options))).toEqual([
      403,
      "human_check_failed",
    ]);
  });

  it("lets Cloudflare's test key count on this machine only", async () => {
    siteverify.mockImplementation(async () =>
      Response.json({
        success: true,
        hostname: "example.com",
        metadata: { result_with_testing_key: true },
      }),
    );
    expect(await refusal(await guardRequest(withToken(), options))).toEqual([
      503,
      "human_check_unavailable",
    ]);
    const local = new Request("http://localhost:3000/api/chat", withToken());
    expect(await guardRequest(local, options)).toBeNull();
  });

  it("stays closed when Turnstile is out of reach or set up wrong", async () => {
    const unavailable = [503, "human_check_unavailable"];
    siteverify.mockRejectedValueOnce(new Error("offline"));
    expect(await refusal(await guardRequest(withToken(), options))).toEqual(
      unavailable,
    );
    siteverify.mockResolvedValueOnce(
      Response.json({
        success: false,
        "error-codes": ["invalid-input-secret"],
      }),
    );
    expect(await refusal(await guardRequest(withToken(), options))).toEqual(
      unavailable,
    );
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await refusal(await guardRequest(withToken(), options))).toEqual(
      unavailable,
    );
  });
});
