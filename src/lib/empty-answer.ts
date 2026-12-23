// A model can end its answer without a word: it ran out of output tokens
// while thinking, or stopped after a tool call. The visitor would see nothing
// at all, so the stream then ends with a message in the usual error style.

import type { UIMessageChunk } from "ai";

export const EMPTY_ANSWER =
  "The assistant stopped before it answered — please try sending that again.";

/**
 * Passes the stream through. If the last step showed no text and `answered`
 * doesn't say otherwise, an error chunk with `EMPTY_ANSWER` is added.
 */
export function reportEmptyAnswer(
  answered: () => boolean = () => false,
): TransformStream<UIMessageChunk, UIMessageChunk> {
  let settled = false; // text in the current step, or an error already shown
  return new TransformStream({
    transform(chunk, controller) {
      if (chunk.type === "start-step") settled = false;
      if (chunk.type === "text-delta" && chunk.delta.trim()) settled = true;
      if (chunk.type === "error" || chunk.type === "abort") settled = true;
      controller.enqueue(chunk);
    },
    flush(controller) {
      if (!settled && !answered())
        controller.enqueue({ type: "error", errorText: EMPTY_ANSWER });
    },
  });
}
