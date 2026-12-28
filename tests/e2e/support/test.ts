import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test as base,
  type BrowserContext,
  type Page,
} from "@playwright/test";

const GITHUB = "http://localhost:4010";

/** Cloudflare's script, replaced so the tests don't depend on their network:
 *  it "solves" at once. The server still checks the token with Cloudflare,
 *  against their documented test secret. */
const FAKE_TURNSTILE = `window.turnstile = {
  render: (element, options) => { setTimeout(() => options.callback("test-token"), 10); return "1"; },
  remove: () => {},
};`;

let visitors = Math.floor(Math.random() * 60_000);

interface Fixtures {
  /** Problems the pages reported in the console, checked after each test. */
  problems: string[];
}

export const test = base.extend<Fixtures>({
  problems: [
    async ({ context }, run) => {
      const problems: string[] = [];
      context.on("console", (message) => {
        if (message.type() !== "error") return;
        // The browser logs every 4xx answer; the tests check those themselves.
        if (/^Failed to load resource/.test(message.text())) return;
        problems.push(message.text());
      });
      context.on("weberror", (error) => problems.push(String(error.error())));
      await run(problems);
      expect(problems, "errors in the browser console").toEqual([]);
    },
    { auto: true },
  ],

  context: async ({ context }, run) => {
    // Every test is its own visitor, so the limits per address don't add up.
    visitors += 1;
    const address = `198.18.${(visitors >> 8) & 255}.${visitors & 255}`;
    await context.route("http://localhost:3000/**", async (route) => {
      await route.continue({
        headers: { ...route.request().headers(), "cf-connecting-ip": address },
      });
    });
    await context.route("https://challenges.cloudflare.com/**", (route) =>
      route.fulfill({ contentType: "text/javascript", body: FAKE_TURNSTILE }),
    );
    await run(context);
  },
});

export { expect };

let accounts = 0;
/** A new GitHub account each time: nothing is left over from an earlier run. */
export const newLogin = () =>
  `teacher-${Date.now().toString(36)}-${accounts++}`;

const control = async (method: string, path: string, data: object) => {
  const response = await fetch(`${GITHUB}/test/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  expect(response.ok).toBe(true);
};

export const github = {
  /** Who sits at this browser. Without anyone, signing in is cancelled. */
  signInAs: (context: BrowserContext, login: string) =>
    context.addCookies([
      { name: "fake_login", value: login, domain: "localhost", path: "/" },
    ]),
  /** See /test/account in fake-github.mjs. */
  setAccount: (
    login: string,
    set: { copying?: number | "refused"; unlisted?: boolean },
  ) => control("PUT", "account", { login, set }),
  addRepo: (login: string, repo: string, description: string) =>
    control("PUT", "repo", { login, repo, description }),
  putFile: (
    login: string,
    path: string,
    content: string,
    encoding = "utf8",
    repo = "UnitEd-Workspace",
  ) => control("PUT", "file", { login, repo, path, content, encoding }),
  async readFile(
    login: string,
    path: string,
    repo = "UnitEd-Workspace",
  ): Promise<string | null> {
    const query = new URLSearchParams({ login, repo, path });
    const response = await fetch(`${GITHUB}/test/file?${query}`);
    return response.ok ? await response.text() : null;
  },
};

/** Waits until React has taken over the page; a click before that is lost. */
export const interactive = (page: Page) =>
  page.waitForFunction(() => {
    const buttons = [...document.querySelectorAll("button")];
    return (
      buttons.length > 0 &&
      buttons.every((button) =>
        Object.keys(button).some((key) => key.startsWith("__reactProps")),
      )
    );
  });

/** Signs in the way the button does, without the small window. */
export async function signIn(page: Page, login: string) {
  await github.signInAs(page.context(), login);
  await page.goto("/api/auth/github?next=/workspace/start");
  await expect(page.getByText(`@${login}`)).toBeVisible();
  await interactive(page);
}

export async function createWorkspace(page: Page, login: string) {
  await signIn(page, login);
  await page.getByRole("button", { name: "Go to workspace" }).click();
  await page.waitForURL("**/workspace");
  await expect(page.getByRole("heading", { name: "Assistant" })).toBeVisible();
  await interactive(page);
}

export const sessionCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === "__Host-session");

/** WCAG 2.2 AA, as far as a program can tell. */
export async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // The wordmark: WCAG doesn't ask for contrast in logos.
    .exclude('[aria-label="Unite Education — home"]')
    .analyze();
  expect(
    violations.flatMap(({ id, nodes }) =>
      nodes
        .slice(0, 6)
        .map(
          ({ target, any }) =>
            `${id}: ${target.join(" ")} ${any[0]?.message ?? ""}`,
        ),
    ),
  ).toEqual([]);
}
