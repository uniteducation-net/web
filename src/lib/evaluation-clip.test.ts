import { describe, expect, it } from "vitest";

import { MAX_EVALUATION_TEXT_CHARS, clipEvaluationText } from "./evaluation";

describe("clipEvaluationText", () => {
  it("leaves normal profiles untouched", () => {
    const text = "## Profile\n- Age group: 8-10\n\nLatest reflection: went well";
    expect(clipEvaluationText(text)).toBe(text);
  });

  it("caps oversized text and keeps both the start and the latest part", () => {
    const text = `START${"x".repeat(200_000)}Latest reflection: END`;
    const clipped = clipEvaluationText(text);
    expect(clipped.length).toBeLessThanOrEqual(MAX_EVALUATION_TEXT_CHARS);
    expect(clipped.startsWith("START")).toBe(true);
    expect(clipped.endsWith("Latest reflection: END")).toBe(true);
    expect(clipped).toContain("[…]");
  });

  it("respects a custom limit", () => {
    expect(clipEvaluationText("a".repeat(50), 20).length).toBeLessThanOrEqual(20);
  });
});
