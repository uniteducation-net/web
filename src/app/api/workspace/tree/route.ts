// 09 step 1: the teacher's repo file tree for the left sidebar.
// Returns the flat blob list `{ path, sha }[]` (sorted by path) — nesting is
// a client concern (file-tree.tsx). Never cached: it is asked for on opening
// the workspace and right after a change, when an old list would hide the file
// that was just written.
// Plan: docs/plans/icm-workspace-plan/09-file-tree.md

import { logError } from "@/lib/log";
import { NextResponse } from "next/server";
import { RequestError } from "octokit";
import { getSession } from "@/lib/session";
import {
  GitHubRateLimitError,
  findExistingWorkspace,
  getTree,
} from "@/lib/github";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401 });
  }
  if (!session.installationId) {
    // The /workspace guard (04) normally prevents this state entirely.
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }
  const { installationId } = session;
  // Self-heal a lost repo binding (e.g. the session was written before the
  // auth callback learned to merge — the shell renders from the page guard's
  // scan while this API reads session.repo): findExistingWorkspace finds and
  // re-persists it.
  const repo = session.repo ?? (await findExistingWorkspace(session));
  if (!repo) {
    return NextResponse.json({ error: "no_workspace" }, { status: 409 });
  }

  try {
    const tree = await getTree(installationId, repo.owner, repo.name);
    return NextResponse.json(tree);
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
    logError("workspace tree failed", err);
    return NextResponse.json({ error: "tree_failed" }, { status: 500 });
  }
}
