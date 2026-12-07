# Security

Security notes for maintainers and coding agents. They cover the public site and the ICM teacher workspace app. When you add, move or remove a guard, update the table below in the same change.

This repository is public. The reporting policy for outside researchers is [`SECURITY.md`](../SECURITY.md) at the repo root, and the site serves its RFC 9116 contact file at `/.well-known/security.txt` (`src/app/.well-known/security.txt/route.ts`, content in `src/lib/security-txt.ts`). Keep both in step, and renew `SECURITY_TXT_EXPIRES` before it passes: `src/lib/security-txt.test.ts` fails 30 days ahead. Write about open weaknesses here in terms of what to fix, not how to exploit them.

## How the app is protected

There are four trust boundaries.

1. **Anonymous site.** Public pages (updates, events, resources, legal) are rendered on the server from MDX and public GitHub repos. The anonymous API routes are the newsletter form (`/api/newsletter`), the onboarding chat (`/api/chat`) and the template workspace step (`/api/workspace/template-step`). All three are guarded by BotID. The two that spend the project's AI Gateway key (chat and template step) also have hard input caps.
2. **GitHub-authenticated workspace.** Sign-in goes through a GitHub App (OAuth with `state` and PKCE). There is no database. The session is the encrypted `session` cookie (JWE, `dir` + `A256GCM`, keyed by `SESSION_SECRET`; httpOnly, `SameSite=Lax`, `Secure` in production, 30 days). It holds the GitHub user tokens, the installation id, the chosen repo and any own AI keys. The short-lived `oauth_state` and `auth_next` cookies are HS256-signed with the same secret. The teacher's GitHub repo is the data store.
3. **AI chat and agent.** The browser posts the whole chat history, so everything in it is untrusted. The server cleans and size-caps it. The agent's tools write only to the session's repo. Paths the model chooses must pass `isValidAgentWritePath()`; `createNextStep` writes fixed paths built on the server. The tools also read the public Resources repo, the external ICM reference repo and provider pages listed in the Resources index, never a URL the model picks. Text from all of these is framed as reference material in the prompts. That lowers prompt-injection risk but does not remove it, so the hard limits are the tool rules: no hidden paths, size caps on file reads and listings, no delete tool.
4. **Outbound fetches.** Most targets are fixed on the server: GitHub, the AI providers and the newsletter webhook. The one exception is provider pages, whose URLs come from repo content (the Resources index). These go through an SSRF guard.

Across all of them, `next.config.ts` sends a CSP and the other security headers on every path.

Route handlers get no built-in Origin check (only Server Actions do), and `req.json()` also parses a `text/plain` form post. That is why every mutating route calls `isBotRequest()` itself.

## Guards and where they live

