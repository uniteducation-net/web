// The resources library as the site sees it: every markdown file of the
// public Resources repo plus the graph between them (`[[wikilink]]` targets
// are a file's `# Title`, per that repo's CONTEXT.md).
//
// Nothing here talks to GitHub. A cron job (src/worker/refresh-resources.ts)
// builds one finished snapshot and stores it in R2; pages, sitemap, llms
// files and the AI only ever read that. While no snapshot exists yet, or R2
// can't be reached, the state is "unavailable" and the UI says so in-band.

// Server-only module — never import from client components.

import { logError } from "./log";
import { env } from "cloudflare:workers";

export interface ResourceDocMeta {
  /** Repo path, e.g. "biology/cells.md" — graph node id and tree key. */
  path: string;
  /** Basename without .md, e.g. "cells". */
  name: string;
  /** Full folder path ("" at repo root). */
  folder: string;
  /** First folder segment ("_root" at repo root) — graph color group. */
  topFolder: string;
  /** First `# ` heading, else `name`. */
  title: string;
  /** Frontmatter `type:` (native/link/provider/logic), else null. */
  type: string | null;
  /** Frontmatter `category:` (1.1 … 3.2), else null. */
  category: string | null;
  /** Routing/contract file (CONTEXT.md, README.md, CLAUDE.md) or _templates/
   *  stamp — browsable in the tree and reader, but not a graph node. */
  routing: boolean;
  /** First body paragraph, inline markdown stripped, ≤240 chars. */
  excerpt: string;
  /** Reader URL: /resources/all/<path> with .md stripped, segments encoded. */
  href: string;
}

export interface ResourceLink {
  source: string;
  target: string;
}

export interface ResourcesGraphData {
  generatedAt: string;
  docs: ResourceDocMeta[];
  links: ResourceLink[];
  /** Dropped `[[targets]]` with no matching doc — observability while the
   *  repo is being seeded. */
  unresolvedLinks: number;
}

/** The method files the workspace agent follows, at a pinned commit. */
export interface IcmReference {
  commit: string;
  skill: string;
  core: string;
  forms: string;
}

/** What the cron job stores: one JSON object, replaced as a whole. */
export interface StoredSnapshot {
  data: ResourcesGraphData;
  /** Raw file bodies by path. */
  contents: Record<string, string>;
  icm: IcmReference | null;
}

export type ResourcesSnapshotState =
  | { status: "ready"; data: ResourcesGraphData }
  | { status: "empty" }
  | { status: "unavailable" };

export type ResourceDocumentResult =
  | {
      status: "ready";
      meta: ResourceDocMeta;
      content: string;
      /** Where the material itself is, for files that describe a link. */
      link: URL | null;
    }
  | { status: "missing" }
  | { status: "unavailable" };

/** Bump the number when StoredSnapshot changes shape. */
export const SNAPSHOT_KEY = "resources/snapshot-v1.json";

/** How long one Worker instance trusts its copy before asking R2 again. */
const RECHECK_MS = 60_000;

interface Snapshot extends StoredSnapshot {
  /** Normalized `# Title` / basename → path, for wikilink resolution. */
  titleIndex: Map<string, string>;
}

let cache: { etag: string; checkedAt: number; snapshot: Snapshot } | null =
  null;

// ─── Parsing ─────────────────────────────────────────────────────────────

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
/** `[[Target]]` / `[[Target|alias]]` — the repo's CONTEXT.md wikilink syntax. */
const WIKILINK_RE = /\[\[([^\][|]+)(?:\|([^\][]+))?\]\]/g;

/** Title/basename → comparable slug: "Lesson Plan Template" → "lesson-plan-template". */
function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.md$/i, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
}

/** First `# ` heading of the body, else null. */
function scanTitle(body: string): string | null {
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("# ")) return trimmed.slice(2).trim();
    if (!trimmed.startsWith("#")) return null; // body started — give up
  }
  return null;
}

