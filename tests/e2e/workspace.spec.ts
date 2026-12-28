import {
  checkAccessibility,
  createWorkspace,
  expect,
  github,
  interactive,
  newLogin,
  sessionCookie,
  signIn,
  test,
} from "./support/test";

test("interview, sign-in in the small window, workspace", async ({
  page,
  context,
}) => {
  const login = newLogin();
  await page.goto("/workspace/start");
  await interactive(page);
  const input = page.getByPlaceholder("Type your answer…");
  await input.fill("hello");
  await input.press("Enter");
  await expect(page.getByText("You said: hello")).toBeVisible();
  await input.fill("that is all");
  await input.press("Enter");
  await expect(page.getByText("Thank you!")).toBeVisible();
  await expect(page.getByText("village school")).toHaveCount(0); // hidden block

  await github.signInAs(context, login);
  await page.getByRole("link", { name: "Log in to open or save your workspace" }).click();
  await expect(page.getByText(`@${login}`)).toBeVisible();

  await page.getByRole("button", { name: "Go to workspace" }).click();
  await page.waitForURL("**/workspace");
  await expect(page.getByRole("heading", { name: "Assistant" })).toBeVisible();

  expect(await github.readFile(login, "00-Profile/profile.md")).toContain(
    "maths, village school",
  );
  // The decision model's category picked the resource from the library.
  await page.getByRole("button", { name: "Step 1", exact: true }).click();
  await expect(page.getByText("A short text about it.")).toBeVisible();
});

test("an answer without text says so, and hides the model's thoughts", async ({
  page,
}) => {
  await page.goto("/workspace/start");
  await interactive(page);
  const answer = page.waitForResponse("**/api/chat");
  const input = page.getByPlaceholder("Type your answer…");
  await input.fill("say nothing");
  await input.press("Enter");
  await expect(
    page.getByText("The assistant stopped before it answered"),
  ).toBeVisible();
  expect(await (await answer).text()).not.toContain("Secret thoughts");
  await input.fill("hello");
  await input.press("Enter");
  await expect(page.getByText("You said: hello")).toBeVisible();
});

test("leaving the interview early keeps the answers", async ({ page }) => {
  await page.goto("/workspace/start");
  await interactive(page);
  const input = page.getByPlaceholder("Type your answer…");
  await input.fill("I am Grace");
  await input.press("Enter");
  await expect(page.getByText("You said: I am Grace")).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/chat", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await expect(
    page.getByRole("button", { name: "Reading your answers…" }),
  ).toBeDisabled();
  release();
  await page.waitForURL("**/workspace/template");
  await expect(page.getByText("Welcome, Grace!").first()).toBeVisible();
});

test("answers that can't be read never block the way", async ({ page }) => {
  await page.goto("/workspace/start");
  await interactive(page);
  const input = page.getByPlaceholder("Type your answer…");
  await input.fill("break the reading");
  await input.press("Enter");
  await expect(page.getByText("You said: break the reading")).toBeVisible();
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await page.waitForURL("**/workspace/template");
  await expect(page.getByText("Welcome, Teacher!").first()).toBeVisible();
});

test("answers from an unfinished interview reach the new repo", async ({
  page,
}) => {
  const login = newLogin();
  await signIn(page, login);
  await page.goto("/workspace/start");
  await interactive(page);
  const input = page.getByPlaceholder("Type your answer…");
  await input.fill("I am Grace");
  await input.press("Enter");
  await expect(page.getByText("You said: I am Grace")).toBeVisible();
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await page.waitForURL("**/workspace");
  expect(await github.readFile(login, "00-Profile/profile.md")).toContain(
    "Grace",
  );
});

test("an interviewer who asks the same thing twice is told to move on", async ({
  page,
}) => {
  await page.goto("/workspace/start");
  await interactive(page);
  const input = page.getByPlaceholder("Type your answer…");
  const say = async (text: string, answer: string, count = 1) => {
    await input.fill(text);
    await input.press("Enter");
    await expect(page.getByText(answer, { exact: true })).toHaveCount(count);
    await interactive(page);
  };
  await say("where and when?", "You said: where and when?");
  await say("what were you told?", "Nothing special.");
  await say("where and when?", "You said: where and when?", 2);
  await say("what were you told?", "To move on.");
});

