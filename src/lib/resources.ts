// The usable resources of the library, as the AI gets them: title and one-line
// summary per file, from the stored snapshot (resources-graph.ts), capped.
// `[]` means the library is empty; `null` means it can't be read right now —
// callers then go on without resources, it is never an error.

// Server-only module — never import from client components.

import { getResourceFile, getResourcesSnapshot } from "./resources-graph";

export interface ResourceSummary {
  path: string;
  title: string;
  summary: string | null;
  /** Frontmatter `type:` — native | link | provider. */
  type: string | null;
  /** Frontmatter `category:` — one of the seven content categories
   *  (1.1 … 3.2) or null when the file declares none. */
  category: string | null;
  /** Frontmatter `url:` — external source for link/provider entries. */
  url: string | null;
}

const MAX_RESOURCES = 25;
const HEAD_LINES = 40;

/** Repo docs that describe the bundle itself, not a usable resource. */
const EXCLUDED_BASENAMES = new Set(["context.md", "readme.md", "claude.md"]);

/**
 * The servable library lives in 20-resources/ (ICM layout): our own markdown
 * (10_native), third-party links (20_links), and big-provider cards
 * (30_providers). Logics (10-logics/) inform matching but are never served
 * as resources; _templates/ are stamps, not content.
 */
const RESOURCE_PREFIXES = [
  "20-resources/10_native/",
  "20-resources/20_links/",
  "20-resources/30_providers/",
];

/**
 * Title + summary from a resource's first lines. Title: the first `# `
 * heading, else the filename. Summary: the first non-heading paragraph after
 * any YAML frontmatter, prefixed with the frontmatter's subject/tags when
 * present. Deliberately naive — resources follow the bundle's frontmatter
 * schema (see the repo's CONTEXT.md), so line-matching is enough.
 */
function summarizeResource(path: string, head: string): ResourceSummary {
  let body = head;
  let frontmatter: string | null = null;
  const fmMatch = head.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    frontmatter = fmMatch[1];
    body = head.slice(fmMatch[0].length);
  }

  let title: string | null = null;
  let paragraph: string | null = null;
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("#")) {
      if (!title && trimmed.startsWith("# ")) title = trimmed.slice(2).trim();
      continue;
    }
    paragraph = trimmed;
    break;
  }
  if (!title) {
    const base = path.split("/").pop() ?? path;
    title = base.replace(/\.md$/i, "");
  }

  const bits: string[] = [];
  let type: string | null = null;
  let category: string | null = null;
  let url: string | null = null;
  if (frontmatter) {
    type = frontmatter.match(/^type:\s*(.+)$/m)?.[1]?.trim() ?? null;
    category = frontmatter.match(/^category:\s*(.+)$/m)?.[1]?.trim() ?? null;
    url = frontmatter.match(/^url:\s*(.+)$/m)?.[1]?.trim() ?? null;
    if (category && category !== "none") bits.push(`Category: ${category}`);
  }
  if (paragraph) bits.push(paragraph);

  return {
    path,
    title,
    summary: bits.length > 0 ? bits.join(" — ") : null,
    type,
    category: category === "none" ? null : category,
    url,
  };
}

/** The index of usable resources, or null when the library can't be read. */
export async function getResourcesIndex(): Promise<ResourceSummary[] | null> {
  const snapshot = await getResourcesSnapshot();
  if (snapshot.status === "unavailable") return null;
  if (snapshot.status === "empty") return [];

  const paths = snapshot.data.docs
    .map((doc) => doc.path)
    .filter((path) => {
      const lower = path.toLowerCase();
      return (
        RESOURCE_PREFIXES.some((prefix) => lower.startsWith(prefix)) &&
        !EXCLUDED_BASENAMES.has(lower.split("/").pop() ?? lower)
      );
    })
    .slice(0, MAX_RESOURCES);

  const index: ResourceSummary[] = [];
  for (const path of paths) {
    const content = await getResourceFile(path);
    if (content === null) continue;
    index.push(
      summarizeResource(path, content.split("\n").slice(0, HEAD_LINES).join("\n")),
    );
  }
  return index;
}