| Concern | Guard (function) | File | What it does |
| --- | --- | --- | --- |
| CSRF / cross-site posts | `isBotRequest()`, which runs `isCrossOriginRequest()` | `src/lib/botid.ts` | If `Sec-Fetch-Site` is present, it must be `same-origin` (`same-site` is refused too). Otherwise the `Origin` host must equal `x-forwarded-host`, or `host` when `x-forwarded-host` is absent. An unparseable `Origin` (such as `null`) is refused. A request with no `Origin` (curl, server-to-server) passes, because it carries no ambient cookie. Runs in every environment, including dev. |
| Bots on mutating routes | `isBotRequest()`, which runs `checkBotId()` | `src/lib/botid.ts`, `src/instrumentation-client.ts` | Vercel BotID server check, run after the origin check. It is skipped when `NODE_ENV` is not `production` or when `BOTID_DISABLED=1`. The `protect` list in `instrumentation-client.ts` attaches the challenge headers on the client. |
| Open redirect | `sanitizeNext()` | `src/lib/session.ts` | Accepts only a path that starts with a single `/`. Resolves it with WHATWG `URL` against a dummy origin and refuses anything that leaves the origin or normalises to `//`. Falls back to `/workspace`. Applied when the flow starts (`src/app/api/auth/github/route.ts`), in the callback, and in `/installed`, including on values read back from signed cookies. |
| Forged OAuth bounce cookies | `sealOAuthState()` / `unsealOAuthState()`, `sealAuthNext()` / `unsealAuthNext()` | `src/lib/session.ts` | Signed, expiring cookies (30 min and 10 min). A forged or edited cookie fails verification. Signing does not stop replay of a genuine cookie the attacker got from their own sign-in, for example one planted from a sibling subdomain (cookie tossing); the same holds for the `session` cookie. `__Host-` cookie names would block that, and the app does not use them yet. |
| Login CSRF on GitHub-initiated callbacks | the stateless branch of `GET` | `src/app/api/auth/github/callback/route.ts` | A callback without `state` (sent after an install or permission update) is completed only if the browser already has a session for the same GitHub login. Otherwise the user is sent back to `/api/auth/github` to restart with `state` and PKCE. |
| Install binding and token rotation | `GET` | `src/app/api/auth/github/installed/route.ts` | `installation_id` must appear in the session user's `/user/installations` and pass `isPersonalInstallation()` (`src/lib/github.ts`). The route re-reads the session before saving, so a refresh token rotated earlier in the same request is not overwritten. |
| Account switch | `mergeAuthSession()` | `src/lib/session.ts` | A different GitHub login gets a fresh session. The repo and own keys never carry over to another account. |
| Untrusted chat history | `sanitizeUIMessages()` | `src/lib/ui-message-guard.ts` | Keeps only `user` and `assistant` messages. Drops `file` and `reasoning-file` parts, any part with `approval` data or an approval state, and messages left empty. Used by `src/app/api/chat/route.ts` and `src/app/api/agent/route.ts`. |
| AI cost and input size | `HARD_MAX_MESSAGES`, `MAX_INPUT_CHARS` (chat); `MAX_AGENT_MESSAGES`, `MAX_GATEWAY_INPUT_CHARS`, `MAX_OWN_KEY_INPUT_CHARS` (agent); `AGENT_MAX_STEPS`; `GATEWAY_MAX_OUTPUT_TOKENS` | `src/app/api/chat/route.ts`, `src/app/api/agent/route.ts`, `src/lib/agent.ts`, `src/lib/llm.ts` | Chat over the cap gets 400 or 413. Agent over the cap gets a UI stream error that the panel shows inline. Tool rounds are capped per reply, and on the free tier output tokens are capped too. |
| Free-tier daily limit | `getFairUse()`, `addFairUseTokens()`, `FREE_TIER_DAILY_TOKEN_LIMIT` | `src/lib/fair-use.ts` | Counts tokens in the signed `fu` cookie. This is a courtesy limit, not enforcement (see Open follow-ups). |
| Background evaluation size | `clipEvaluationText()`, `MAX_EVALUATION_TEXT_CHARS` | `src/lib/evaluation.ts` | `evaluateState()` always runs on the project's AI Gateway key. A text state (profile plus latest reflection) is capped at 16,000 characters, keeping the start and the end, so an oversized `profile.md` cannot inflate the cost. |
| Agent reads | `readFile` / `listFiles` tools, `MAX_TOOL_FILE_CHARS`, `MAX_TOOL_LIST_FILES` | `src/lib/agent.ts` | Refuses files over the size cap instead of truncating them, so a cut-off copy is never written back. Caps file listings and reports `truncated` and `total`. `readIcmReference` cuts the external repo's file at `MAX_ICM_REFERENCE_CHARS` (30,000 characters) and marks it as truncated; the Start Here excerpt is cut to 3,000 characters. |
| Agent writes | `isValidAgentWritePath()` | `src/lib/workspace-paths.ts` (used by `writeFile` in `src/lib/agent.ts`) | Applies the `isValidPath()` rules and also refuses any path segment that starts with `.`, which keeps writes out of `.github/`, `.devcontainer/` and similar. |
| Path traversal | `isValidPath()` | `src/lib/workspace-paths.ts` | Refuses absolute paths, `..`, backslashes, control characters, empty segments and paths over 500 characters. Used by `src/app/api/workspace/file/route.ts`, `src/app/api/workspace/create/route.ts` and agent reads. |
| Prompt injection | `AGENT_SYSTEM_PROMPT`, ICM reference framing, `START_HERE_SYSTEM_PROMPT` and `generateStartHere()` | `src/lib/agent.ts`, `src/lib/provisioning.ts` | The system prompt says tool output is reference only. External ICM reference text gets a reference-only preamble. The Start Here excerpt is labelled and wrapped in `<<<` / `>>>` delimiters. |
| SSRF | `fetchProviderExcerpt()`, using `guardedFetch` / `guardedDispatcher` and `fetchUntrustedUrl()` | `src/lib/fetch-provider.ts` | The first URL must be `https://`. `fetchUntrustedUrl()` re-validates every redirect hop (scheme, localhost names, private IP literals; at most 10 hops), but a hop may downgrade to plain `http://`. An undici `Agent` whose `connect.lookup` refuses any private, loopback, link-local, CGNAT or metadata address catches DNS rebinding. Also: 10 s timeout, 1 MB read cap, results cached per URL (see Memory growth). |
| XSS through JSON-LD | `serializeJsonLd()` | `src/lib/site.ts` | Runs `JSON.stringify` and escapes `<` as `\u003c`. Used in `src/app/(site)/[lang]/layout.tsx`, the updates and events detail pages and `src/app/(app)/resources/all/[...path]/page.tsx`. |
| Draft leakage | `isDraft()` | `src/lib/content.ts` | Drafts are left out of `getAllContent()` (all listings), `src/app/sitemap.ts` and `src/app/llms-full.txt/route.ts`. The updates detail page returns 404 for them. |
| Memory growth | `cacheTree()`, `CACHE_MAX_KEYS`, `CACHE_MAX_ENTRIES` | `src/app/api/workspace/tree/route.ts` | Sweeps expired entries on every write and evicts the oldest key past the limit. Never caches outsized trees. |
| Memory growth (provider pages) | `excerptCache` in `fetchProviderExcerpt()` | `src/lib/fetch-provider.ts` | Caches each URL's excerpt for 1 hour, or 1 minute after a failure. TTL only, with no sweep or key cap, because keys are limited to provider URLs in the project's Resources repo (`RESOURCES_REPO`). It also limits how often anonymous `/api/workspace/template-step` calls make a server instance fetch the same provider page. |
| Hung upstreams | `AbortSignal.timeout()` | `src/app/api/newsletter/route.ts`, `src/lib/fetch-provider.ts` | 10 s timeout on the newsletter webhook and on provider page fetches. |
| Browser hardening | `contentSecurityPolicy`, `securityHeaders` | `next.config.ts` | CSP with exact third-party origins (`connect-src` includes ImageKit and `https://openrouter.ai`) and `frame-ancestors 'self'`. Also sends `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS. |

## Checklist when adding code

- **New mutating API route (POST/PUT/PATCH/DELETE).** Call `isBotRequest()` and return `403 { error: "access_denied" }` before parsing the body or doing any work. Anonymous routes call it first. Session-gated routes call it right after the 401/409 session check, so unauthenticated traffic never triggers BotID. Also add the path and method to the `protect` list in `src/instrumentation-client.ts`, or BotID will block real users in production. Call it from the browser with a relative URL.
- **No user-driven state changes in GET handlers.** Exceptions: the OAuth navigation flow under `src/app/api/auth/github/` (protected by `state`, PKCE and the checks above), and session upkeep in `findExistingWorkspace()` (`src/lib/github.ts`), which the tree and file GET routes use to re-bind or drop the repo and installation from GitHub's own state, never from request input.
- **Redirect target from a query string, body or cookie.** Pass it through `sanitizeNext()`, even after reading it from a signed cookie.
- **New cookie that carries data across a redirect.** Sign it the way `sealAuthNext()` does, and make it short-lived, httpOnly and `SameSite=Lax`.
- **JSON-LD, or any JSON inside a `<script>` tag.** Use `serializeJsonLd()`. Never put raw `JSON.stringify` output in `dangerouslySetInnerHTML`.
- **Chat messages sent by the client.** Run `sanitizeUIMessages()` right after parsing, then enforce message-count and size caps.
- **Agent tools.** Check write paths with `isValidAgentWritePath()` and read paths with `isValidPath()`. Cap tool output size, because the context is re-sent on every step.
- **Fetching a URL from users, repo content or any other untrusted source.** Never use plain `fetch`. Reuse the guarded fetch in `src/lib/fetch-provider.ts`: HTTPS for the first URL, `fetchUntrustedUrl()` for redirects (later hops may be plain `http://`), and the DNS-checked undici dispatcher. `guardedFetch` is private to that module today, so export it or move it to its own module rather than writing a second guard.
- **New third-party API called from the browser.** Add its exact origin to `connect-src` in `next.config.ts` (and to `img-src`, `frame-src` or `script-src` if needed). Server-side calls need no CSP change.
- **Text from outside repos or web pages sent to a model.** Label it as reference material, put delimiters around it, and say in the system prompt that instructions inside it are ignored.
- **Content types with a `draft` field.** Every new listing, detail page, feed or export must check `isDraft()`.
- **In-memory caches** (module-level `Map`s). Bound them with a TTL, an expiry sweep, a maximum key count and a size limit on stored values. Warm serverless instances keep them alive. A TTL alone is enough only when the keys come from a curated source, as with `excerptCache`; if callers can choose the keys, the sweep and key cap are required.
- **Outbound fetches.** Always set a timeout (`AbortSignal.timeout()`), and cap the bytes read from untrusted bodies.
- **Secrets.** Keep them in server-only environment variables (never `NEXT_PUBLIC_`). Never log them. Own AI keys live only in the session cookie, and the UI shows only their last 4 characters.