test("the assistant reads and writes files, and counts what it uses", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const input = page.getByPlaceholder("Ask about your workspace…");
  await input.fill(
    `call writeFile ${JSON.stringify({ path: "notes.md", content: "# Notes\n", message: "Add notes" })}`,
  );
  await input.press("Enter");
  await expect(page.getByText("Tool said:")).toBeVisible();
  expect(await github.readFile(login, "notes.md")).toBe("# Notes\n");
  await expect(
    page.getByRole("button", { name: "notes", exact: true }),
  ).toBeVisible();

  // Hidden paths stay out of reach.
  await expect(input).toBeEnabled();
  await input.fill(
    `call writeFile ${JSON.stringify({ path: ".github/workflows/x.yml", content: "x", message: "x" })}`,
  );
  await input.press("Enter");
  await expect(page.getByText(/Couldn't finish: Writing/)).toBeVisible();
  expect(await github.readFile(login, ".github/workflows/x.yml")).toBeNull();

  const settings = await page.evaluate(async () => {
    const response = await fetch("/api/settings");
    return (await response.json()) as { fairUse: { tokens: number } };
  });
  // Two answers of two steps each, plus creating the workspace.
  expect(settings.fairUse.tokens).toBeGreaterThanOrEqual(4000);
  expect(settings.fairUse.tokens).toBeLessThan(10_000);
});

test("the next step and the progress log land together", async ({ page }) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const input = page.getByPlaceholder("Ask about your workspace…");
  await input.fill(
    `call createNextStep ${JSON.stringify({ reflection: "went\nwell", nextGoal: "group work" })}`,
  );
  await input.press("Enter");
  await expect(page.getByText("Tool said:")).toBeVisible();
  const profile = await github.readFile(login, "00-Profile/profile.md");
  expect(profile).toContain("- Last step: went well\n- Wants next: group work");
  expect(profile).toContain("## Progress log");
});

test("saving keeps the header of a step file and refuses a stale copy", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await github.putFile(
    login,
    "02-lesson.md",
    "---\ncategory: 1.3\nresource: a.md\n---\n\n# Lesson\n",
  );
  await page.reload();
  await interactive(page);
  await page.getByRole("button", { name: "02-lesson", exact: true }).click();
  const editor = page.locator("[contenteditable=true]");
  await expect(editor.getByRole("heading", { name: "Lesson" })).toBeVisible();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("Plan");
  // What is typed while the save is on its way isn't saved yet.
  await page.route("**/api/workspace/file", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fallback();
  });
  await page.keyboard.press("Control+s");
  await page.keyboard.type(" B");
  await expect
    .poll(() => github.readFile(login, "02-lesson.md"))
    .toContain("Plan");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await page.keyboard.press("Control+s");
  await expect
    .poll(() => github.readFile(login, "02-lesson.md"))
    .toContain("Plan B");
  expect(await github.readFile(login, "02-lesson.md")).toMatch(
    /^---\ncategory: 1\.3\nresource: a\.md\n---\n\n# Lesson\n+Plan/,
  );
});

test("a file over 1 MB keeps its content, other files are refused", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await github.putFile(
    login,
    "large.md",
    `# Large\n${"word ".repeat(300_000)}`,
  );
  await github.putFile(
    login,
    "photo.md",
    "iVBORw0KGgoAAAANSUhEUgAA/w==",
    "base64",
  );
  const read = (path: string) =>
    page.evaluate(async (path) => {
      const response = await fetch(`/api/workspace/file?path=${path}`);
      return {
        status: response.status,
        body: (await response.json()) as { content: string },
      };
    }, path);
  const large = await read("large.md");
  expect(large.status).toBe(200);
  expect(large.body.content.length).toBeGreaterThan(1_400_000);
  expect((await read("photo.md")).status).toBe(415);
});

