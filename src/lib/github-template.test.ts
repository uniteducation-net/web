import { afterEach, describe, expect, it, vi } from "vitest";
import { parseWorkspaceTemplateEnv } from "@/lib/github";

// The env gate for the installation-token creation path: anything but a
// clean "owner/repo" leaves the primary path dormant (byte-identical
// fallback behavior).

describe("parseWorkspaceTemplateEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses a clean owner/repo", () => {
    expect(parseWorkspaceTemplateEnv("uniteducation-net/workspace-template"))
      .toEqual({ owner: "uniteducation-net", repo: "workspace-template" });
  });

  it("returns null when unset or empty", () => {
    // `undefined` falls back to the env var, so pin it: a developer shell
    // with GITHUB_WORKSPACE_TEMPLATE set must not change the result.
    vi.stubEnv("GITHUB_WORKSPACE_TEMPLATE", "");
    expect(parseWorkspaceTemplateEnv(undefined)).toBeNull();
    expect(parseWorkspaceTemplateEnv("")).toBeNull();
  });

  it("returns null for malformed values", () => {
    expect(parseWorkspaceTemplateEnv("no-slash")).toBeNull();
    expect(parseWorkspaceTemplateEnv("too/many/slashes")).toBeNull();
    expect(parseWorkspaceTemplateEnv("/repo")).toBeNull();
    expect(parseWorkspaceTemplateEnv("owner/")).toBeNull();
  });
});