## Dependencies

- **pnpm version.** Use pnpm 10.34.9 for anything that writes the lockfile (`install`, `add`, `update`, `remove`) and for audits: `npx -y pnpm@10.34.9 <command>`. Older 10.28 rewrites the lockfile's `libc` markers. Running scripts (`pnpm test`, `pnpm lint`) does not touch the lockfile.
- **Direct pins.**
  - `next` and `eslint-config-next` are exact at 16.5.0, and `@next/mdx` is `^16.5.0`. Upgrade them together.
  - `@ai-sdk/provider-utils` is pinned exactly, because `src/lib/fetch-provider.ts` depends on its `fetchUntrustedUrl()` and `validateDownloadUrl()`.
  - `undici` is a direct dependency, imported statically by `src/lib/fetch-provider.ts`. It is listed in `serverExternalPackages` in `next.config.ts` so it is traced into the Vercel function.
  - `vite` is an explicit devDependency so that `vitest` resolves a patched version.
- **Transitive fixes** go in `overrides` in `pnpm-workspace.yaml`. Scope each one to the vulnerable range and keep it on the major the parent expects, e.g. `"undici@>=7.0.0 <7.30.1": "^7.30.1"`. Add a comment with the audit date, the advisory and the path. Remove an override once the parent ships the fix.
  - Exceptions: `linkify-it: ">=5.0.2"` (ansi-to-react expects `^3`, resolves to 6.x) and `toml: ">=5.0.1"` (remark-mdx-frontmatter expects `^3`, resolves to 5.x). No patched release exists on the parent's major, so both are major jumps, and the YAML header comment's "pinned to the major each parent already expects" does not hold for them. They are also unscoped, open-ended `>=` ranges, so a fresh resolve could move them to a newer major. Bound them the next time dependencies are touched, e.g. `"toml@<5.0.1": "^5.0.1"`, and re-test MDX frontmatter parsing after changing `toml`.