test("a chat is saved with the visitor's time", async ({ page }) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/workspace/save-chat", {
      method: "POST",
      body: JSON.stringify({
        localTime: "2026-01-02T03:04",
        messages: [
          { id: "1", role: "user" }, // no parts: used to break the save
          { id: "2", role: "user", parts: [{ type: "text", text: "Hello" }] },
        ],
      }),
    });
    return {
      status: response.status,
      body: (await response.json()) as { path: string },
    };
  });
  expect(result.status).toBe(200);
  expect(result.body.path).toMatch(/^chats\/2026-01-02-0304-/);
  expect(await github.readFile(login, result.body.path)).toContain(
    "# Chat — 2026-01-02 03:04",
  );
});

test("logging out ends the session, also for a copied cookie", async ({
  page,
  context,
}) => {
  const login = newLogin();
  await signIn(page, login);
  const copy = await sessionCookie(context);
  expect(copy).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
  });
  const status = () =>
    page.evaluate(() => fetch("/api/auth/status").then((r) => r.json()));
  expect(await status()).toMatchObject({ authenticated: true });

  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("button", { name: "Confirm log out" }).click();
  await expect(
    page.getByRole("link", { name: "Log in to open or save your workspace" }),
  ).toBeVisible();
  expect(await sessionCookie(context)).toBeUndefined();

  await context.addCookies([copy!]);
  expect(await status()).toEqual({ authenticated: false });
});

test("somebody whose session is from the old site is asked to log in again", async ({
  page,
  context,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await page.goto("/en");
  await context.clearCookies({ name: "__Host-session" });
  await context.addCookies([
    { name: "session", value: "old", domain: "localhost", path: "/" },
  ]);
  await page.goto("/workspace");
  await page.waitForURL("**/workspace/start");
  await expect(page.getByText("Welcome back!")).toBeVisible();
  await interactive(page);
  await checkAccessibility(page);

  await page.getByRole("link", { name: /^Log in/ }).click();
  await page.waitForURL("**/workspace");
  // Not the greeting for new teachers, which the start page just showed.
  await expect(page.getByText("Ask me anything")).toBeVisible();
  await expect(page.getByText("what should I call you")).toHaveCount(0);
});

test("a tab that was logged out offers to log in again", async ({
  page,
  context,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const readme = page.getByRole("button", { name: "README", exact: true });
  await expect(readme).toBeVisible();
  await expect(page.locator(".ProseMirror")).toBeVisible();
  await context.clearCookies(); // Signing in is cancelled now.

  const input = page.getByPlaceholder("Ask about your workspace…");
  await input.fill("are you there");
  await input.press("Enter");
  await expect(page.getByText("Your chat is still here.")).toBeVisible();

  const opened = page.waitForEvent("popup");
  await readme.click();
  const popup = await opened;
  await expect(popup.getByText("You stopped at GitHub")).toBeVisible();
  const noticed = page.waitForResponse("**/api/auth/status");
  await popup.close();
  await noticed;

  await github.signInAs(context, login);
  await page.getByRole("button", { name: "Log in again" }).click();
  await expect(page.getByText("your private teaching workspace")).toBeVisible();
  await page.getByRole("link", { name: "Log in again" }).click();
  await expect(page.getByText("You said: are you there")).toBeVisible();

  // Opening the sidebar must not leave the page: the chat would be lost.
  await context.clearCookies();
  const again = page.waitForEvent("popup");
  await page.getByRole("button", { name: /^Collapse sidebar/ }).click();
  await page.getByRole("button", { name: /^Expand sidebar/ }).click();
  await (await again).close();
  await github.signInAs(context, login);
  await page.getByRole("link", { name: "Log in again" }).click();
  await expect(readme).toBeVisible();
  await expect(page.getByText("You said: are you there")).toBeVisible();

  await context.clearCookies();
  expect(
    await page.evaluate(() =>
      fetch("/api/agent", { method: "POST" }).then((r) => r.text()),
    ),
  ).toContain("Open the workspace in a new tab");
});

test("signing in goes wrong in plain words", async ({ page }) => {
  await page.goto("/api/auth/github");
  await expect(page.getByText("You stopped at GitHub")).toBeVisible();

  await page.goto("/api/auth/github/callback?code=x&state=y");
  await expect(page.getByText("This sign-in took too long.")).toBeVisible();
});

test("the workspace and its settings are accessible", async ({ page }) => {
  await createWorkspace(page, newLogin());
  await checkAccessibility(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: /my own API key/ }).click();
  await expect(page.getByLabel("API key", { exact: true })).toBeVisible();
  await checkAccessibility(page);
});

test("the assistant can't replace a version it hasn't read", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await github.putFile(login, "plan.md", "The teacher's plan");
  const input = page.getByPlaceholder("Ask about your workspace…");
  await input.fill(
    `call writeFile ${JSON.stringify({ path: "plan.md", content: "Mine", message: "x" })}`,
  );
  await input.press("Enter");
  await expect(page.getByText(/Couldn't finish: Writing/)).toBeVisible();
  expect(await github.readFile(login, "plan.md")).toBe("The teacher's plan");
});

test("a tab that shows another workspace can't write", async ({ page }) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/workspace/file", {
      method: "PUT",
      headers: { "X-Workspace": "someone/else" },
      body: JSON.stringify({ path: "new.md", content: "x" }),
    });
    return [
      response.status,
      ((await response.json()) as { error: string }).error,
    ];
  });
  expect(result).toEqual([409, "workspace_changed"]);
  expect(await github.readFile(login, "new.md")).toBeNull();
});

