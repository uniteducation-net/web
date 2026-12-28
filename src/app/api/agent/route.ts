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
  ANSWER_TIMEOUT_MS,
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
import { logError } from "@/lib/log";
import { guardRequest } from "@/lib/request-guard";
import { refuseUnnamedWorkspace } from "@/lib/unnamed-workspace";
import { reportEmptyAnswer } from "@/lib/empty-answer";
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

const LIMIT_REACHED =
  "Free daily limit reached — add your own key in Settings ⚙ to keep going.";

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
    workspace: session.repo,
  });
  if (refused) return refused;
  const { installationId, repo } = session;
  const unnamed = await refuseUnnamedWorkspace(
    req,
    installationId,
    repo,
  ).catch((error) => {
    logError("agent workspace check failed", error);
    return refuse(503, "github_unavailable", "GitHub isn't answering right now — please try again in a moment.");
  });
  if (unnamed) return unnamed;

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

  const inputTokens = Math.ceil((size + AGENT_SYSTEM_PROMPT.length) / 4);
  const allowance = await allowanceForLogin(session.user.login);
  const meter = free
    ? await allowance.open(inputTokens + FREE_TIER_MAX_OUTPUT_TOKENS)
    : null;
  if (free && !meter) {
    return answerWithNote(LIMIT_REACHED);
  }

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
          async ({ steps }) => {
            if (!meter) return false;
            const last = steps[steps.length - 1];
            const next =
              (last.usage.totalTokens ?? inputTokens) +
              Math.ceil(JSON.stringify(last.toolResults).length / 4) +
              FREE_TIER_MAX_OUTPUT_TOKENS;
            return !(await meter.another(next));
          },
        ],
        timeout: { chunkMs: ANSWER_TIMEOUT_MS },
        ...(free ? { maxOutputTokens: FREE_TIER_MAX_OUTPUT_TOKENS } : {}),
        onStepEnd: ({ usage }) => meter?.add(usage.totalTokens),
        onEnd: () => {
          if (meter) waitUntil(meter.close());
        },
        // Without this the SDK logs the raw error, request included. The
        // stream below reports it.
        onError: () => {
          if (meter) waitUntil(meter.close());
        },
      });

      writer.merge(
        toUIMessageStream({
          stream: result.stream,
          tools,
          sendReasoning: !free,
          onError,
        }).pipeThrough(
          // The allowance note below is an answer too.
          reportEmptyAnswer(() => Boolean(meter?.exhausted)),
        ) as ReadableStream<InferUIMessageChunk<AgentUIMessage>>,
      );
      if (!meter) return;
      const reason = await result.finishReason.then(
        (value) => value,
        () => null, // reported through onError
      );
      if (reason === "tool-calls" && meter.exhausted) {
        const id = "allowance";
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: LIMIT_REACHED });
        writer.write({ type: "text-end", id });
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}
