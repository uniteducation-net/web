import { gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "cloudflare:workers";
import { refreshResources } from "../worker/refresh-resources";
import { linkOf } from "./resources-graph";
import { readMarkdownArchive } from "./tarball";

/** One ustar entry. */
function entry(name: string, body: string | Buffer, type = "0"): Buffer {
  const data = Buffer.from(body);
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(data.length.toString(8).padStart(11, "0"), 124);
  header.write(type, 156);
  header.write("ustar", 257);
  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return Buffer.concat([header, padded]);
}
function pax(path: string): Buffer {
  const rest = ` path=${path}\n`;
  let length = Buffer.byteLength(rest) + 2;
  length = Buffer.byteLength(rest) + String(length).length;
  return entry("pax", `${length}${rest}`, "x");
}
const archive = (...entries: Buffer[]) =>
  gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
/** Small chunks, so headers and bodies get split between them. */
const stream = (bytes: Uint8Array) =>
  new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 100)
        controller.enqueue(new Uint8Array(bytes.slice(i, i + 100)));
      controller.close();
    },
  });

describe("linkOf", () => {
  it("reads the address a file describes", () => {
    const file = (url: string) => `---\ntype: link\nurl: ${url}\n---\n# Title`;
    expect(linkOf(file("https://example.org/a"))?.href).toBe(
      "https://example.org/a",
    );
    expect(linkOf(file("javascript:alert(1)"))).toBeNull();
    expect(linkOf(file(""))).toBeNull();
    expect(linkOf("# Title\n\nurl: https://example.org/a")).toBeNull();
  });
});

describe("readMarkdownArchive", () => {
  it("keeps markdown only and strips the top folder", async () => {
    const files = await readMarkdownArchive(
      stream(
        archive(
          entry("r-1/", "", "5"),
          entry("r-1/a.md", "# A"),
          entry("r-1/empty.md", ""),
          entry("r-1/photo.png", "x".repeat(3000)),
          pax("r-1/grün/ü.md"),
          entry("short", "# Ü"),
        ),
      ),
    );
    expect(Object.fromEntries(files)).toEqual({
      "a.md": "# A",
      "empty.md": "",
      "grün/ü.md": "# Ü",
    });
  });

  it("rejects cut-off and broken archives", async () => {
    const whole = gzipSync(entry("r-1/a.md", "x".repeat(2000)).subarray(0, 900));
    await expect(readMarkdownArchive(stream(whole))).rejects.toThrow();
    await expect(
      readMarkdownArchive(stream(Buffer.from("not gzip"))),
    ).rejects.toThrow();
  });
});

describe("refreshResources", () => {
  let object: { body: string; meta: Record<string, string>; etag: string } | null;
  const put = vi.fn();
  const bucket = {
    head: async () => object && { customMetadata: object.meta },
    get: async () =>
      object && {
        body: true,
        etag: object.etag,
        json: async () => JSON.parse(object!.body),
      },
    put: async (
      _key: string,
      body: string,
      options: { customMetadata: Record<string, string> },
    ) => {
      put();
      object = { body, meta: options.customMetadata, etag: String(Math.random()) };
    },
  } as unknown as R2Bucket;

  let github: (url: string, headers: Record<string, string>) => Response;
  beforeEach(() => {
    object = null;
    put.mockClear();
    (env as Record<string, unknown>).RESOURCES = bucket;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
      github(url, init.headers as Record<string, string>),
    );
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  const good = (url: string, headers: Record<string, string>) => {
    if (url.includes("raw.")) return new Response(`text of ${url.split("/").pop()}`);
    if (headers["If-None-Match"] === '"v1"')
      return new Response(null, { status: 304 });
    return new Response(
      new Uint8Array(
        archive(
          entry("r-1/README.md", "# Read me"),
          entry("r-1/20-resources/a.md", "# Alpha\n\nText [[Beta]] [[Nope]]"),
          entry("r-1/20-resources/b.md", "---\ntype: native\n---\n# Beta"),
        ),
      ),
      { headers: { etag: '"v1"' } },
    );
  };

  it("stores one finished snapshot and leaves it alone while unchanged", async () => {
    github = good;
    await refreshResources(bucket);
    const stored = JSON.parse(object!.body);
    expect(stored.data.links).toEqual([
      { source: "20-resources/a.md", target: "20-resources/b.md" },
    ]);
    expect(stored.data.unresolvedLinks).toBe(1);
    expect(stored.icm.skill).toBe("text of SKILL.md");

    await refreshResources(bucket);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("keeps the last good snapshot when GitHub fails", async () => {
    github = good;
    await refreshResources(bucket);
    const before = object!.body;
    github = () => new Response("down", { status: 503 });
    await expect(refreshResources(bucket)).rejects.toThrow("503");
    github = () => new Response(new Uint8Array(archive(entry("r/x.png", "x"))));
    await expect(refreshResources(bucket)).rejects.toThrow("no markdown");
    expect(object!.body).toBe(before);
  });

  it("adds the method reference later when it was missing", async () => {
    github = (url, headers) =>
      url.includes("raw.") ? new Response("", { status: 500 }) : good(url, headers);
    await refreshResources(bucket);
    expect(JSON.parse(object!.body).icm).toBeNull();
    github = good;
    await refreshResources(bucket);
    const stored = JSON.parse(object!.body);
    expect(stored.icm.core).toBe("text of core.md");
    expect(stored.data.docs).toHaveLength(3);
  });
});
