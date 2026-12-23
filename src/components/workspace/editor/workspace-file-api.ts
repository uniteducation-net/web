// 15 — data seam for the workspace editor. The container only knows this
// interface; the real workspace passes `workspaceFileApi` (the existing
// route handlers from 10/11), the demo passes an in-memory mock
// (demo/_lib/mock-file-api.ts). No "use client" — pure fetch module,
// imported by client components only.
// Plan: docs/plans/icm-workspace-plan/15-markdown-editor.md

import { apiFetch } from "@/lib/api-client";

export interface FileData {
  path: string;
  content: string;
  /** Blob sha from the last read — the write path needs it for optimistic
   *  concurrency (PUT 409s on a stale sha). */
  sha: string;
}

export type WriteResult =
  | { path: string; sha: string }
  | "sha_mismatch"
  | "unauthorized";

/** The server said no for a reason worth showing; `message` is meant for
 *  people. */
export class FileRefused extends Error {}

export interface WorkspaceFileApi {
  read(path: string): Promise<FileData | "unauthorized">;
  write(input: {
    path: string;
    content: string;
    sha: string;
  }): Promise<WriteResult>;
}

/** Real adapter: GET/PUT /api/workspace/file (session cookie auth). */
export const workspaceFileApi: WorkspaceFileApi = {
  async read(path) {
    const res = await fetch(
      `/api/workspace/file?path=${encodeURIComponent(path)}`,
      { cache: "no-store" },
    );
    if (res.status === 401) return "unauthorized";
    if (res.status === 413 || res.status === 415) {
      const { message } = (await res.json()) as { message: string };
      throw new FileRefused(message);
    }
    if (!res.ok) throw new Error(`file fetch failed: ${res.status}`);
    return (await res.json()) as FileData;
  },

  async write({ path, content, sha }) {
    const res = await apiFetch("/api/workspace/file", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path,
        content,
        sha,
        message: `Edit ${path} in the workspace editor`,
      }),
    });
    if (res.status === 401) return "unauthorized";
    if (!res.ok) {
      const { error, message } = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (error === "sha_mismatch") return error;
      throw message
        ? new FileRefused(message)
        : new Error(`file write failed: ${res.status}`);
    }
    return (await res.json()) as { path: string; sha: string };
  },
};
