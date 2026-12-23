import { expect, test } from "@playwright/test";

// The doors: what every writing route refuses before it does anything.

const ANONYMOUS = [
  "/api/chat",
  "/api/newsletter",
  "/api/workspace/template-step",
];
const SIGNED_IN = [
  "/api/agent",
  "/api/settings",
  "/api/workspace/create",
  "/api/workspace/save-chat",
];
const from = (address: string) => ({ "cf-connecting-ip": address });
let next = Math.floor(Math.random() * 60_000);
const someone = () => from(`198.19.${(next >> 8) & 255}.${next++ & 255}`);

for (const path of ANONYMOUS) {
  test(`${path} asks for the human check first`, async ({ request }) => {
    const response = await request.post(path, {
      data: "not json",
      headers: someone(),
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({
      error: "human_check_required",
    });
  });
}

for (const path of SIGNED_IN) {
  test(`${path} needs a session`, async ({ request }) => {
    const response = await request.post(path, { data: {}, headers: someone() });
    expect(response.status()).toBe(401);
  });
}

for (const path of [...ANONYMOUS, "/api/auth/logout"]) {
  test(`${path} refuses other sites`, async ({ request }) => {
    const elsewhere: Record<string, string>[] = [
      { "sec-fetch-site": "cross-site" },
      { origin: "https://evil.example" },
    ];
    for (const headers of elsewhere) {
      const response = await request.post(path, {
        data: {},
        headers: { ...someone(), ...headers },
      });
      expect(response.status()).toBe(403);
      expect(await response.json()).toMatchObject({ error: "access_denied" });
    }
  });
}

test("too many requests are slowed down, per person", async ({ request }) => {
  const headers = someone();
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const response = await request.post("/api/newsletter", {
      data: {},
      headers,
    });
    statuses.push(response.status());
  }
  expect(statuses.slice(0, 5)).toEqual([403, 403, 403, 403, 403]);
  expect(statuses).toContain(429);
  const other = await request.post("/api/newsletter", {
    data: {},
    headers: someone(),
  });
  expect(other.status()).toBe(403);
});

test("the newsletter without its address says so", async ({ request }) => {
  const response = await request.post("/api/newsletter", {
    data: { email: "someone@example.com" },
    headers: { ...someone(), "x-turnstile-token": "test" },
  });
  expect(response.status()).toBe(503);
  expect(await response.json()).toMatchObject({ error: "not_configured" });
});

test("a finished check counts for this address only", async ({ request }) => {
  const mine = someone();
  const first = await request.post("/api/workspace/template-step", {
    data: { profile: {} },
    headers: { ...mine, "x-turnstile-token": "test" },
  });
  expect(first.status()).toBe(200);
  const cookie = first.headers()["set-cookie"].split(";")[0];
  expect(first.headers()["set-cookie"]).toMatch(
    /^__Host-human=.*HttpOnly.*SameSite=strict/i,
  );

  const again = await request.post("/api/workspace/template-step", {
    data: { profile: {} },
    headers: { ...mine, cookie },
  });
  expect(again.status()).toBe(200);
  const elsewhere = await request.post("/api/workspace/template-step", {
    data: { profile: {} },
    headers: { ...someone(), cookie },
  });
  expect(elsewhere.status()).toBe(403);
});