/** First non-heading body paragraph, inline markdown stripped, ≤240 chars. */
function scanExcerpt(body: string): string {
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const text = trimmed
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~]/g, "")
      .replace(/\[\[([^\][|]+)\|([^\][]+)\]\]/g, "$2")
      .replace(/\[\[([^\][]+)\]\]/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    return text.length > 240 ? `${text.slice(0, 237)}…` : text;
  }
  return "";
}

function readerHref(path: string): string {
  const noExt = path.replace(/\.md$/i, "");
  return `/resources/all/${noExt.split("/").map(encodeURIComponent).join("/")}`;
}

function parseDoc(path: string, raw: string): ResourceDocMeta {
  const fmMatch = raw.match(FRONTMATTER_RE);
  const frontmatter = fmMatch?.[1] ?? null;
  const body = fmMatch ? raw.slice(fmMatch[0].length) : raw;

  const name = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return {
    path,
    name,
    folder,
    topFolder: folder.split("/")[0] || "_root",
    title: scanTitle(body) ?? name,
    type: frontmatter?.match(/^type:\s*(.+)$/m)?.[1]?.trim() ?? null,
    category: frontmatter?.match(/^category:\s*(.+)$/m)?.[1]?.trim() ?? null,
    routing:
      ["context", "readme", "claude"].includes(name.toLowerCase()) ||
      path.startsWith("_templates/"),
    excerpt: scanExcerpt(body),
    href: readerHref(path),
  };
}

// ─── Snapshot build ──────────────────────────────────────────────────────

// Title first (the contract's canonical form), basename as fallback — both
// slug-normalized so "Lesson Plan Template" and "lesson-plan-template" hit
// the same entry. The docs are sorted, so collisions resolve the same way.
function buildTitleIndex(docs: ResourceDocMeta[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const doc of docs) {
    for (const key of [normalizeKey(doc.title), normalizeKey(doc.name)]) {
      if (!index.has(key)) index.set(key, doc.path);
    }
  }
  return index;
}

/** Turns the repo's markdown files into the graph the explorer draws. */
export function buildGraph(files: Map<string, string>): ResourcesGraphData {
  const paths = [...files.keys()].sort((a, b) => a.localeCompare(b));
  const docs = paths.map((path) => parseDoc(path, files.get(path) ?? ""));
  const titleIndex = buildTitleIndex(docs);

  const links: ResourceLink[] = [];
  const seen = new Set<string>();
  let unresolvedLinks = 0;
  for (const doc of docs) {
    for (const match of (files.get(doc.path) ?? "").matchAll(WIKILINK_RE)) {
      const target = resolveWikilink(match[1], paths, titleIndex);
      if (target === null) {
        unresolvedLinks++;
        continue;
      }
      if (target === doc.path) continue; // self-link
      const key = `${doc.path}|${target}`;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ source: doc.path, target });
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    docs,
    links,
    unresolvedLinks,
  };
}

/** `[[target]]` → repo path. `/`-containing targets are path-like (exact,
 *  then suffix); bare targets go through the title/basename index. */
function resolveWikilink(
  rawTarget: string,
  mdPaths: string[],
  titleIndex: Map<string, string>,
): string | null {
  const target = rawTarget.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!target) return null;
  if (target.includes("/")) {
    const withExt = target.toLowerCase().endsWith(".md")
      ? target
      : `${target}.md`;
    const exact = mdPaths.find(
      (p) => p.toLowerCase() === withExt.toLowerCase(),
    );
    if (exact) return exact;
    const suffix = mdPaths.find((p) =>
      p.toLowerCase().endsWith(`/${withExt.toLowerCase()}`),
    );
    if (suffix) return suffix;
    return null;
  }
  return titleIndex.get(normalizeKey(target)) ?? null;
}

// ─── Public API ──────────────────────────────────────────────────────────

