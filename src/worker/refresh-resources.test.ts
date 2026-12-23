import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFirstFill } from "./refresh-resources";

/** The few R2 calls the first fill needs, with their conditions. */
function fakeBucket(existing: Record<string, number> = {}) {
  const objects = new Map(
    Object.entries(existing).map(([key, age], i) => [
      key,
      { etag: `e${i}`, uploaded: new Date(Date.now() - age) },
    ]),
  );
  return {
    head: vi.fn(async (key: string) => objects.get(key) ?? null),
    put: vi.fn(
      async (
        key: string,
        _value: string,
        { onlyIf }: { onlyIf: { etagMatches?: string } },
      ) => {
        const now = objects.get(key);
        if (now?.etag !== onlyIf.etagMatches) return null;
        const next = { etag: crypto.randomUUID(), uploaded: new Date() };
        objects.set(key, next);
        return next;
      },
    ),
  } as unknown as R2Bucket;
}

const SNAPSHOT = "resources/snapshot-v1.json";
const LOCK = "resources/first-fill.lock";
const refresh = vi.fn(async () => {});

describe("createFirstFill", () => {
  beforeEach(() => refresh.mockClear());

  it("does nothing once there is a snapshot, and doesn't ask again", async () => {
    const bucket = fakeBucket({ [SNAPSHOT]: 0 });
    const fill = createFirstFill(refresh);
    await fill(bucket);
    await fill(bucket);
    expect(refresh).not.toHaveBeenCalled();
    expect(bucket.head).toHaveBeenCalledTimes(1);
  });

  it("fills an empty bucket once, however many ask at the same time", async () => {
    const bucket = fakeBucket();
    const here = createFirstFill(refresh);
    const elsewhere = createFirstFill(refresh);
    await Promise.all([here(bucket), here(bucket), elsewhere(bucket)]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("waits after a failed try, then tries again", async () => {
    await createFirstFill(refresh)(fakeBucket({ [LOCK]: 30_000 }));
    expect(refresh).not.toHaveBeenCalled();
    await createFirstFill(refresh)(fakeBucket({ [LOCK]: 180_000 }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