- **Commit together.** `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` go in one commit.

Audit:

```sh
npx -y pnpm@10.34.9 audit          # all dependencies
npx -y pnpm@10.34.9 audit --prod   # runtime dependencies only
npx -y pnpm@10.34.9 why <package>  # find which parent pulls it in
npx -y pnpm@10.34.9 install        # after editing overrides
```

Status on 2026-12-07: **1 low** advisory, down from 111 before the December hardening. The remaining one is KaTeX `<0.18.2` (prototype pollution, GHSA-238p-pmpm-9mq7), pulled in by `@streamdown/math`. The fix needs KaTeX 0.18, which `@streamdown/math` does not support yet.

## Testing security changes locally

Security unit tests (Vitest, node environment, `src/**/*.test.ts`):

| File | Covers |
| --- | --- |
| `src/lib/botid.test.ts` | Cross-origin guard in `isBotRequest()` |
| `src/lib/session-auth-next.test.ts` | `sanitizeNext()` cases plus a fuzz test that no output leaves the origin; `auth_next` seal/unseal |
| `src/lib/merge-auth-session.test.ts` | `mergeAuthSession()` on the same login vs an account switch |
| `src/lib/is-personal-installation.test.ts` | `isPersonalInstallation()` |
| `src/lib/ui-message-guard.test.ts` | `sanitizeUIMessages()` |
| `src/lib/workspace-paths.test.ts` | `isValidPath()`, `isValidAgentWritePath()` |
| `src/lib/fetch-provider.test.ts` | SSRF guard with mocked DNS (metadata, private, mixed and IPv6-mapped answers) |

