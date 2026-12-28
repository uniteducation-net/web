"use client";

// 09 step 2 — live file tree from the teacher's repo. Fetches the flat
// { path, sha }[] from /api/workspace/tree, groups it into nested folders,
// and renders simple indented rows (no tree library — ICM's depth is
// shallow). Selection is lifted to the shell via onSelect; `refreshKey`
// (bumped by the shell when the agent writes files, 11) re-fetches.
// Plan: docs/plans/icm-workspace-plan/09-file-tree.md

import { useEffect, useState } from "react";
import { ChevronRight, FileImage, FileText, Folder } from "lucide-react";
import { GitHubConnectButton } from "@/components/github-connect-button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchAuthStatus, openAuthPopup } from "@/lib/auth-popup";
import { reopenShownWorkspace } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Tree labels hide the ".md" extension — users see "CONTEXT", the path
 *  keeps it (every file here is markdown by convention; other extensions
 *  like .png stay visible since they signal a different kind of file). */
const displayName = (name: string) => name.replace(/\.md$/i, "");

interface TreeNode {
  name: string;
  path: string;
  children: TreeNode[];
  isFolder: boolean;
}

/** Flat paths → nested tree. Folders first, natural sort (ICM's numbered
 *  prefixes like 01-, 02- order correctly). `folders` adds folder-only
 *  chains (17 — the template's empty step folder has no files yet). */
function buildTree(paths: string[], folders: string[] = []): TreeNode[] {
  const root: TreeNode = { name: "", path: "", children: [], isFolder: true };

  const insert = (path: string, leafIsFolder: boolean) => {
    const segments = path.split("/");
    let node = root;
    segments.forEach((segment, i) => {
      const segmentPath = segments.slice(0, i + 1).join("/");
      const isFolder = i < segments.length - 1 || leafIsFolder;
      let child = node.children.find(
        (c) => c.name === segment && c.isFolder === isFolder,
      );
      if (!child) {
        child = { name: segment, path: segmentPath, children: [], isFolder };
        node.children.push(child);
      }
      node = child;
    });
  };

  for (const path of paths) insert(path, false);
  for (const folder of folders) insert(folder, true);

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
    nodes.forEach((n) => sortNodes(n.children));
  };
  sortNodes(root.children);

  return root.children;
}

interface FileTreeProps {
  selectedPath: string;
  onSelect: (path: string) => void;
  /** Bump to re-fetch — the shell bumps it when the agent (11) writes files. */
  refreshKey?: number;
  /** Bump to close every open folder at once (the "Files" row's button). */
  collapseSignal?: number;
  /** Template mode (17): render these paths instead of fetching the repo
   *  tree. When set, the fetch effect (and its login window) never runs. */
  files?: string[];
  /** Extra folders to show even with no files inside (the template's empty
   *  step placeholder). Merged into the tree as folder nodes. */
  folders?: string[];
  className?: string;
}

