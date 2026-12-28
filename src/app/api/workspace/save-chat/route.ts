// 11 step 7 — "Save this chat": persist the current agent conversation as a
// readable markdown transcript under chats/ in the teacher's own repo. This
// is the answer to "chat history is device-locked" (00 known issues #6):
// conversations the teacher cares about live in THEIR repo, on every device.
// The chats/ folder needs no scaffolding — GitHub creates it from the path.
// Plan: docs/plans/icm-workspace-plan/11-agent-panel.md

import { logError } from "@/lib/log";
import { NextResponse } from "next/server";
import { RequestError } from "octokit";
import type { UIMessage } from "ai";
import { getSession } from "@/lib/session";
import { GitHubRateLimitError, writeFile } from "@/lib/github";
import { readJson } from "@/lib/read-json";
import { keepRunning } from "@/lib/keep-running";
import { guardRequest } from "@/lib/request-guard";
import { refuseUnnamedWorkspace } from "@/lib/unnamed-workspace";
import { sanitizeUIMessages } from "@/lib/ui-message-guard";

/** The visitor's clock ("2026-09-13T14:32"), sent along because the server
 *  only knows UTC. Anything else is replaced by UTC, marked as such. */
function localTime(raw: unknown): { header: string; file: string } {
  const own =
    typeof raw === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) &&
    !Number.isNaN(Date.parse(raw));
  const [date, time] = (
    own ? raw : new Date().toISOString().slice(0, 16)
  ).split("T");
  return {
    header: `${date} ${time}${own ? "" : " UTC"}`,
    file: `${date}-${time.replace(":", "")}`,
  };
}

/** 4-char random suffix so two saves in the same minute never collide. */
function randomSuffix(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url").slice(0, 4);
}

/**
 * Format UIMessages into a markdown transcript: `## 👤 You` /
 * `## 🤖 Assistant` sections, text parts only — tool and data parts are
 * noise in a saved transcript.
 */
function formatTranscript(messages: UIMessage[], time: string): string {
  const lines: string[] = [`# Chat — ${time}`, ""];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const text = message.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n\n")
      .trim();
    if (!text) continue;
    lines.push(
      message.role === "user" ? "## 👤 You" : "## 🤖 Assistant",
      "",
      text,
      "",
    );
  }
  return lines.join("\n");
}

export const POST = keepRunning(async (req: Request) => {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  }
  if (!session.installationId || !session.repo) {
    // The /workspace guard (04) normally prevents this state entirely.
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }

  const refused = await guardRequest(req, {
    route: "save-chat",
    rate: "normal",
    login: session.user.login,
    workspace: session.repo,
  });
  if (refused) return refused;

  const { installationId, repo } = session;

  const body = (await readJson(req, 3_000_000)) as {
    messages?: UIMessage[];
    localTime?: unknown;
  } | null;
  if (!Array.isArray(body?.messages)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  // Also drops messages without parts, which used to break the save.
  const messages = sanitizeUIMessages(body.messages);

  // Cheap insurance against unbounded transcripts (self-DoS only — the file
  // lands in the teacher's own repo, but keep commits sane).
  if (messages.length > 500 || JSON.stringify(messages).length > 500_000) {
    return NextResponse.json({ error: "chat_too_large" }, { status: 413 });
  }

  const time = localTime(body.localTime);
  const transcript = formatTranscript(messages, time.header);
  if (!transcript.includes("## ")) {
    return NextResponse.json({ error: "empty_chat" }, { status: 400 });
  }

  try {
    const unnamed = await refuseUnnamedWorkspace(req, installationId, repo);
    if (unnamed) return unnamed;

    // Retry with a fresh suffix on the (practically impossible) collision.
    for (let attempt = 0; attempt < 3; attempt++) {
      const path = `chats/${time.file}-${randomSuffix()}.md`;
      try {
        await writeFile(
          installationId,
          repo.owner,
          repo.name,
          path,
          transcript,
          "Save chat transcript",
        );
        return NextResponse.json({ path });
      } catch (err) {
        if (err instanceof RequestError && err.status === 422) continue;
        throw err;
      }
    }
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      return NextResponse.json(
        { error: "github_rate_limited", message: err.message },
        { status: 503 },
      );
    }
    if (err instanceof RequestError && err.status >= 500) {
      return NextResponse.json(
        { error: "github_unavailable" },
        { status: 502 },
      );
    }
    logError("save-chat failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
});
