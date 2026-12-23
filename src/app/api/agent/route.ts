// 11 — the workspace agent endpoint. Session-gated (401/409 like the other
// workspace routes): the assistant from onboarding, now with repo read/write
// tools (lib/agent.ts) executed server-side against the session's
// installation token. stopWhen caps tool-call rounds at 8 so read→edit→write
// chains can't run away. After every writeFile tool result the stream emits
// a transient `data-files-changed` part (11 step 5) so the panel refreshes
// the tree (09) and preview (10).
// Plan: docs/plans/icm-workspace-plan/11-agent-panel.md

import { waitUntil } from "cloudflare:workers";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type InferUIMessageChunk,
} from "ai";
import { getSession } from "@/lib/session";
import {
  activeProvider,
  friendlyProviderError,
  FREE_TIER_MAX_OUTPUT_TOKENS,
  isFreeAIAvailable,
  resolveModel,
} from "@/lib/llm";
import {
  AGENT_MAX_STEPS,
  AGENT_SYSTEM_PROMPT,
  createWorkspaceTools,
} from "@/lib/agent";
import type { AgentUIMessage } from "@/components/workspace/agent-chat";
import { readJson } from "@/lib/read-json";
import { guardRequest } from "@/lib/request-guard";
import { sanitizeUIMessages } from "@/lib/ui-message-guard";
import { allowanceForLogin } from "@/lib/usage";

// Per-request size guards. Message count matches /api/workspace/save-chat
// (500). The free tier gets save-chat's 500k characters plus headroom for the
// next turn; sessions with their own key spend their own money.
const MAX_AGENT_MESSAGES = 500;
const MAX_FREE_INPUT_CHARS = 600_000;
const MAX_OWN_KEY_INPUT_CHARS = 3_000_000;
const MAX_BODY_BYTES = 8_000_000;

const refuse = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status });

/** A readable line inside the chat; the conversation stays intact. */
function answerWithNote(errorText: string): Response {
  const stream = createUIMessageStream<AgentUIMessage>({
    execute({ writer }) {
      writer.write({ type: "error", errorText });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return refuse(401, "not_authenticated", "You've been logged out — please log in again.");
  }
  if (!session.installationId || !session.repo) {
    // The /workspace guard normally prevents this state entirely.
    return refuse(409, "no_workspace", "Your workspace isn't connected — please reload the page.");
  }

  const refused = await guardRequest(req, {
    route: "agent",
    rate: "normal",
    login: session.user.login,
  });
  if (refused) return refused;

  // Sessions with their own key spend their own money; only the free tier
  // needs our AI and counts against the daily allowance.
  const provider = activeProvider(session);
  const free = provider === "gateway";
  if (free && !isFreeAIAvailable()) {
    return refuse(
      503,
      "ai_unavailable",
      "The free assistant isn't available right now — try again later, or add your own key in Settings ⚙.",
    );
  }

  const body = (await readJson(req, MAX_BODY_BYTES)) as {
    messages?: AgentUIMessage[];
  } | null;
  if (!Array.isArray(body?.messages)) {
    return refuse(400, "bad_request", "That message couldn't be read — please try again.");
  }
  // Drops client-supplied media URLs, forged tool approvals and system
  // messages; real tool-call history is kept (lib/ui-message-guard.ts).
  const messages = sanitizeUIMessages(body.messages);
  if (messages.length === 0) {
    return refuse(400, "bad_request", "That message couldn't be read — please try again.");
  }

  const size = JSON.stringify(messages).length;
  if (
    messages.length > MAX_AGENT_MESSAGES ||
    size > (free ? MAX_FREE_INPUT_CHARS : MAX_OWN_KEY_INPUT_CHARS)
  ) {
    return answerWithNote(
      "This conversation has grown too long — start a new chat to keep going.",
    );
  }

  const allowance = await allowanceForLogin(session.user.login);
  const meter = free
    ? await allowance.open(
        Math.ceil((size + AGENT_SYSTEM_PROMPT.length) / 4) +
          FREE_TIER_MAX_OUTPUT_TOKENS,
      )
    : null;
  if (free && !meter) {
    return answerWithNote(
      "Free daily limit reached — add your own key in Settings ⚙ to keep going.",
    );
  }

  const { installationId, repo } = session;
  const onError = (error: unknown) => friendlyProviderError(error, provider);

  const stream = createUIMessageStream<AgentUIMessage>({
    onError,
    async execute({ writer }) {
      const tools = createWorkspaceTools({
        installationId,
        owner: repo.owner,
        repo: repo.name,
        allowance,
        // After a write lands in the repo, tell the client which paths
        // changed. Transient: a signal, never part of the transcript.
        onWrite: (path) => {
          writer.write({
            type: "data-files-changed",
            data: { paths: [path] },
            transient: true,
          });
        },
      });

      const result = streamText({
        model: resolveModel(session),
        system: AGENT_SYSTEM_PROMPT,
        messages: await convertToModelMessages(messages, {
          tools,
          // A stream cut short mid-tool-call must not make the next send fail.
          ignoreIncompleteToolCalls: true,
        }),
        tools,
        abortSignal: req.signal,
        // Every step sends the whole conversation again, so the free tier also
        // stops as soon as the allowance runs out.
        stopWhen: [
          isStepCount(AGENT_MAX_STEPS),
          () => meter?.exhausted ?? false,
        ],
        ...(free ? { maxOutputTokens: FREE_TIER_MAX_OUTPUT_TOKENS } : {}),
        ...(meter
          ? {
              onStepEnd: ({ usage }) => meter.add(usage.totalTokens),
              onEnd: () => waitUntil(meter.close()),
              onError: () => waitUntil(meter.close()),
            }
          : {}),
      });

      writer.merge(
        toUIMessageStream({
          stream: result.stream,
          tools,
          onError,
        }) as ReadableStream<InferUIMessageChunk<AgentUIMessage>>,
      );
    },
  });

  return createUIMessageStreamResponse({ stream });
}
