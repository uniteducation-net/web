// Looks through a finished build for things that must never be published:
// keys, private addresses, paths of the machine it was built on, services we
// left. Usage: pnpm check:output (after pnpm build)
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, ".cloudflare/output/v1");

const FORBIDDEN = [
  [
    "private key",
    /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s*[A-Za-z0-9+/=\\]{20,}/,
  ],
  [
    "API key",
    /\b(?:sk-(?:ant|or|proj)-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35})\b/,
  ],
  ["workers.dev address", /[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/],
  ["Access address", /[a-z0-9-]+\.cloudflareaccess\.com/],
  ["ImageKit", /ik\.imagekit\.io/],
  ["Acumbamail", /acumbamail/i],
  ["Vercel", /_vercel\/|vercel\.app\b|vercel-insights/],
  ["end-to-end test build", /localhost:4010|ai-stub/],
  ["local settings", /SESSION_SECRET=/],
  ["build path", new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))],
  ["home folder", /\/(?:home|Users)\/[a-z][\w.-]*\/[\w.-]+/],
];

let files = 0;
const found = [];
for (const entry of readdirSync(output, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!entry.isFile()) continue;
  files++;
  const file = path.join(entry.parentPath, entry.name);
  const text = readFileSync(file, "latin1");
  for (const [what, pattern] of FORBIDDEN) {
    const match = pattern.exec(text);
    if (!match) continue;
    const around = text.slice(Math.max(0, match.index - 60), match.index + 60);
    found.push(
      `${what}: ${path.relative(output, file)}\n    …${around.replace(/\s+/g, " ")}…`,
    );
  }
}
if (files === 0)
  throw new Error("No build output found — run the build first.");
if (found.length > 0) {
  console.error(found.join("\n"));
  process.exit(1);
}
console.log(`${files} files checked, nothing private in them.`);
