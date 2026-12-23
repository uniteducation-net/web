import { describe, expect, it } from "vitest";
import { isUpcoming } from "./events";

const at = (iso: string) => new Date(iso);

describe("isUpcoming", () => {
  it("reads event times as Berlin time, summer and winter", () => {
    const winter = { startDate: "2026-11-14T09:00", endDate: "2026-11-14T16:00" };
    expect(isUpcoming(winter, at("2026-11-14T14:59Z"))).toBe(true);
    expect(isUpcoming(winter, at("2026-11-14T15:01Z"))).toBe(false);
    const summer = { startDate: "2026-06-20T18:00", endDate: "2026-06-20T20:00" };
    expect(isUpcoming(summer, at("2026-06-20T17:59Z"))).toBe(true);
    expect(isUpcoming(summer, at("2026-06-20T18:01Z"))).toBe(false);
  });

  it("keeps an event without an end for its whole day", () => {
    for (const startDate of ["2026-11-14", "2026-11-14T18:00"]) {
      expect(isUpcoming({ startDate }, at("2026-11-14T22:30Z"))).toBe(true);
      expect(isUpcoming({ startDate }, at("2026-11-14T23:30Z"))).toBe(false);
    }
  });
});
