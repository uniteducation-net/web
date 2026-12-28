import { describe, expect, it, vi } from "vitest";
import { appendProgress } from "./agent";
import { splitFrontmatter } from "./frontmatter";
import { decodeText } from "./github";
import { readJson } from "./read-json";
import { signToken, verifyToken } from "./server-key";

describe("splitFrontmatter", () => {
  it("puts back together exactly what it took apart", () => {
    for (const file of [
      "---\ncategory: 1.3\n---\n\n# Step\n",
      "---\r\ncategory: 1.3\r\n---\r\n# Step",
      "---\n---\n",
      "# No header\n\n---\n\nmore\n\n---\n",
      "---\nnever closed\n",
      "",
    ]) {
      const { header, body } = splitFrontmatter(file);
      expect(header + body).toBe(file);
    }
  });

  it("takes only a header at the start", () => {
    expect(splitFrontmatter("---\na: 1\n---\n\n# Step").body).toBe("# Step");
    expect(splitFrontmatter("# T\n\n---\na\n---\n").header).toBe("");
  });

  it("hides nothing of a step file that the earlier editor changed", () => {
    const file =
      "---\n\n## category: 1.3\nresource: 20-resources/20\\_links/a.md\n\n# Step 1\n\nMy notes\n\n---\n\nWhen you've tried it…\n";
    expect(splitFrontmatter(file)).toEqual({ header: "", body: file });
  });
});

describe("decodeText", () => {
  it("reads UTF-8 with GitHub's line breaks in the base64", () => {
    const base64 = Buffer.from("Grüße 👋").toString("base64");
    expect(decodeText(`${base64.slice(0, 5)}\n${base64.slice(5)}\n`)).toBe(
      "Grüße 👋",
    );
  });

  it("refuses what isn't text instead of destroying it", () => {
    expect(() =>
      decodeText(Buffer.from([0x89, 0x50, 0xff, 0x00]).toString("base64")),
    ).toThrow(/isn't a text file/);
  });
});

describe("appendProgress", () => {
  it("adds one section and keeps everything written by hand", () => {
    const profile = "# Ada\n\nMy own notes.\n";
    const once = appendProgress(profile, "went\nwell", "group work");
    const twice = appendProgress(once, "ok", "more");
    expect(once.startsWith(profile.trimEnd())).toBe(true);
    expect(once).toContain("went well");
    expect(twice.match(/## Progress log/g)).toHaveLength(1);
    expect(twice.indexOf("went well")).toBeLessThan(twice.indexOf("more"));
  });
});

describe("readJson", () => {
  const read = (body: string, max = 100) =>
    readJson(new Request("https://x.org", { method: "POST", body }), max);

  it("reads up to the limit and nothing broken", async () => {
    expect(await read('{"a":"ü"}')).toEqual({ a: "ü" });
    expect(await read("{")).toBeNull();
    expect(await read(JSON.stringify("x".repeat(200)))).toBeNull();
  });
});

describe("tokens", () => {
  it("can't be used for another purpose or with another key", async () => {
    vi.stubEnv("SESSION_SECRET", "ab".repeat(32));
    const token = await signToken("human", { sub: "me" }, 60);
    expect((await verifyToken("human", token))?.sub).toBe("me");
    expect(await verifyToken("oauth-state", token)).toBeNull();
    expect(await verifyToken("human", undefined)).toBeNull();
    vi.stubEnv("SESSION_SECRET", "cd".repeat(32));
    expect(await verifyToken("human", token)).toBeNull();
    vi.unstubAllEnvs();
  });
});
