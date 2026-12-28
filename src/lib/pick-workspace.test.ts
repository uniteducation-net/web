import { describe, expect, it } from "vitest";
import { pickWorkspace, WORKSPACE_DESCRIPTION } from "./github";

const repo = (
  name: string,
  description: string | null,
  archived = false,
) => ({ name, description, archived });

describe("pickWorkspace", () => {
  const other = repo("UnitEd-Workspace", "Something else");
  const renamed = repo("My-lessons", WORKSPACE_DESCRIPTION);
  const named = repo("united-workspace-2", WORKSPACE_DESCRIPTION);

  it("takes a workspace that still has our name first", () => {
    expect(pickWorkspace([other, renamed, named])).toBe(named);
  });

  it("finds one the teacher renamed", () => {
    expect(pickWorkspace([other, renamed])).toBe(renamed);
  });

  it("leaves out one the teacher archived", () => {
    const old = repo("UnitEd-Workspace", WORKSPACE_DESCRIPTION, true);
    expect(pickWorkspace([old])).toBeUndefined();
    expect(pickWorkspace([old, renamed])).toBe(renamed);
  });

  it("never takes a repo without our description", () => {
    expect(pickWorkspace([other, repo("notes", null)])).toBeUndefined();
  });
});