/** The stored snapshot, or null when there is none (yet) or R2 fails. */
async function loadSnapshot(): Promise<Snapshot | null> {
  if (cache && Date.now() - cache.checkedAt < RECHECK_MS) return cache.snapshot;
  try {
    const object = await env.RESOURCES.get(
      SNAPSHOT_KEY,
      cache ? { onlyIf: { etagDoesNotMatch: cache.etag } } : undefined,
    );
    if (object && "body" in object) {
      const stored = await object.json<StoredSnapshot>();
      cache = {
        etag: object.etag,
        checkedAt: Date.now(),
        snapshot: { ...stored, titleIndex: buildTitleIndex(stored.data.docs) },
      };
    } else if (cache) {
      cache.checkedAt = Date.now(); // unchanged, or gone: keep the last one
    }
  } catch (err) {
    logError("[resources] snapshot could not be read", err);
  }
  return cache?.snapshot ?? null;
}

/**
 * The explorer payload for /resources/all. "empty" = repo is being seeded;
 * "unavailable" = no snapshot to read — render both in-band.
 */
export async function getResourcesSnapshot(): Promise<ResourcesSnapshotState> {
  const snapshot = await loadSnapshot();
  if (!snapshot) return { status: "unavailable" };
  return snapshot.data.docs.length === 0
    ? { status: "empty" }
    : { status: "ready", data: snapshot.data };
}

/** The address in the header of a file. Exported for unit tests. */
export function linkOf(raw: string): URL | null {
  const value = FRONTMATTER_RE.exec(raw)?.[1].match(/^url:[ \t]*(\S+)/m)?.[1];
  const link = value ? URL.parse(value) : null;
  return link && /^https?:$/.test(link.protocol) ? link : null;
}

/**
 * One document for the /resources/all/[...path] reader, from the shared
 * snapshot. "missing" (→ 404) is distinguished from "unavailable" (→ notice)
 * so a storage hiccup never becomes a cached 404.
 */
export async function getResourceDocument(
  path: string,
): Promise<ResourceDocumentResult> {
  const snapshot = await loadSnapshot();
  if (!snapshot) return { status: "unavailable" };
  const meta = snapshot.data.docs.find((d) => d.path === path);
  if (!meta) return { status: "missing" };
  // Reader-oriented body: frontmatter is metadata, and the leading `# Title`
  // already renders as the page's styled h1 (meta.title) — strip both.
  const raw = snapshot.contents[path];
  const body = raw
    .replace(FRONTMATTER_RE, "")
    .replace(/^(\s*)# [^\n]*(\n|$)/, "$1");
  return { status: "ready", meta, content: body, link: linkOf(raw) };
}

/**
 * Rewrite `[[Title]]` / `[[Title|alias]]` in a document body as reader-page
 * markdown links, using the snapshot's resolver. Unresolved targets degrade
 * to plain text (the repo is still being linked up). Returns the input
 * unchanged when the snapshot is unavailable.
 */
export async function linkifyResourceWikilinks(content: string): Promise<string> {
  const snapshot = await loadSnapshot();
  if (!snapshot) return content;
  const { titleIndex } = snapshot;
  const mdPaths = snapshot.data.docs.map((d) => d.path);
  return content.replace(WIKILINK_RE, (_m, target: string, alias?: string) => {
    const path = resolveWikilink(target, mdPaths, titleIndex);
    const label = (alias ?? target).trim();
    return path === null ? label : `[${label}](${readerHref(path)})`;
  });
}

/** One raw file of the library (with frontmatter), or null. */
export async function getResourceFile(path: string): Promise<string | null> {
  const snapshot = await loadSnapshot();
  return snapshot && Object.hasOwn(snapshot.contents, path)
    ? snapshot.contents[path]
    : null;
}

/** The method reference the workspace agent follows, or null. */
export async function getIcmReference(): Promise<IcmReference | null> {
  return (await loadSnapshot())?.icm ?? null;
}

/**
 * Whether a file belongs in search engines and the llms files. The explorer
 * shows the whole repo, but routing files, templates, the inbox and the
 * matching rules are the library's own notes, not something to read.
 */
export function isPublishedResource(doc: ResourceDocMeta): boolean {
  return (
    !doc.routing &&
    doc.topFolder !== "00-inbox" &&
    !doc.path.startsWith("10-logics/30_matching/")
  );
}
