import { waitUntil } from "cloudflare:workers";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type InferUIMessageChunk,
  type UIMessage,
} from "ai";
import {
  ONBOARDING_SYSTEM_PROMPT,
  READ_ANSWERS_PROMPT,
  ASKED_TWICE_SUFFIX,
  WRAP_UP_SUFFIX,
  createProfileStreamFilter,
  hasAskedTwice,
  interviewTranscript,
  parseAnswers,
} from "@/lib/onboarding";
import type { OnboardingUIMessage } from "@/app/(app)/workspace/start/_lib/onboarding-chat";
import { freeModel, ANSWER_TIMEOUT_MS, friendlyProviderError, isFreeAIAvailable } from "@/lib/llm";
import { readJson } from "@/lib/read-json";
import { guardRequest } from "@/lib/request-guard";
import { reportEmptyAnswer } from "@/lib/empty-answer";
import { sanitizeUIMessages } from "@/lib/ui-message-guard";
import { allowanceForVisitor } from "@/lib/usage";

// Cost guard: past this many messages the interviewer is told to wrap up
// immediately and emit whatever partial profile it has (nulls for missing
// fields). Still exactly one model call.
const MAX_MESSAGES = 16;

// This route is anonymous and spends our AI budget, and both message count and
// content come from the browser, so cap them hard, whatever the wrap-up above.
const HARD_MAX_MESSAGES = 64;
const MAX_INPUT_CHARS = 64_000; // ≈16k tokens worst case, way past a real interview
const MAX_BODY_BYTES = 512_000;
const MAX_OUTPUT_TOKENS = 400; // interview replies are short

// Reading the answers out of an unfinished interview: somebody is waiting.
const MAX_ANSWERS_TOKENS = 800;
const ANSWERS_TIMEOUT_MS = 8_000;

const refuse = (status: number, error: string, message: string) =>
  Response.json({ error, message }, { status });

export async function POST(req: Request) {
  const refused = await guardRequest(req, {
    route: "chat",
    rate: "normal",
    human: true,
  });
  if (refused) return refused;

  if (!isFreeAIAvailable()) {
    return refuse(
      503,
      "ai_unavailable",
      "The chat isn't available right now. You can go straight to your workspace and fill in your profile there.",
    );
  }

  const body = (await readJson(req, MAX_BODY_BYTES)) as {
    messages?: UIMessage[];
    /** Don't go on talking: return the answers given so far. */
    readAnswers?: boolean;
  } | null;
  if (!Array.isArray(body?.messages)) {
    return refuse(400, "bad_request", "That message couldn't be read — please try again.");
  }
  // Text-only history: no client-supplied media URLs, tool approvals or
  // system messages (lib/ui-message-guard.ts).
  const messages = sanitizeUIMessages(body.messages);
  if (messages.length === 0) {
    return refuse(400, "bad_request", "That message couldn't be read — please try again.");
  }

  const size = JSON.stringify(messages).length;
  if (messages.length > HARD_MAX_MESSAGES || size > MAX_INPUT_CHARS) {
    return refuse(
      413,
      "chat_too_long",
      "This conversation has grown too long — reload the page to start again, or go to your workspace now.",
    );
  }

  const readAnswers = body.readAnswers === true;
  const system = readAnswers
    ? READ_ANSWERS_PROMPT
    : messages.length > MAX_MESSAGES
      ? ONBOARDING_SYSTEM_PROMPT + WRAP_UP_SUFFIX
      : hasAskedTwice(messages)
        ? ONBOARDING_SYSTEM_PROMPT + ASKED_TWICE_SUFFIX
        : ONBOARDING_SYSTEM_PROMPT;

  const allowance = await allowanceForVisitor(req.headers);
  const meter = await allowance.open(
    Math.ceil((size + system.length) / 4) +
      (readAnswers ? MAX_ANSWERS_TOKENS : MAX_OUTPUT_TOKENS),
  );
  if (!meter) {
    return refuse(
      429,
      "daily_limit",
      "Today's free chat allowance is used up. You can go to your workspace now, or come back tomorrow.",
    );
  }

  if (readAnswers) {
    try {
      const reading = streamText({
        model: freeModel(),
        system,
        prompt: interviewTranscript(messages),
        maxOutputTokens: MAX_ANSWERS_TOKENS,
        maxRetries: 0,
        abortSignal: AbortSignal.any([
          req.signal,
          AbortSignal.timeout(ANSWERS_TIMEOUT_MS),
        ]),
        onStepEnd: ({ usage }) => meter.add(usage.totalTokens),
        onError: () => {}, // thrown below, without the SDK logging the text
      });
      return Response.json({ profile: parseAnswers(await reading.text) });
    } catch (error) {
      return refuse(
        502,
        "answers_unavailable",
        friendlyProviderError(error, "gateway"),
      );
    } finally {
      waitUntil(meter.close());
    }
  }

  const result = streamText({
    model: freeModel(),
    system,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    messages: await convertToModelMessages(messages),
    abortSignal: req.signal,
    timeout: { chunkMs: ANSWER_TIMEOUT_MS },
    onStepEnd: ({ usage }) => meter.add(usage.totalTokens),
    onEnd: () => waitUntil(meter.close()),
    onError: () => waitUntil(meter.close()),
  });

  const stream = createUIMessageStream<OnboardingUIMessage>({
    execute({ writer }) {
      let profileSent = false;
      // Strip the ```profile block from the visible text and re-emit it as a
      // persistent `data-profile` part (id => reconciled into message.parts),
      // which is what lights up the save button on the client (05 step 5).
      const filter = createProfileStreamFilter((profile) => {
        profileSent = true;
        writer.write({
          type: "data-profile",
          id: "profile",
          data: { complete: true, profile },
        });
      });
      writer.merge(
        toUIMessageStream({
          stream: result.stream,
          sendReasoning: false,
          onError: (error) => friendlyProviderError(error, "gateway"),
        })
          .pipeThrough(filter)
          .pipeThrough(reportEmptyAnswer(() => profileSent)) as ReadableStream<InferUIMessageChunk<OnboardingUIMessage>>,
      );
    },
    onError: (error) => friendlyProviderError(error, "gateway"),
  });

  return createUIMessageStreamResponse({ stream });
}
