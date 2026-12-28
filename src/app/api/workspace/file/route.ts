// 10 step 1: read a single file from the teacher's repo for the center
// markdown preview. The returned `sha` round-trips to the client, which keeps
// it in state for safe writes (11 — optimistic-concurrency PUT below).
// Plan: docs/plans/icm-workspace-plan/10-markdown-preview.md

import { logError } from "@/lib/log";
import { NextResponse, type NextRequest } from "next/server";
import { RequestError } from "octokit";
import { getSession } from "@/lib/session";
import {
  GitHubRateLimitError,
  UnreadableFileError,
  findExistingWorkspace,
  readFile,
  writeFile,
} from "@/lib/github";
import { isValidPath } from "@/lib/workspace-paths";
import { readJson } from "@/lib/read-json";
import { keepRunning } from "@/lib/keep-running";
import { guardRequest, refuseOtherWorkspace } from "@/lib/request-guard";
import { refuseUnnamedWorkspace } from "@/lib/unnamed-workspace";

/** The largest file the editor opens is 5 MB; JSON escaping adds to that. */
const MAX_BODY_BYTES = 12_000_000;

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  }
  if (!session.installationId) {
    // The /workspace guard (04) normally prevents this state entirely.
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }
  const { installationId } = session;
  // Same self-heal as the tree route: re-find and re-persist a lost repo
  // binding instead of stranding the shell on a bare 409.
  const repo = session.repo ?? (await findExistingWorkspace(session));
  if (!repo) {
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }

  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!isValidPath(path)) {
    return NextResponse.json({ error: "invalid_path" }, { status: 400 });
  }

  try {
    const file = await readFile(installationId, repo.owner, repo.name, path);
    return NextResponse.json({ path, content: file.content, sha: file.sha });
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      return NextResponse.json(
        { error: "github_rate_limited", message: err.message },
        { status: 503 },
      );
    }
    if (err instanceof UnreadableFileError) {
      return NextResponse.json(
        { error: err.reason, message: err.message },
        { status: err.reason === "too_large" ? 413 : 415 },
      );
    }
    if (err instanceof RequestError && err.status === 404) {
      return NextResponse.json({ error: "file_not_found" }, { status: 404 });
    }
    if (err instanceof RequestError && err.status >= 500) {
      return NextResponse.json(
        { error: "github_unavailable" },
        { status: 502 },
      );
    }
    logError("workspace file read failed", err);
    return NextResponse.json({ error: "read_failed" }, { status: 500 });
  }
}

// 11 — write a single file. Optimistic concurrency: the client passes the
// `sha` from its last GET; a mismatch means someone (usually the agent)
// changed the file since, and the client must re-read before overwriting.
// Plan: docs/plans/icm-workspace-plan/11-agent-panel.md
export const PUT = keepRunning(async (request: NextRequest) => {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  }
  if (!session.installationId) {
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }

  const refused = await guardRequest(request, {
    route: "file",
    rate: "wide",
    login: session.user.login,
    workspace: session.repo,
  });
  if (refused) return refused;

  const { installationId } = session;
  const repo = session.repo ?? (await findExistingWorkspace(session));
  if (!repo) {
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }
  // Signed in again a moment ago: this may not be the workspace the tab shows.
  const otherWorkspace = refuseOtherWorkspace(request, repo);
  if (otherWorkspace) return otherWorkspace;

  const body = (await readJson(request, MAX_BODY_BYTES)) as {
    path?: unknown;
    content?: unknown;
    sha?: unknown;
    message?: unknown;
  } | null;
  if (!body) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const path = typeof body.path === "string" ? body.path : "";
  if (!isValidPath(path)) {
    return NextResponse.json({ error: "invalid_path" }, { status: 400 });
  }
  if (typeof body.content !== "string") {
    return NextResponse.json({ error: "invalid_content" }, { status: 400 });
  }

  try {
    const unnamed = await refuseUnnamedWorkspace(request, installationId, repo, {
      path,
      sha: body.sha,
    });
    if (unnamed) return unnamed;

    const result = await writeFile(
      installationId,
      repo.owner,
      repo.name,
      path,
      body.content,
      (typeof body.message === "string" && body.message.trim().slice(0, 200)) ||
        `Update ${path}`,
      typeof body.sha === "string" ? body.sha : undefined,
    );
    return NextResponse.json({ path, sha: result.sha });
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      return NextResponse.json(
        { error: "github_rate_limited", message: err.message },
        { status: 503 },
      );
    }
    if (err instanceof RequestError && (err.status === 409 || err.status === 422)) {
      // GitHub rejects the write: the sha is stale (or missing for an
      // existing file) — the file moved under the client.
      return NextResponse.json(
        {
          error: "sha_mismatch",
          message:
            "This file changed since you last read it — refresh and try again.",
        },
        { status: 409 },
      );
    }
    if (err instanceof RequestError && err.status >= 500) {
      return NextResponse.json(
        { error: "github_unavailable" },
        { status: 502 },
      );
    }
    logError("workspace file write failed", err);
    return NextResponse.json({ error: "write_failed" }, { status: 500 });
  }
});
