import type { UIMessageChunk } from "ai";
import { describe, expect, it } from "vitest";
import { EMPTY_ANSWER, reportEmptyAnswer } from "./empty-answer";

async function run(chunks: UIMessageChunk[], answered?: () => boolean) {
  const out: UIMessageChunk[] = [];
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  }).pipeThrough(reportEmptyAnswer(answered));
  await stream.pipeTo(
    new WritableStream({
      write(chunk) {
        out.push(chunk);
      },
    }),
  );
  return out;
}

const text = (delta: string): UIMessageChunk => ({
  type: "text-delta",
  id: "1",
  delta,
});
const step: UIMessageChunk = { type: "start-step" };
const note = { type: "error", errorText: EMPTY_ANSWER };

describe("reportEmptyAnswer", () => {
  it("leaves an answer alone", async () => {
    expect(await run([step, text("Hi")])).toEqual([step, text("Hi")]);
  });

  it("reports an answer without text, or with blanks only", async () => {
    expect((await run([step])).at(-1)).toEqual(note);
    expect((await run([step, text(" \n")])).at(-1)).toEqual(note);
  });

  it("looks at the last step only", async () => {
    expect((await run([step, text("Let me look"), step])).at(-1)).toEqual(note);
  });

  it("adds nothing after an error, or when something else was shown", async () => {
    const error: UIMessageChunk = { type: "error", errorText: "Broken" };
    expect(await run([step, error])).toEqual([step, error]);
    expect(await run([step], () => true)).toEqual([step]);
  });
});
