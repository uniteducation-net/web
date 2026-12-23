import { describe, expect, it } from "vitest";
import type { OnboardingUIMessage } from "@/app/(app)/workspace/start/_lib/onboarding-chat";
import { hasUnreadAnswers } from "./onboarding-draft";

const says = (
  role: "user" | "assistant",
  profile?: { early?: boolean },
): OnboardingUIMessage => ({
  id: crypto.randomUUID(),
  role,
  parts: [
    { type: "text", text: "…" },
    ...(profile
      ? [
          {
            type: "data-profile" as const,
            data: {
              complete: true,
              ...profile,
              profile: {
                name: "Ada",
                ageGroup: null,
                workedWithChildren: null,
                background: null,
                teachingWhatWhere: null,
                schedule: null,
              },
            },
          },
        ]
      : []),
  ],
});

describe("hasUnreadAnswers", () => {
  it("is false before the first answer", () => {
    expect(hasUnreadAnswers([says("assistant")])).toBe(false);
  });

  it("is true for an unfinished interview", () => {
    expect(hasUnreadAnswers([says("assistant"), says("user")])).toBe(true);
  });

  it("is false once the interview is finished, whatever comes after", () => {
    expect(
      hasUnreadAnswers([says("user"), says("assistant", {}), says("user")]),
    ).toBe(false);
  });

  it("is true again when the teacher goes on after leaving early", () => {
    const left = [says("user"), says("assistant", { early: true })];
    expect(hasUnreadAnswers(left)).toBe(false);
    expect(hasUnreadAnswers([...left, says("user")])).toBe(true);
  });
});
