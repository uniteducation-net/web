import { beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  // session.ts derives its key lazily (per call), so stubbing here — after
  // the hoisted imports — is fine. 32 bytes as hex, same as production.
  vi.stubEnv("SESSION_SECRET", "a".repeat(64));
});

import {
  sanitizeNext,
  sealAuthNext,
  unsealAuthNext,
} from "@/lib/session";

describe("sanitizeNext", () => {
  it("keeps same-site paths", () => {
    expect(sanitizeNext("/workspace/template")).toBe("/workspace/template");
    expect(sanitizeNext("/workspace")).toBe("/workspace");
  });

  it("rejects absolute URLs and protocol-relative paths", () => {
    expect(sanitizeNext("https://evil.example")).toBe("/workspace");
    expect(sanitizeNext("//evil.example")).toBe("/workspace");
  });

  it("rejects paths the URL parser turns into another host", () => {
    // WHATWG URL parsing reads "\" as "/" and strips tab/newline, so each of
    // these would otherwise redirect to //evil.example.
    expect(sanitizeNext("/\\evil.example")).toBe("/workspace");
    expect(sanitizeNext("/\\\\evil.example/x")).toBe("/workspace");
    expect(sanitizeNext("/\t/evil.example")).toBe("/workspace");
    expect(sanitizeNext("/\n/evil.example")).toBe("/workspace");
  });

  it("rejects dot segments that normalise to a protocol-relative path", () => {
    for (const input of [
      "/.//evil.example",
      "/a/..//evil.example",
      "/..//evil.example",
      "/%2e%2e//evil.example",
      "/./\\evil.example",
      "/.//",
    ]) {
      expect(sanitizeNext(input)).toBe("/workspace");
    }
  });

  it("never returns anything that resolves off-origin", () => {
    const base = "https://uniteducation.net";
    const pieces = ["/", "//", "\\", ".", "..", "%2e", "%2f", "%5c", "\t", "\n", "evil.example", "@", ":", "?", "#"];
    // Every 1–4 piece combination starting with "/".
    const inputs: string[] = [];
    const build = (prefix: string, depth: number) => {
      inputs.push(prefix);
      if (depth === 0) return;
      for (const p of pieces) build(prefix + p, depth - 1);
    };
    build("/", 4);
    for (const input of inputs) {
      const out = sanitizeNext(input);
      expect(new URL(out, base).origin, `${JSON.stringify(input)} → ${out}`).toBe(base);
    }
  });

  it("keeps query strings and fragments on in-app paths", () => {
    expect(sanitizeNext("/workspace/auth-complete?connect=wrong-account")).toBe(
      "/workspace/auth-complete?connect=wrong-account",
    );
    expect(sanitizeNext("/workspace?x=1#h")).toBe("/workspace?x=1#h");
  });

  it("falls back for missing or relative values", () => {
    expect(sanitizeNext(null)).toBe("/workspace");
    expect(sanitizeNext(undefined)).toBe("/workspace");
    expect(sanitizeNext("")).toBe("/workspace");
    expect(sanitizeNext("workspace")).toBe("/workspace");
  });
});

describe("auth_next seal/unseal", () => {
  it("round-trips a next path", async () => {
    const sealed = await sealAuthNext("/workspace/auth-complete");
    await expect(unsealAuthNext(sealed)).resolves.toBe(
      "/workspace/auth-complete",
    );
  });

  it("rejects garbage and tampered values", async () => {
    await expect(unsealAuthNext("not-a-jwt")).resolves.toBeNull();
    const sealed = await sealAuthNext("/workspace");
    const tampered = `${sealed.slice(0, -2)}${sealed.endsWith("aa") ? "bb" : "aa"}`;
    await expect(unsealAuthNext(tampered)).resolves.toBeNull();
  });

  it("rejects an expired cookie", async () => {
    vi.useFakeTimers();
    try {
      const sealed = await sealAuthNext("/workspace");
      vi.advanceTimersByTime(11 * 60 * 1000); // past the 10-minute TTL
      await expect(unsealAuthNext(sealed)).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