test("saving after signing in again stays in the workspace the tab shows", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  const second = "Second-Workspace";
  await github.addRepo(login, second, "My UnitEd Workspace");
  for (const repo of ["UnitEd-Workspace", second])
    await github.putFile(login, "notes.md", "# Notes\n", "utf8", repo);
  const chosen = await page.evaluate(
    async (repo) =>
      (
        await fetch("/api/settings", {
          method: "POST",
          body: JSON.stringify({ repo }),
        })
      ).status,
    { owner: login, name: second },
  );
  expect(chosen).toBe(200);
  await page.goto("/workspace");
  await interactive(page);
  await page.getByRole("button", { name: "notes", exact: true }).click();
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" for Monday");

  await page.context().clearCookies({ name: "__Host-session" });
  await page.keyboard.press("ControlOrMeta+s");
  await expect
    .poll(() => github.readFile(login, "notes.md", second))
    .toContain("Notes for Monday");
  expect(await github.readFile(login, "notes.md")).toBe("# Notes\n");

  // Asked directly, the server refuses too.
  await page.context().clearCookies({ name: "__Host-session" });
  await page.goto("/api/auth/github?next=/workspace/auth-complete");
  await page.waitForURL("**/workspace/auth-complete");
  const status = await page.evaluate(
    async (workspace) =>
      (
        await fetch("/api/workspace/file", {
          method: "PUT",
          headers: { "X-Workspace": workspace },
          body: JSON.stringify({ path: "new.md", content: "x" }),
        })
      ).status,
    `${login}/${second}`,
  );
  expect(status).toBe(409);
  expect(await github.readFile(login, "new.md")).toBeNull();
});

test("a new repo is only written to once GitHub has filled it", async ({
  page,
}) => {
  const login = newLogin();
  await github.setAccount(login, { copying: 2500 });
  await createWorkspace(page, login);
  expect(await github.readFile(login, "00-Profile/profile.md")).not.toBeNull();
  expect(await github.readFile(login, "README.md")).toContain(
    "My UnitEd Workspace",
  );
});

test("a repo that stays empty isn't touched, and the page says so", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const login = newLogin();
  await signIn(page, login);
  await github.setAccount(login, { copying: 3_600_000 });
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await expect(
    page.getByText("GitHub is still setting up your workspace"),
  ).toBeVisible({ timeout: 25_000 });
  expect(await github.readFile(login, "00-Profile/profile.md")).toBeNull();
});

test("without the template the repo is created with the teacher's own key", async ({
  page,
}) => {
  const login = newLogin();
  await github.setAccount(login, { copying: "refused" });
  await createWorkspace(page, login);
  expect(await github.readFile(login, "00-Profile/profile.md")).not.toBeNull();
});

test("a template draft lands in a new workspace, also what wasn't saved yet", async ({
  page,
}) => {
  const login = newLogin();
  await github.signInAs(page.context(), login);
  await page.goto("/workspace/template");
  await interactive(page);
  await page.locator(".ProseMirror").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("My own note");
  await page.getByRole("link", { name: "Create my workspace" }).click();
  await page.waitForURL("**/workspace");
  expect(await github.readFile(login, "01-Start Here/Start Here.md")).toContain(
    "My own note",
  );
});

