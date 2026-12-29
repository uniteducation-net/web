// Tabs opened before the move to Cloudflare don't say which workspace they
// show, and signing in again or another tab may have picked another one. Can go
// together with the folder public/149e9513-… (docs/handover.md, "For the next
// developer").

// Server-only module — never import from client components.

import { isWorkspace, listAccessibleRepos, readFile } from "./github";
import { WORKSPACE_HEADER } from "./human-check";
import type { SessionRepo } from "./session";

/**
 * Refuses a write that may be meant for another workspace. With other repos
 * next to the only workspace, the file decides: the tab shows this one if it
 * read the version that is in here. Not 409, which those tabs take for a newer
 * version and offer to overwrite.
 */
export async function refuseUnnamedWorkspace(
  request: Request,
  installationId: number,
  repo: SessionRepo,
  file?: { path: string; sha: unknown },
): Promise<Response | null> {
  if (request.headers.has(WORKSPACE_HEADER)) return null;
  const repos = (await listAccessibleRepos(installationId)).filter(
    (r) => !r.archived,
  );
  if (repos.length < 2) return null;
  if (repos.filter(isWorkspace).length < 2) {
    // A chat or the assistant: nothing the teacher wrote is replaced.
    if (!file) return null;
    const here = await readFile(
      installationId,
      repo.owner,
      repo.name,
      file.path,
    ).catch(() => null);
    if (here && here.sha === file.sha) return null;
  }
  return Response.json(
    {
      error: "workspace_unknown",
      message:
        "We can't tell which workspace this tab shows. Copy anything you still need, then reload this page.",
    },
    { status: 428 },
  );
}

/**
 * The assistant's 401. Those tabs show the answer as it is, in the chat, and
 * have no button there; a login in another tab counts for them as well.
 */
export function refuseLoggedOut(request: Request): Response {
  if (request.headers.has(WORKSPACE_HEADER)) {
    return Response.json(
      {
        error: "not_authenticated",
        message: "You've been logged out — please log in again.",
      },
      { status: 401 },
    );
  }
  return new Response(
    "You've been logged out. Open the workspace in a new tab and log in there. Then come back, save this chat and your file here, and reload this page.",
    { status: 401 },
  );
}
