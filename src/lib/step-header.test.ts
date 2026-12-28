import { describe, expect, it } from "vitest";
import { readStepHeader } from "./step-header";

describe("readStepHeader", () => {
  const expected = {
    resource: "20-resources/20_links/oer4schools.md",
    category: "1.3",
  };

  it("reads the header as it was written", () => {
    expect(
      readStepHeader(
        "---\nresource: 20-resources/20_links/oer4schools.md\ncategory: 1.3\n---\n\n# Step 1",
      ),
    ).toEqual(expected);
  });

  it("reads one that the earlier editor changed", () => {
    expect(
      readStepHeader(
        "---\n\n## category: 1.3\nresource: 20-resources/20\\_links/oer4schools.md\n\n# Step 1",
      ),
    ).toEqual(expected);
  });

  it("finds nothing in an ordinary file", () => {
    expect(readStepHeader("# Notes\n\nMy category: none")).toEqual({});
  });
});
