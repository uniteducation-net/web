import { checkAccessibility, expect, interactive, test } from "./support/test";

const PATHS = [
  "",
  "/about",
  "/events",
  "/events/spring-workshop-2026",
  "/get-involved",
  "/get-involved/donate",
  "/get-involved/membership",
  "/get-involved/membership/join",
  "/get-involved/partner",
  "/get-involved/share-knowledge",
  "/get-involved/volunteer",
  "/get-involved/volunteer/join",
  "/team",
  "/team/fini",
  "/terms",
  "/terms/impressum",
  "/terms/privacy",
  "/terms/terms",
  "/terms/licence",
  "/terms/copyright",
  "/terms/community",
  "/updates",
  "/updates/how-it-started",
];
const APP_PATHS = [
  "/resources",
  "/resources/all",
  "/workspace/start",
  "/workspace/template",
  "/en/no-such-page",
  "/de/no-such-page",
];

for (const path of [
  ...PATHS.flatMap((path) => [`/en${path}`, `/de${path}`]),
  ...APP_PATHS,
]) {
  test(`${path} is complete and accessible`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const response = await page.goto(path);
    expect(response?.status()).toBe(path.includes("no-such") ? 404 : 200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main")).toHaveCount(1);
    if (!path.startsWith("/workspace")) {
      await expect(
        page.getByRole("link", { name: /^Impressum/ }).last(),
      ).toBeVisible();
    }
    await checkAccessibility(page);
    // The narrowest screen WCAG asks for: nothing scrolls sideways.
    await page.setViewportSize({ width: 320, height: 640 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      )
      .toBeLessThanOrEqual(0);
  });
}

test("no link on the site leads nowhere", async ({ page, request }) => {
  test.setTimeout(90_000);
  const seen = new Set<string>();
  const broken: string[] = [];
  const queue = ["/en", "/de", "/resources", "/resources/all"];
  while (queue.length > 0) {
    await Promise.all(
      queue.splice(0, 6).map(async (path) => {
        if (seen.has(path)) return;
        seen.add(path);
        const response = await request.get(path);
        if (!response.ok()) return broken.push(`${response.status()} ${path}`);
        if (!response.headers()["content-type"]?.includes("html")) return;
        const html = await response.text();
        for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
          if (href === "#" || href === "") broken.push(`empty link on ${path}`);
          const [target] = href.split("#");
          if (
            target.startsWith("/") &&
            !target.startsWith("/api/") &&
            !seen.has(target)
          ) {
            queue.push(target.replaceAll("&amp;", "&"));
          }
        }
      }),
    );
  }
  expect(broken).toEqual([]);
  expect(seen.size).toBeGreaterThan(60);
  await page.close();
});

test("the menu on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/about");
  await interactive(page);
  await page.getByRole("button", { name: "Reject" }).click();
  const button = page.getByRole("button", { name: "Main Menu" });
  const menu = page.getByRole("navigation", { name: "Main Menu" });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();
  await expect(menu).toBeVisible();
  await checkAccessibility(page);
  await expect(menu.getByRole("link", { name: "Donate" })).toHaveAttribute(
    "href",
    "/en/get-involved/donate",
  );
  await expect(menu.getByRole("link", { name: "Start now" })).toHaveAttribute(
    "href",
    "/workspace",
  );

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();

  // A link to a place on the same page closes the menu too.
  await button.click();
  await menu.getByRole("button", { name: "About" }).click();
  await menu.getByRole("link", { name: /Values/ }).click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/#values$/);
});

test("the keyboard can jump over the menu", async ({ page }) => {
  await page.goto("/de");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Zum Inhalt springen" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

test("the milestones stand still for whoever wants that", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/about");
  await expect(
    page.getByRole("button", { name: "Start automatic changes" }),
  ).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("button", { name: "Stop automatic changes" }).click();
  await expect(
    page.getByRole("button", { name: "Start automatic changes" }),
  ).toBeVisible();
});

test("refusing cookies is one click, and can be changed", async ({
  page,
  context,
}) => {
  await page.goto("/de");
  await interactive(page);
  await page.getByRole("button", { name: "Ablehnen" }).click();
  await expect(
    page.getByRole("region", { name: "Cookie-Einstellungen" }),
  ).toBeHidden();
  await page.reload();
  await interactive(page);
  await expect(
    page.getByRole("region", { name: "Cookie-Einstellungen" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Cookie-Einstellungen" }).click();
  await expect(
    page.getByRole("region", { name: "Cookie-Einstellungen" }),
  ).toBeVisible();
  // The choice itself, and nothing that recognizes the visitor.
  const cookies = await context.cookies();
  expect(cookies.map(({ name }) => name)).toEqual(["ue_consent"]);
  expect(decodeURIComponent(cookies[0].value)).toBe(
    '{"v":2,"analytics":false,"external":false,"decided":true}',
  );
});

test("no page offers or mentions a newsletter", async ({ request }) => {
  for (const path of ["/updates", "/terms/privacy", ""])
    for (const lang of ["de", "en"]) {
      const response = await request.get(`/${lang}${path}`);
      expect(response.status()).toBe(200);
      expect(await response.text()).not.toMatch(/newsletter|acumbamail/i);
    }
});

test("addresses from before the move still answer", async ({ request }) => {
  for (const [old, type] of [
    ["/en/opengraph-image-196xyf?b28313a2", "image/png"],
    ["/de/opengraph-image-196xyf", "image/png"],
    ["/resources/opengraph-image-1rkqf6", "image/png"],
    [
      "/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/a-4-a/c.js",
      "javascript",
    ],
  ]) {
    const response = await request.get(old);
    expect(response.status(), old).toBe(200);
    expect(response.headers()["content-type"]).toContain(type);
  }
});

test("only the canonical address may be indexed", async ({ request }) => {
  const response = await request.get("/en");
  expect(response.headers()["x-robots-tag"]).toBe("noindex");
  expect(await response.text()).toContain(
    'rel="canonical" href="https://uniteducation.net/en"',
  );
});

test("browsers keep the hashed build files, but not a missing one", async ({ request }) => {
  const page = await (await request.get("/en")).text();
  const file = /\/_next\/static\/[^"]+\.js/.exec(page)?.[0];
  const response = await request.get(file!);
  expect(response.headers()["cache-control"]).toBe(
    "public, max-age=31536000, immutable",
  );

  for (const path of [
    "/_next/static/chunks/missing.js",
    "/media/missing.webp",
    "/vinext-client-entry-manifest.json",
  ]) {
    const missing = await request.get(path);
    expect(missing.status(), path).toBe(404);
    const headers = missing.headers();
    expect(headers["cache-control"] ?? "", path).not.toMatch(/max-age=[1-9]/);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
  }
});
