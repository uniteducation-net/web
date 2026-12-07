// 09 step 1: the teacher's repo file tree for the left sidebar.
// Returns the flat blob list `{ path, sha }[]` (sorted by path) — nesting is
// a client concern (file-tree.tsx). Cached in-memory for 30s per workspace:
// the preview (10) and agent panel (11) also want this data, and the git
// trees API is the one call we would otherwise hammer.
// Plan: docs/plans/icm-workspace-plan/09-file-tree.md

import { NextResponse } from "next/server";
import { RequestError } from "octokit";
import { getSession } from "@/lib/session";
import {
  GitHubRateLimitError,
  findExistingWorkspace,
  getTree,
} from "@/lib/github";

const CACHE_TTL_MS = 30_000;
// Bounds for the per-instance cache: expired entries are swept on every
// write, the oldest goes first past CACHE_MAX_KEYS, and outsized trees are
// never cached (a signed-in user can point the workspace at any repo the
// installation covers).
const CACHE_MAX_KEYS = 200;
const CACHE_MAX_ENTRIES = 20_000;

type TreeEntry = { path: string; sha: string };
const treeCache = new Map<string, { expiresAt: number; tree: TreeEntry[] }>();

function cacheTree(key: string, tree: TreeEntry[]) {
  const now = Date.now();
  for (const [k, v] of treeCache) if (v.expiresAt <= now) treeCache.delete(k);
  if (tree.length > CACHE_MAX_ENTRIES) return;
  treeCache.delete(key); // re-insert at the end: Map order = age order
  if (treeCache.size >= CACHE_MAX_KEYS) {
    const oldest = treeCache.keys().next().value;
    if (oldest !== undefined) treeCache.delete(oldest);
  }
  treeCache.set(key, { expiresAt: now + CACHE_TTL_MS, tree });
}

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

  const cacheKey = `${installationId}:${repo.owner}/${repo.name}`;
  const cached = treeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.tree);
  }

  try {
    const tree = await getTree(installationId, repo.owner, repo.name);
    cacheTree(cacheKey, tree);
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
    console.error("workspace tree failed:", err);
    return NextResponse.json({ error: "tree_failed" }, { status: 500 });
  }
}