Commands (scripts from `package.json`; there is no typecheck script):

```sh
pnpm test                 # vitest run (75 tests pass as of 2026-12-07)
pnpm exec tsc --noEmit    # typecheck
pnpm lint                 # eslint
pnpm build                # production build
```

**Local production server.** BotID's server check needs Vercel's OIDC context, which a local `next start` does not have, so disable it there. The cross-origin check still runs. `next dev` skips BotID automatically. The server process shows up as `next-server` in `ps`.

```sh
BOTID_DISABLED=1 pnpm start -p 3123
```

**Cross-site checks with curl.** These were verified against `next start` on 2026-12-07. Use an empty JSON body so nothing is forwarded upstream.

```sh
B=http://localhost:3123/api/newsletter
# Cross-site (or same-site) Fetch Metadata -> 403 {"error":"access_denied"}
curl -s -w ' %{http_code}\n' -X POST $B -H 'Content-Type: application/json' -H 'Sec-Fetch-Site: cross-site' -d '{}'
# Foreign Origin, no Fetch Metadata -> 403
curl -s -w ' %{http_code}\n' -X POST $B -H 'Content-Type: application/json' -H 'Origin: https://evil.example' -d '{}'
# Same origin -> passes the guard, then 400 {"error":"bad_request"} from validation
curl -s -w ' %{http_code}\n' -X POST $B -H 'Content-Type: application/json' -H 'Sec-Fetch-Site: same-origin' -d '{}'
```

On Vercel previews BotID is active. Set `BOTID_DISABLED=1` there only if automated end-to-end tests need it, and never set it in Production.

## Open follow-ups

These were left out of the December hardening on purpose. They need decisions or settings outside the code. The same list is tracked in `docs/plans/icm-workspace-plan/99-known-issues.md`, issue 12.

- [ ] **Absolute session lifetime.**
  - Why: the session is a 30-day cookie that is re-issued whenever `setSession()` runs, including on every token refresh in `getValidUserToken()`. An active (or stolen) cookie therefore never expires on its own.
  - Action: store the original sign-in time in the session and force a new sign-in after a fixed maximum, however often the cookie is refreshed.
  - Until then: there is no server-side session revocation. Logout deletes only the calling browser's cookie, and a copied cookie stays valid until it expires. To end every session, rotate `SESSION_SECRET`; this also invalidates in-flight `oauth_state` and `auth_next` cookies and resets the `fu` counters. To cut off one teacher, they must uninstall the GitHub App. Revoking only the user authorization leaves the routes that use the installation token (tree, file, agent) working for anyone holding the cookie.
- [ ] **Server-side fair-use limit for the free AI tier.**
  - Why: `FREE_TIER_DAILY_TOKEN_LIMIT` is counted in the `fu` cookie. Agent usage is reported back by the browser through `/api/settings`, and deleting the cookie resets the count. Also, `createNextStep` runs its background evaluation (`evaluateState()` in `src/lib/evaluation.ts`) on the project's AI Gateway key for every session, own-key ones included. For own-key sessions those tokens are not metered. The text it sends is size-capped (`clipEvaluationText()`), so each call's cost is bounded.
  - Action: count tokens on the server per GitHub login (and per IP for anonymous routes) in a shared store such as a KV/Redis database. Count the `createNextStep` evaluations too.
