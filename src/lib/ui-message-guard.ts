// Server-side clean-up of the chat history a browser posts to /api/chat and
// /api/agent. Both UIs only ever send text, and the server's own replies only
// contain text, reasoning, step markers, data parts and plain tool calls —
// so anything else in the posted history was crafted by hand:
//
// - `file` / `reasoning-file` parts: a remote URL here is fetched by the AI
//   Gateway (or by us, for BYOK models) and billed as media tokens, turning a
//   tiny request into a huge one and slipping past the input-size caps.
// - tool parts carrying an approval (`approval-requested`/`-responded`,
//   `output-denied`): no tool here uses needsApproval, and the AI SDK runs an
//   "approved" tool call with the posted arguments before the model is even
//   called — outside the step cap and the model's own judgement.
// - roles other than user/assistant (e.g. an injected system message).

import type { UIMessage } from "ai";

const ALLOWED_ROLES = new Set(["user", "assistant"]);
const MEDIA_PART_TYPES = new Set(["file", "reasoning-file"]);
const APPROVAL_STATES = new Set([
  "approval-requested",
  "approval-responded",
  "output-denied",
]);

type LoosePart = { type?: unknown; state?: unknown; approval?: unknown };

function isTrustedPart(part: unknown): boolean {
  if (!part || typeof part !== "object") return false;
  const { type, state, approval } = part as LoosePart;
  if (typeof type !== "string") return false;
  if (MEDIA_PART_TYPES.has(type)) return false;
  if (approval != null) return false;
  if (typeof state === "string" && APPROVAL_STATES.has(state)) return false;
  return true;
}

/** Drops untrusted parts (and messages left empty) from posted history. */
export function sanitizeUIMessages<T extends UIMessage>(messages: T[]): T[] {
  return messages
    .filter(
      (message) =>
        message &&
        typeof message === "object" &&
        ALLOWED_ROLES.has(message.role) &&
        Array.isArray(message.parts),
    )
    .map((message) => ({
      ...message,
      parts: message.parts.filter(isTrustedPart),
    }))
    .filter((message) => message.parts.length > 0);
}
