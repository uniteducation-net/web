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

  it("respects a custom limit, even one shorter than the marker", () => {
    expect(clipEvaluationText("a".repeat(50), 20).length).toBeLessThanOrEqual(20);
    for (const max of [0, 1, 5, 7]) {
      expect(clipEvaluationText("a".repeat(50), max).length).toBeLessThanOrEqual(max);
    }
  });

  it("never splits an emoji into a lone surrogate", () => {
    const head = Math.ceil((MAX_EVALUATION_TEXT_CHARS - 7) / 2);
    for (let shift = -2; shift <= 2; shift++) {
      // Put a surrogate pair right across the head cut, then the tail cut.
      const atHead = `${"a".repeat(head - 1 + shift)}😀${"b".repeat(40_000)}`;
      const atTail = `${"a".repeat(40_000)}😀${"b".repeat(head - 1 + shift)}`;
      for (const text of [atHead, atTail]) {
        const clipped = clipEvaluationText(text);
        expect(clipped.isWellFormed()).toBe(true);
        expect(clipped.length).toBeLessThanOrEqual(MAX_EVALUATION_TEXT_CHARS);
      }
    }
    expect(clipEvaluationText("😀😀😀", 3).isWellFormed()).toBe(true);
  });
});
