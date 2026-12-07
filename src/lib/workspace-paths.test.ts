import { describe, expect, it } from "vitest";

import { isValidAgentWritePath, isValidPath } from "./workspace-paths";

describe("isValidPath", () => {
  it("accepts workspace paths", () => {
    expect(isValidPath("00-Profile/profile.md")).toBe(true);
    expect(isValidPath("01-Start Here/Start Here.md")).toBe(true);
    expect(isValidPath(".gitignore")).toBe(true);
  });

  it("rejects traversal, absolute and malformed paths", () => {
    for (const bad of ["", "/etc/passwd", "a/../b", "./a", "a//b", "a/", "a\\b", "a\nb"]) {
      expect(isValidPath(bad)).toBe(false);
    }
  });
});

describe("isValidAgentWritePath", () => {
  it("accepts the folders the assistant writes", () => {
    expect(isValidAgentWritePath("02-Step 1 - Fractions/CONTEXT.md")).toBe(true);
    expect(isValidAgentWritePath("00-Profile/profile.md")).toBe(true);
  });

  it("refuses hidden files and folders anywhere in the path", () => {
    for (const bad of [
      ".github/workflows/ci.yml",
      ".gitmodules",
      ".devcontainer/devcontainer.json",
      "notes/.vscode/settings.json",
      "02-Step 1/.hidden.md",
    ]) {
      expect(isValidAgentWritePath(bad)).toBe(false);
    }
  });

  it("still applies the base guard", () => {
    expect(isValidAgentWritePath("../outside.md")).toBe(false);
  });
});
