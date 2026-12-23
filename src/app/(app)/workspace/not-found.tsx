import { NotFoundView } from "@/components/not-found-view";

/** Workspace 404. The workspace is English-only, so the locale is pinned. */
export default function WorkspaceNotFound() {
  return <NotFoundView homeHref="/" lang="en" />;
}
