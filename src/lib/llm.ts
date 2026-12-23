// One place decides which model an AI call uses. Onboarding (/api/chat) always
// uses the free tier (visitors have no keys); the workspace agent resolves per
// session:
//   openrouterKey → OpenRouter, billed to the teacher's own account
//   byokKey       → the chosen provider with the teacher's key
//   else          → the free tier ("AI on us"): the model named in AI_MODEL,
//                   through Cloudflare's AI Gateway with logging off
// Also owns the short model lists (Settings picker) and the wording of
// provider errors: their own bodies never reach the page.

// Server-only module — never import from client components.

import { env } from "cloudflare:workers";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createAI } from "agents/models/ai-sdk";
import {
  APICallError,
  RetryError,
  StreamProviderError,
  type LanguageModel,
} from "ai";
import type { ByokProvider, Session } from "./session";

/** Hard output cap on the free tier — answers stay cheap. */
export const FREE_TIER_MAX_OUTPUT_TOKENS = 2_000;

export type ProviderKind = "openrouter" | "byok" | "gateway";

/** Short lists of low-cost models; the first entry is the default. */
export const OPENROUTER_MODELS = [
  "openai/gpt-5.6-luna",
  "google/gemini-3.5-flash-lite",
  "anthropic/claude-haiku-5.5",
] as const;
export const BYOK_MODELS: Record<ByokProvider, readonly string[]> = {
  openai: ["gpt-5.6-luna", "gpt-5.6-terra"],
  anthropic: ["claude-haiku-5-5", "claude-sonnet-5-6"],
  google: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
};

/** False when the Worker runs without the AI binding. */
export const isFreeAIAvailable = () => Boolean(env.AI && env.AI_MODEL);

/** The free tier's model. */
export function freeModel(): LanguageModel {
  const ai = createAI({
    binding: env.AI,
    id: env.AI_GATEWAY_ID,
    collectLog: false,
  });
  // A thinking model would spend the short output limits on its thoughts.
  return env.AI_MODEL.startsWith("@cf/")
    ? ai(env.AI_MODEL, { chatTemplateKwargs: { enable_thinking: false } })
    : ai(env.AI_MODEL);
}

/** Which provider a session's agent calls will actually use. */
export function activeProvider(session: Session): ProviderKind {
  if (session.openrouterKey) return "openrouter";
  if (session.byokKey) return "byok";
  return "gateway";
}

/** The curated choices for the session's active provider (Settings picker). */
export function modelOptionsFor(session: Session): readonly string[] {
  const provider = activeProvider(session);
  if (provider === "byok") {
    return BYOK_MODELS[session.byokProvider ?? "openai"];
  }
  return provider === "openrouter" ? OPENROUTER_MODELS : [env.AI_MODEL];
}

/** The effective model id: the session's choice if still curated, else the
 *  cheapest default for the active provider. */
export function resolveModelId(session: Session): string {
  const options = modelOptionsFor(session);
  return session.model && options.includes(session.model)
    ? session.model
    : options[0];
}

/**
 * Resolve the model for a workspace request. Falls through to the free
 * tier when the session carries no keys.
 */
export function resolveModel(session: Session): LanguageModel {
  const modelId = resolveModelId(session);

  if (session.openrouterKey) {
    // OpenRouter speaks the chat-completions API (not Responses) — .chat().
    const openrouter = createOpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: session.openrouterKey,
      name: "openrouter",
    });
    return openrouter.chat(modelId);
  }

  if (session.byokKey) {
    switch (session.byokProvider ?? "openai") {
      case "anthropic":
        return createAnthropic({ apiKey: session.byokKey })(modelId);
      case "google":
        return createGoogle({ apiKey: session.byokKey })(modelId);
      default:
        return createOpenAI({ apiKey: session.byokKey })(modelId);
    }
  }

  return freeModel();
}

/** Longest silence before an answer counts as failed. */
export const ANSWER_TIMEOUT_MS = 90_000;

function statusCodeOf(error: unknown): number | undefined {
  if (APICallError.isInstance(error) || StreamProviderError.isInstance(error)) {
    return error.statusCode;
  }
  if (RetryError.isInstance(error)) return statusCodeOf(error.lastError);
  return undefined;
}

/**
 * Friendly one-liners for provider errors. Never pass on their bodies: they
 * can repeat the request, parts of a key or quota links.
 */
export function friendlyProviderError(
  error: unknown,
  provider: ProviderKind,
): string {
  const status = statusCodeOf(error);
  console.error("ai call failed:", {
    provider,
    status,
    name: error instanceof Error ? error.name : typeof error,
  });
  if (provider !== "gateway" && (status === 401 || status === 403)) {
    return "Your key seems invalid — update it in Settings.";
  }
  if (status === 429) {
    return "The assistant is busy — try again in a moment.";
  }
  return "The assistant couldn't answer just now — please try again.";
}
