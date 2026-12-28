// Throwaway secrets for one run of the end-to-end tests. The Turnstile value is
// Cloudflare's documented test secret; the GitHub key only signs for the
// stand-in (fake-github.mjs).

import { generateKeyPairSync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

// PKCS#1, the form GitHub hands out.
const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const values = {
  SESSION_SECRET: randomBytes(32).toString("hex"),
  TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
  GITHUB_APP_ID: "1",
  GITHUB_APP_SLUG: "united-test",
  GITHUB_APP_PRIVATE_KEY: Buffer.from(privateKey).toString("base64"),
  GITHUB_CLIENT_ID: "test-client",
  GITHUB_CLIENT_SECRET: "test-secret",
  GITHUB_WORKSPACE_TEMPLATE: "united-test/template",
};
writeFileSync(
  ".dev.vars.e2e",
  Object.entries(values)
    .map(([name, value]) => `${name}=${value}\n`)
    .join(""),
);