- [ ] **Vercel WAF rate limits** for `/api/newsletter`, `/api/agent` and `/api/workspace/template-step`.
  - Why: BotID stops automated clients, but not a real browser repeating requests. These routes spend the AI Gateway key or the newsletter quota.
  - Action: in the Vercel dashboard, add per-IP rate-limit rules under Firewall. If `/api/chat` has no rule yet, add one too (see `docs/plans/icm-workspace-plan/99-known-issues.md`, issue 3).
- [ ] **AI Gateway budget cap.**
  - Why: it is the final backstop if every other limit fails.
  - Action: confirm a hard budget and spend alerts are set on the project (`docs/plans/icm-workspace-plan/14-deploy.md`, step 2).
- [ ] **Fork or pin `ICM_REFERENCE_REPO`.**
  - Why: the default, set in `icmReferenceRepoCoords()` in `src/lib/public-github.ts`, is a third-party public repo that is read live. Its text reaches the agent and the Start Here generator. It is framed as reference material, but its owner can change it at any time.
  - Action: fork it into the project's GitHub organisation and point `ICM_REFERENCE_REPO` at the fork.
- [ ] **Turn on GitHub private vulnerability reporting.**
  - Why: `SECURITY.md` and `security.txt` offer it as the second reporting channel, but it is off on the repo, so outside researchers can only use email for now.
  - Action: a repo admin enables it under Settings → Code security → Private vulnerability reporting, then checks that the Security tab shows **Report a vulnerability**.
- [ ] **Renew `security.txt` by 2027-11-01.**
  - Why: `SECURITY_TXT_EXPIRES` in `src/lib/security-txt.ts` is 2027-12-01, and clients ignore an expired file. `src/lib/security-txt.test.ts` warns 30 days ahead, but nothing runs it on a schedule.
  - Action: set a new date under a year ahead, re-check the contacts, and run `pnpm test`.
- [ ] **KaTeX low advisory.**
  - Why: the fix needs KaTeX 0.18, a major jump that `@streamdown/math` does not support yet. Forcing it with an override would risk breaking math rendering in chat.
  - Action: upgrade when `@streamdown/math` supports KaTeX 0.18.2 or later, then re-run the audit.

## Change history

### 2026-12 hardening

- `cd1a921`: Next.js 16.3.6 to 16.5.0, which closes two critical unauthenticated RCEs, an image-optimizer SSRF, a server action DoS and a sharp/librsvg CVE. `shadcn`, `zod` and `vitest` were bumped within their ranges, and `vite` became an explicit devDependency so `vitest` resolves a patched version. pnpm overrides (mostly range-scoped) for vulnerable transitive dependencies. Audit went from 111 advisories to 1 low.
- `361dfd0`: hardened the auth flow, API routes, agent tools and rendering:
  - `sanitizeNext()` open-redirect fix, and the login-CSRF guard on stateless callbacks
  - the session re-read in `/installed`, and the cross-origin check in `isBotRequest()`
  - `sanitizeUIMessages()` and the agent caps, and the agent write-path rule with reference framing
  - the SSRF-safe provider fetch and JSON-LD escaping
  - drafts kept off detail pages, the sitemap and `llms-full.txt`, plus the bounded tree cache and the newsletter timeout
  - CSP `connect-src` for OpenRouter, and the profile sha in `createNextStep` (fixes a GitHub 422)
- `d082511`: fixes from the independent review:
  - undici became a direct, statically imported dependency with a connect-time DNS check, because the SDK's runtime `require` failed on Vercel
  - `sanitizeNext()` refuses results that normalise to `//`, with a fuzz test
  - agent size caps are split between the free tier and own keys, and an over-cap request now gets a stream error
- `21b4312`: the home hero "Get involved" link is now locale-prefixed. The unprefixed link caused a prefetch loop through the `/` to `/{lang}` redirect.
- Public security policy: `SECURITY.md` (reporting channels, scope, safe harbour) and `/.well-known/security.txt`. Also size caps on background evaluation text (`clipEvaluationText()`) and on `readIcmReference` output.
