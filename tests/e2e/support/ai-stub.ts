// Stands in for the AI binding in the end-to-end tests: answers in the format
// of the real one, from a small script instead of a model.

import { WorkerEntrypoint } from "cloudflare:workers";

interface ChatInput {
  messages: { role: string; content: unknown }[];
  chat_template_kwargs?: { enable_thinking?: boolean };
}

const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part: { text?: string }) => part.text ?? "").join("")
      : "";

const PROFILE = {
  name: "Ada",
  ageGroup: "8 to 10",
  workedWithChildren: "yes",
  background: "engineer",
  teachingWhatWhere: "maths, village school",
  schedule: "two hours a week",
};

const NOTHING = Object.fromEntries(
  Object.keys(PROFILE).map((key) => [key, null]),
);

/** The delta of the answer. "call <tool> <json>" in the chat runs a tool. */
function answer({ messages, chat_template_kwargs }: ChatInput): object {
  if (textOf(messages[0].content).includes("unfinished interview")) {
    const said = textOf(messages[messages.length - 1].content);
    if (said.includes("break the reading")) return { content: "No idea." };
    const name = /I am (\w+)/.exec(said)?.[1] ?? null;
    return {
      content: `\`\`\`json\n${JSON.stringify({ ...NOTHING, name })}\n\`\`\``,
    };
  }
  if (chat_template_kwargs?.enable_thinking !== false)
    return { content: "The model was asked to think." };
  const last = messages[messages.length - 1];
  if (last.role === "tool")
    return { content: `Tool said: ${textOf(last.content)}` };
  const said = textOf(last.content);
  const call = /^call (\w+) ([^]+)$/.exec(said);
  if (call) {
    return {
      tool_calls: [
        {
          index: 0,
          id: `call-${messages.length}`,
          type: "function",
          function: { name: call[1], arguments: call[2] },
        },
      ],
    };
  }
  if (said === "what were you told?") {
    const told = textOf(messages[0].content).includes("question twice");
    return { content: told ? "To move on." : "Nothing special." };
  }
  // What a thinking model does when its thoughts use up the output limit.
  if (said === "say nothing") return { reasoning_content: "Secret thoughts" };
  if (said === "that is all") {
    return {
      content: `Thank you!\n\`\`\`profile\n${JSON.stringify(PROFILE)}\n\`\`\``,
    };
  }
  return { content: `You said: ${said}` };
}

export default class AIStub extends WorkerEntrypoint {
  async run(model: string, input: ChatInput | { questions: unknown }) {
    if ("questions" in input) {
      return {
        answers: {
          primary_need: {
            type: "choice",
            choice: "1.3",
            confidence: 0.9,
            probabilities: { "1.3": 0.94, "1.1": 0.06 },
          },
        },
        usage: { input_tokens: 400, output_tokens: 10 },
      };
    }
    const delta = answer(input);
    const chunk = (body: object) =>
      `data: ${JSON.stringify({
        id: "stub",
        object: "chat.completion.chunk",
        created: 1,
        model,
        ...body,
      })}\n\n`;
    const finish = "tool_calls" in delta ? "tool_calls" : "stop";
    return new Response(
      chunk({
        choices: [{ index: 0, delta: { role: "assistant", ...delta } }],
      }) +
        chunk({ choices: [{ index: 0, delta: {}, finish_reason: finish }] }) +
        chunk({
          choices: [],
          usage: {
            prompt_tokens: 900,
            completion_tokens: 100,
            total_tokens: 1000,
          },
        }) +
        "data: [DONE]\n\n",
      { headers: { "content-type": "text/event-stream" } },
    );
  }
}
