import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { hasAskedTwice } from "./onboarding";

/** A conversation, beginning with the assistant. */
const talk = (...texts: string[]): UIMessage[] =>
  texts.map((text, i) => ({
    id: String(i),
    role: i % 2 === 0 ? "assistant" : "user",
    parts: [{ type: "text", text }],
  }));

const BACKGROUND =
  "Das ist viel Erfahrung! Könnten Sie Ihren bisherigen Arbeits- oder akademischen Hintergrund kurz beschreiben?";
const BACKGROUND_AGAIN =
  "Verstanden. Um alles richtig einzustellen: Könnten Sie mir Ihren bisherigen Arbeits- oder akademischen Hintergrund kurz beschreiben?";
const SCHEDULE = "Danke! Wie viel Zeit haben Sie pro Woche für UnitEd?";

describe("hasAskedTwice", () => {
  it("notices a question that comes back in nearly the same words", () => {
    expect(
      hasAskedTwice(talk(BACKGROUND, "Zwei Stunden", BACKGROUND_AGAIN, "Ja")),
    ).toBe(true);
  });

  it("still knows it after another question", () => {
    expect(
      hasAskedTwice(
        talk(BACKGROUND, "a", BACKGROUND_AGAIN, "b", SCHEDULE, "c"),
      ),
    ).toBe(true);
  });

  it("lets the six questions of a normal interview pass", () => {
    const english = [
      "Six quick questions, one at a time — first: what should I call you?",
      "What age group will you be teaching?",
      "Have you worked with children before?",
      "Describe your work or academic background in short?",
      "What will you be teaching and where?",
      "What is your target schedule and time commitment for studying with UnitEd?",
    ];
    const german = [
      "Wie darf ich Sie nennen?",
      "Welche Altersgruppe werden Sie unterrichten?",
      "Haben Sie schon früher mit Kindern gearbeitet?",
      BACKGROUND,
      "Was werden Sie unterrichten und wo?",
      SCHEDULE,
    ];
    for (const questions of [english, german])
      expect(
        hasAskedTwice(talk(...questions.flatMap((q) => [q, "Antwort"]))),
      ).toBe(false);
  });

  it("ignores what the teacher repeats, and messages without a question", () => {
    expect(hasAskedTwice(talk("Hallo!", "Was?", "Hallo!", "Was?"))).toBe(false);
  });
});
