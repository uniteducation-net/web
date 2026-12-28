import { describe, expect, it } from "vitest";
import { blobSha } from "./github";

describe("blobSha", () => {
  it("is what git itself computes", () => {
    // printf 'hello\n' | git hash-object --stdin
    expect(blobSha("hello\n")).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
    // printf 'Grüße' | git hash-object --stdin
    expect(blobSha("Grüße")).toBe("92a168af117eb31cde9c7bdd39faa9e516c2b4d4");
  });
});
