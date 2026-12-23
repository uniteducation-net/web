// The onboarding chat draft ("onboarding-chat" localStorage key): one shared
// reader so the onboarding screen, the workspace shell, and the template
// workspace (17) never drift on shape checks. Read-only on purpose — the
// real WorkspaceShell consumes (removes) the draft after login provisioning;
// the template and the onboarding screen must never delete it.
// Plan: docs/plans/icm-workspace-plan/17-template-workspace.md

import { postJson } from "@/lib/api-client";
import type {
  OnboardingProfile,
  OnboardingUIMessage,
} from "@/app/(app)/workspace/start/_lib/onboarding-chat"; // type-only

export const ONBOARDING_DRAFT_KEY = "onboarding-chat";

/** Same light shape check both previous copies used; null on missing/corrupt. */
export function readOnboardingDraft(): OnboardingUIMessage[] | null {
  try {
    const saved = window.localStorage.getItem(ONBOARDING_DRAFT_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as OnboardingUIMessage[];
    // Light shape check — ignore drafts from older (mock) formats.
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    if (!parsed.every((m) => Array.isArray(m?.parts))) return null;
    return parsed;
  } catch {
    // Corrupt or unavailable storage — start fresh.
    return null;
  }
}

export function saveOnboardingDraft(messages: OnboardingUIMessage[]): void {
  try {
    window.localStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(messages));
  } catch {
    // Storage full/unavailable — the draft is a convenience, not critical.
  }
}

/** Whether the teacher has said something that no profile contains yet. */
export function hasUnreadAnswers(messages: OnboardingUIMessage[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const part = messages[i].parts.find((p) => p.type === "data-profile");
    // Small talk after the finished interview changes nothing any more.
    if (part?.type === "data-profile" && part.data.complete) {
      return (
        part.data.early === true &&
        messages.slice(i + 1).some((m) => m.role === "user")
      );
    }
  }
  return messages.some((m) => m.role === "user");
}

// The server gives up after 8 seconds; this also covers a lost connection.
const READ_ANSWERS_TIMEOUT_MS = 10_000;

/**
 * The conversation of an unfinished interview, with the answers so far added
 * as a profile. Unchanged if there is nothing to add or it doesn't work out:
 * going to the workspace must never fail because of this.
 */
export async function withAnswersSoFar(
  messages: OnboardingUIMessage[],
): Promise<OnboardingUIMessage[]> {
  if (!hasUnreadAnswers(messages)) return messages;
  try {
    const res = await postJson(
      "/api/chat",
      { messages, readAnswers: true },
      AbortSignal.timeout(READ_ANSWERS_TIMEOUT_MS),
    );
    if (!res.ok) return messages;
    const { profile } = (await res.json()) as {
      profile: OnboardingProfile | null;
    };
    if (!profile) return messages;
    const last = messages[messages.length - 1];
    return [
      ...messages.slice(0, -1),
      {
        ...last,
        parts: [
          ...last.parts.filter((part) => part.type !== "data-profile"),
          {
            type: "data-profile",
            id: "profile",
            data: { complete: true, early: true, profile },
          },
        ],
      },
    ];
  } catch {
    return messages;
  }
}

/** The completed profile from the latest `data-profile` part, else null. */
export function draftProfile(
  messages: OnboardingUIMessage[],
): OnboardingProfile | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const part = messages[i].parts.find((p) => p.type === "data-profile");
    if (part?.type === "data-profile" && part.data.complete === true) {
      return part.data.profile;
    }
  }
  return null;
}