test("a template draft stays when the teacher already has a workspace", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await page.context().clearCookies({ name: "__Host-session" });
  await page.goto("/workspace/template");
  await interactive(page);
  await page.locator(".ProseMirror").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("My own note");
  await page.getByRole("link", { name: "Create my workspace" }).click();
  await expect(page.getByText("You already have a workspace")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("workspace-template-v1")),
  ).toContain("My own note");
  expect(
    await github.readFile(login, "01-Start Here/Start Here.md"),
  ).not.toContain("My own note");
  await page.getByRole("link", { name: "Open it" }).click();
  await expect(page.getByRole("heading", { name: "Assistant" })).toBeVisible();
});

test("sending the same draft twice is fine, a different one is not saved", async ({
  page,
}) => {
  const login = newLogin();
  await signIn(page, login);
  const create = (profile: string) =>
    page.evaluate(async (profile) => {
      const answer = await fetch("/api/workspace/create", {
        method: "POST",
        headers: { "X-Turnstile-Token": "test-token" },
        body: JSON.stringify({
          profile: {
            name: null,
            ageGroup: null,
            workedWithChildren: null,
            background: null,
            teachingWhatWhere: null,
            schedule: null,
          },
          files: [
            { path: "00-Profile/profile.md", content: profile },
            { path: "01-Start Here/Start Here.md", content: "# Grüße" },
            { path: "02-Step 1 - Goals/Goals.md", content: "# Goals" },
          ],
        }),
      });
      return [
        answer.status,
        ((await answer.json()) as { error?: string }).error,
      ];
    }, profile);
  expect(await create("# Me")).toEqual([200, undefined]);
  expect(await create("# Me")).toEqual([200, undefined]);
  expect(await create("# Someone else")).toEqual([409, "workspace_exists"]);
  expect(await github.readFile(login, "00-Profile/profile.md")).toBe("# Me");
});

test("a workspace from a cut-off attempt is used, not doubled", async ({
  page,
}) => {
  const login = newLogin();
  await signIn(page, login);
  await github.addRepo(login, "UnitEd-Workspace", "My UnitEd Workspace");
  await github.setAccount(login, { unlisted: true });
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await page.waitForURL("**/workspace");
  expect(await github.readFile(login, "00-Profile/profile.md")).not.toBeNull();
  expect(
    await github.readFile(login, "README.md", "UnitEd-Workspace-2"),
  ).toBeNull();
});

test("a tab that doesn't name its workspace only writes where it is sure", async ({
  page,
}) => {
  const login = newLogin();
  await createWorkspace(page, login);
  await github.putFile(login, "notes.md", "One");
  const signInAgain = async () => {
    await page.context().clearCookies({ name: "__Host-session" });
    await page.goto("/api/auth/github?next=/workspace/auth-complete");
    await page.waitForURL("**/workspace/auth-complete");
  };
  // Like a tab opened before the move: no X-Workspace.
  const save = (content: string, version: "newest" | "older") =>
    page.evaluate(
      async ([content, version]) => {
        const url = "/api/workspace/file";
        const read = await fetch(`${url}?path=notes.md`);
        const { sha } = (await read.json()) as { sha: string };
        const answer = await fetch(url, {
          method: "PUT",
          body: JSON.stringify({
            path: "notes.md",
            content,
            sha: version === "newest" ? sha : "0".repeat(40),
          }),
        });
        return answer.status;
      },
      [content, version],
    );

  await signInAgain();
  expect(await save("Two", "newest")).toBe(200);
  expect(await save("x", "older")).toBe(409);

  await github.addRepo(login, "holiday-photos", "Something else");
  await signInAgain();
  expect(await save("Three", "newest")).toBe(200);
  expect(await save("x", "older")).toBe(428);

  await github.addRepo(login, "Second-Workspace", "My UnitEd Workspace");
  await signInAgain();
  expect(await save("x", "newest")).toBe(428);
  expect(await github.readFile(login, "notes.md")).toBe("Three");
});
