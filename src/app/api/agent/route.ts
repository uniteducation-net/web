// 11 — the workspace agent endpoint. Session-gated (401/409 like the other
// workspace routes): the assistant from onboarding, now with repo read/write
// tools (lib/agent.ts) executed server-side against the session's
// installation token. stopWhen caps tool-call rounds at 8 so read→edit→write
// chains can't run away. After every writeFile tool result the stream emits
// a transient `data-files-changed` part (11 step 5) so the panel refreshes
// the tree (09) and preview (10).
// Plan: docs/plans/icm-workspace-plan/11-agent-panel.md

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
  GATEWAY_MAX_OUTPUT_TOKENS,
  resolveModel,
} from "@/lib/llm";
import {
  FREE_TIER_DAILY_TOKEN_LIMIT,
  getFairUse,
} from "@/lib/fair-use";
import {
  AGENT_MAX_STEPS,
  AGENT_SYSTEM_PROMPT,
  createWorkspaceTools,
} from "@/lib/agent";
import type { AgentUIMessage } from "@/components/workspace/agent-chat";
import { isBotRequest } from "@/lib/botid";
import { sanitizeUIMessages } from "@/lib/ui-message-guard";

// The multi-step tool loop (up to AGENT_MAX_STEPS read→edit→write rounds)
// can outrun the default function budget (99-known-issues #8; Vercel Pro).
export const maxDuration = 300;

// Per-request size guards. Message count matches /api/workspace/save-chat
// (500). Characters: the free tier ("AI on us", our key) gets save-chat's
// 500k plus headroom for the next turn; BYOK/OpenRouter sessions spend their
// own keys, so they only stay under Vercel's 4.5 MB request-body limit.
const MAX_AGENT_MESSAGES = 500;
const MAX_GATEWAY_INPUT_CHARS = 600_000;
const MAX_OWN_KEY_INPUT_CHARS = 3_000_000;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "not_authenticated" }, { status: 401 });
  }
  if (!session.installationId || !session.repo) {
    // The /workspace guard (04) normally prevents this state entirely.
    return Response.json({ error: "no_workspace" }, { status: 409 });
  }

  // BotID after auth (no-op in local dev): unauthenticated traffic never
  // triggers a check.
  if (await isBotRequest()) {
    return Response.json({ error: "access_denied" }, { status: 403 });
  }

  // 13 — provider resolution. BYOK/OpenRouter sessions spend their own keys;
  // the gateway free tier ("AI on us") is the only path that needs our key
  // and the fair-use guard.
  const onGateway = activeProvider(session) === "gateway";
  if (onGateway && !process.env.AI_GATEWAY_API_KEY) {
    return Response.json(
      {
        error:
          "The assistant is not configured yet: AI_GATEWAY_API_KEY is missing. See docs/plans/icm-workspace-plan/01-setup.md.",
      },
      { status: 503 },
    );
  }

  // 13 step 2 — daily free-tier ceiling, checked before the call. A friendly
  // stream error (not an HTTP error) so the chat panel renders it inline and
  // the conversation stays intact; Settings ⚙ is the way out.
  if (onGateway) {
    const fairUse = await getFairUse();
    if (fairUse.tokens >= FREE_TIER_DAILY_TOKEN_LIMIT) {
      const stream = createUIMessageStream<AgentUIMessage>({
        execute({ writer }) {
          writer.write({
            type: "error",
            errorText:
              "Free daily limit reached — add your own key in Settings ⚙ to keep going.",
          });
        },
      });
      return createUIMessageStreamResponse({ stream });
    }
  }

  let messages: AgentUIMessage[];
  try {
    const body = (await req.json()) as { messages?: AgentUIMessage[] };
    if (!Array.isArray(body.messages)) throw new Error("messages missing");
    // Drops client-supplied media URLs, forged tool approvals and system
    // messages; real tool-call history is kept (lib/ui-message-guard.ts).
    messages = sanitizeUIMessages(body.messages);
  } catch {
    return Response.json(
      { error: "Bad request: expected { messages }." },
      { status: 400 },
    );
  }

  const maxInputChars = onGateway
    ? MAX_GATEWAY_INPUT_CHARS
    : MAX_OWN_KEY_INPUT_CHARS;
  if (
    messages.length > MAX_AGENT_MESSAGES ||
    JSON.stringify(messages).length > maxInputChars
  ) {
    // Same shape as the fair-use stop above: a stream error renders as a
    // readable line in the panel (an HTTP error body would show as raw JSON).
    const stream = createUIMessageStream<AgentUIMessage>({
      execute({ writer }) {
        writer.write({
          type: "error",
          errorText:
            "This conversation has grown too long — start a new chat to keep going.",
        });
      },
    });
    return createUIMessageStreamResponse({ stream });
  }

  const { installationId, repo } = session;

  const stream = createUIMessageStream<AgentUIMessage>({
    // 13 step 5 — the same friendly mapping covers errors thrown inside
    // execute (the merged model stream has its own onError below).
    onError: friendlyProviderError,
    async execute({ writer }) {
      // Background evaluations (Jev, inside createNextStep) spend the NGO's
      // gateway key too — collected here and folded into the data-usage part.
      let evalTokens = 0;
      const tools = createWorkspaceTools({
        installationId,
        owner: repo.owner,
        repo: repo.name,
        // 11 step 5 — after a write lands in the repo, tell the client which
        // paths changed. Transient: a signal, never part of the transcript.
        onWrite: (path) => {
          writer.write({
            type: "data-files-changed",
            data: { paths: [path] },
            transient: true,
          });
        },
        onUsage: (tokens) => {
          evalTokens += tokens;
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
        stopWhen: isStepCount(AGENT_MAX_STEPS),
        // 13 step 2 — hard output cap on the free tier only; BYOK/OpenRouter
        // spend is the teacher's own.
        ...(onGateway ? { maxOutputTokens: GATEWAY_MAX_OUTPUT_TOKENS } : {}),
      });

      writer.merge(
        toUIMessageStream({
          stream: result.stream,
          tools,
          // 13 step 5 — friendly one-liners; provider error bodies never
          // reach the UI.
          onError: friendlyProviderError,
        }) as ReadableStream<
          InferUIMessageChunk<AgentUIMessage>
        >,
      );

      // 12 step 6 — fair-use metering for the gateway free tier. Cookies
      // can't be set once streaming starts, so the usage travels as a
      // transient `data-usage` part; the panel posts it to /api/settings,
      // which updates the `fu` counter cookie. Only gateway sessions count —
      // BYOK/OpenRouter spend is the user's own.
      if (onGateway) {
        const usage = await result.usage;
        const totalTokens = (usage.totalTokens ?? 0) + evalTokens;
        if (totalTokens > 0) {
          writer.write({
            type: "data-usage",
            data: { totalTokens },
            transient: true,
          });
        }
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}
