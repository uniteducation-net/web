import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FREE_TIER_DAILY_TOKEN_LIMIT as LIMIT,
  allowanceForLogin,
} from "./usage";

/** A counter like the Durable Object, one per name. */
const totals = new Map<string, number>();
const counter = (name: string) => ({
  used: async () => totals.get(name) ?? 0,
  async reserve(tokens: number, limit: number) {
    if ((totals.get(name) ?? 0) >= limit) return false;
    totals.set(name, (totals.get(name) ?? 0) + tokens);
    return true;
  },
  async add(tokens: number) {
    totals.set(name, Math.max(0, (totals.get(name) ?? 0) + tokens));
    return totals.get(name) ?? 0;
  },
});

beforeEach(() => {
  totals.clear();
  vi.stubEnv("SESSION_SECRET", "ab".repeat(32));
  (exports as Record<string, unknown>).UsageCounter = {
    jurisdiction: () => ({ getByName: counter }),
  };
});

describe("daily allowance", () => {
  it("ends at what was really used", async () => {
    const allowance = await allowanceForLogin("ada");
    const meter = await allowance.open(5000);
    expect(await allowance.used()).toBe(5000);
    await meter!.add(1200);
    await meter!.add(300);
    await meter!.close();
    await meter!.close(); // a second end gives nothing back
    expect(await allowance.used()).toBe(1500);
  });

  it("counts beyond the booking and stops at the limit", async () => {
    const allowance = await allowanceForLogin("ada");
    const meter = await allowance.open(1000);
    await meter!.add(LIMIT - 1);
    expect(meter!.exhausted).toBe(false);
    await meter!.add(1);
    expect(meter!.exhausted).toBe(true);
    await meter!.close();
    expect(await allowance.used()).toBe(LIMIT);
    expect(await allowance.open(1)).toBeNull();
  });

  it("charges the estimate when the model doesn't say what it used", async () => {
    const allowance = await allowanceForLogin("ada");
    const meter = await allowance.open(1000);
    await meter!.add(undefined);
    await meter!.add(undefined);
    await meter!.close();
    expect(await allowance.used()).toBe(2000);
  });

  it("belongs to the login, however it is written, and never shows it", async () => {
    await (await allowanceForLogin("Ada")).open(10);
    expect(await (await allowanceForLogin("ada")).used()).toBe(10);
    expect(await (await allowanceForLogin("bob")).used()).toBe(0);
    expect([...totals.keys()].join()).not.toMatch(/ada/i);
  });
});