export function FileTree({
  selectedPath,
  onSelect,
  refreshKey = 0,
  collapseSignal = 0,
  files,
  folders,
  className,
}: FileTreeProps) {
  // null = loading (skeleton); the previous tree is kept during a refresh.
  const [paths, setPaths] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [logins, setLogins] = useState(0);

  useEffect(() => {
    if (files !== undefined) return; // template mode — no repo to fetch
    let cancelled = false;
    const loadTree = async (reconnected = false): Promise<void> => {
      try {
        const res = await fetch("/api/workspace/tree", { cache: "no-store" });
        if (res.status === 401) {
          // Asks once in the small window (lib/auth-popup.ts). Without an
          // answer the page stays: leaving it would lose the chat.
          if (
            !reconnected &&
            (await openAuthPopup()) !== "blocked" &&
            (await fetchAuthStatus()).authenticated &&
            (await reopenShownWorkspace())
          ) {
            return loadTree(true);
          }
          if (!cancelled) setLoggedOut(true);
          return;
        }
        if (!res.ok) throw new Error(`tree fetch failed: ${res.status}`);
        const entries = (await res.json()) as { path: string; sha: string }[];
        if (!cancelled) {
          setPaths(entries.map((e) => e.path));
          setFailed(false);
          setLoggedOut(false);
        }
      } catch {
        if (cancelled) return;
        setFailed(true);
        setLoggedOut(false);
      }
    };
    void loadTree();
    return () => {
      cancelled = true;
    };
  }, [refreshKey, logins, files]);

  if (files === undefined) {
    if (loggedOut) {
      return (
        <p className="px-3 py-2 text-sm text-muted-foreground">
          You&apos;ve been logged out.{" "}
          <GitHubConnectButton
            inline
            next="/workspace"
            onConnected={() =>
              void reopenShownWorkspace()
                .catch(() => false)
                .then(() => setLogins((n) => n + 1))
            }
          >
            Log in again
          </GitHubConnectButton>
        </p>
      );
    }

    if (paths === null && !failed) {
      return (
        <div className="flex flex-col gap-2 p-4" aria-hidden>
          {["w-3/4", "w-1/2", "w-2/3", "w-1/3", "w-1/2", "w-2/3"].map(
            (width, i) => (
              <Skeleton key={i} className={cn("h-4", width)} />
            ),
          )}
        </div>
      );
    }

    if (failed) {
      return (
        <p className="px-3 py-2 text-sm text-muted-foreground">
          Couldn&apos;t load your files — collapse and reopen the sidebar to
          try again.
        </p>
      );
    }
  }

  const tree = buildTree(files ?? paths ?? [], folders ?? []);

  if (tree.length === 0) {
    return (
      <p className="px-3 py-2 text-sm text-muted-foreground">
        Your workspace is empty — ask the assistant to scaffold it.
      </p>
    );
  }

  return (
    <div
      role="group"
      aria-label="Files"
      className={cn("flex flex-col gap-0.5 px-2 py-2", className)}
    >
      {tree.map((node) => (
        <TreeRow
          key={node.path}
          node={node}
          depth={0}
          selectedPath={selectedPath}
          onSelect={onSelect}
          collapseSignal={collapseSignal}
        />
      ))}
    </div>
  );
}

function TreeRow({
  node,
  depth,
  selectedPath,
  onSelect,
  collapseSignal,
}: {
  node: TreeNode;
  depth: number;
  selectedPath: string;
  onSelect: (path: string) => void;
  collapseSignal: number;
}) {
  const [open, setOpen] = useState(true);

  // "Collapse all" — a bumped signal closes every mounted folder. Render-
  // phase adjustment (React's prev-props pattern), not an effect: no flash
  // of open folders, no cascading render. New folders still default to open.
  const [lastSignal, setLastSignal] = useState(collapseSignal);
  if (lastSignal !== collapseSignal) {
    setLastSignal(collapseSignal);
    setOpen(false);
  }

  if (node.isFolder) {
    return (
      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-text text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90",
            )}
          />
          <Folder className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{node.name}</span>
        </button>
        {open && (
          <div>
            {node.children.map((child) => (
              <TreeRow
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelect={onSelect}
                collapseSignal={collapseSignal}
              />
            ))}
            {node.children.length === 0 && (
              <p
                className="py-1 text-xs italic text-muted-foreground"
                style={{ paddingLeft: `${(depth + 1) * 12 + 8 + 20}px` }}
              >
                No files yet
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const selected = node.path === selectedPath;
  const isImage = /\.(png|jpe?g|gif|webp|svg)$/i.test(node.name);

  return (
    <button
      type="button"
      aria-current={selected ? "page" : undefined}
      onClick={() => onSelect(node.path)}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-text transition-colors",
        selected
          ? "bg-accent text-accent-foreground"
          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
      style={{ paddingLeft: `${depth * 12 + 8 + 20}px` }}
    >
      {isImage ? (
        <FileImage className="size-4 shrink-0 opacity-70" />
      ) : (
        <FileText className="size-4 shrink-0 opacity-70" />
      )}
      <span className="truncate">{displayName(node.name)}</span>
    </button>
  );
}
