# Security

Security notes for maintainers and coding agents. They cover the public site and the ICM teacher workspace app. When you add, move or remove a guard, update the table below in the same change.

This repository is public. The reporting policy for outside researchers is [`SECURITY.md`](../SECURITY.md) at the repo root, and the site serves its RFC 9116 contact file at `/.well-known/security.txt` (`src/app/.well-known/security.txt/route.ts`, content in `src/lib/security-txt.ts`). Keep both in step, and re-check the contacts with every update. Write about open weaknesses here in terms of what to fix, not how to exploit them.

## How the app is protected

The site is one Cloudflare Worker. Every request except the hashed build files (`public/_headers`) and one small file for tabs opened before the move (`public/149e9513-…`) passes `src/worker/index.ts`, which adds the CSP with a fresh nonce and the other security headers. There are four trust boundaries.

1. **Anonymous site.** Public pages are rendered on the server from MDX and from a stored snapshot of the public Resources repo. The anonymous writing routes are the onboarding chat (`/api/chat`), the template workspace step (`/api/workspace/template-step`) and logging out. The first two ask for the human check. They spend the project's AI allowance, so they are also counted per visitor and size-capped.
2. **GitHub-authenticated workspace.** Sign-in goes through a GitHub App (OAuth with `state` and PKCE). The session is the encrypted `__Host-session` cookie (JWE, `dir` + `A256GCM`, keyed by `SESSION_SECRET`). It holds the GitHub user tokens, the installation id, the chosen repo and any own AI keys. A session ends 30 days after signing in at the latest. The server keeps the list of live session ids per login in a Durable Object (`SessionRegistry`), so a session that was ended is worthless wherever a copy of its cookie went. The teacher's GitHub repo is the data store.
3. **AI chat and agent.** The browser posts the whole chat history, so everything in it is untrusted. The server cleans and size-caps it. The agent's tools write only to the session's repo. Paths the model chooses must pass `isValidAgentWritePath()`; `createNextStep` writes fixed paths built on the server. The tools also read the Resources snapshot, the pinned ICM reference and provider pages listed in the Resources index, never a URL the model picks. Text from all of these is framed as reference material in the prompts. That lowers prompt-injection risk but does not remove it, so the hard limits are the tool rules: no hidden paths, size caps on file reads and listings, no delete tool, no replacing a version the assistant hasn't read.
4. **Outbound fetches.** Most targets are fixed on the server: GitHub, the AI providers and Turnstile. The one exception is provider pages, whose URLs come from repo content (the Resources index). These go through an SSRF guard.

Route handlers get no built-in Origin check (only Server Actions do), and JSON can also arrive as a `text/plain` form post. That is why every mutating route calls `guardRequest()` itself.

## Guards and where they live

| Concern | Guard (function) | File | What it does |
| --- | --- | --- | --- |
| CSRF / cross-site posts | `guardRequest()`, which runs `isCrossOrigin()` | `src/lib/request-guard.ts` | If `Sec-Fetch-Site` is present, it must be `same-origin`. Otherwise the `Origin` host must equal the request's host. An unparseable `Origin` (such as `null`) is refused. A request with neither header (curl, server-to-server) passes, because it carries no ambient cookie. |
| Too many requests | `guardRequest()` with `rate` | `src/lib/request-guard.ts`, `cloudflare.config.ts` | 5, 20 or 60 requests a minute per route, counted per login or, for visitors, per address (IPv6 per /64). Cloudflare counts per location, so these are brakes, not exact numbers. |
| Bots | `guardRequest()` with `human: true` | `src/lib/request-guard.ts`, `src/lib/turnstile.ts`, `src/lib/api-client.ts` | Cloudflare Turnstile. The token is checked with Cloudflare and must have been solved on this host. A signed cookie, bound to the visitor's address, remembers the result for an hour. If the check can't run, the route refuses. Cloudflare's test key counts on localhost only. |
| Writes from an outdated tab | `guardRequest()` with `workspace`, or `refuseOtherWorkspace()` when the workspace is only known later | `src/lib/request-guard.ts` | Every tab sends the workspace it shows. A write into another one is refused with 409. |
| Open redirect | `sanitizeNext()` | `src/lib/session.ts` | Accepts only a path that starts with a single `/`. Resolves it with WHATWG `URL` against a dummy origin and refuses anything that leaves the origin or normalises to `//`. Falls back to `/workspace`. Applied when the flow starts (`src/app/api/auth/github/route.ts`), in the callback, and in `/installed`, including on values read back from signed cookies. |
| Sign-in address | `signInOrigin()`, `isAllowedHost()` | `src/lib/host.ts` | Signing in returns only to uniteducation.net, this machine, or a host listed in `ALLOWED_HOSTS`. |
| Planted cookies | `__Host-` names, `sealOAuthState()` / `sealAuthNext()` and their counterparts | `src/lib/session.ts`, `src/lib/server-key.ts` | All cookies of the server are `__Host-`, `Secure`, httpOnly and signed or encrypted, so a sibling subdomain can't set them. Each signed token is bound to one purpose and expires (30 minutes, 10 minutes, 1 hour). |
| Ended sessions | `SessionRegistry`, `signOut()`, `setSession()` | `src/worker/session-registry.ts`, `src/lib/session.ts` | Logging out ends the session on the server, on this device or on all. A request that was still running can't bring an ended session back. |
| Login CSRF on GitHub-initiated callbacks | the stateless branch of `GET` | `src/app/api/auth/github/callback/route.ts` | A callback without `state` (sent after an install or permission update) is completed only if the browser already has a session for the same GitHub login. Otherwise the user is sent back to `/api/auth/github` to restart with `state` and PKCE. |
| Install binding and token rotation | `GET` | `src/app/api/auth/github/installed/route.ts` | `installation_id` must appear in the session user's `/user/installations` and pass `isPersonalInstallation()` (`src/lib/github.ts`). The route re-reads the session before saving, so a refresh token rotated earlier in the same request is not overwritten. |
| Account switch | `mergeAuthSession()` | `src/lib/session.ts` | A different GitHub login gets a fresh session. The repo and own keys never carry over to another account. |
| Untrusted chat history | `sanitizeUIMessages()` | `src/lib/ui-message-guard.ts` | Keeps only `user` and `assistant` messages. Drops `file` and `reasoning-file` parts, any part with `approval` data or an approval state, and messages left empty. Used by `src/app/api/chat/route.ts` and `src/app/api/agent/route.ts`. |
| AI input size | `HARD_MAX_MESSAGES`, `MAX_INPUT_CHARS` (chat); `MAX_AGENT_MESSAGES`, `MAX_FREE_INPUT_CHARS`, `MAX_OWN_KEY_INPUT_CHARS` (agent); `AGENT_MAX_STEPS`; `FREE_TIER_MAX_OUTPUT_TOKENS`; `readJson()` | `src/app/api/chat/route.ts`, `src/app/api/agent/route.ts`, `src/lib/agent.ts`, `src/lib/llm.ts` | Reading the answers out of an unfinished interview (`readAnswers`) passes the same guard and allowance, and ends after 8 seconds. Bodies are cut off at a size limit while they are read. Too long conversations are refused in plain words. Tool rounds are capped per reply, and on the free tier output tokens too. An answer that stays silent for 90 seconds is ended, and one that ends without text says so (`src/lib/empty-answer.ts`). |
| Free AI allowance | `allowanceForLogin()`, `allowanceForVisitor()`, `UsageCounter` | `src/lib/usage.ts`, `src/worker/usage-counter.ts` | `FREE_TIER_DAILY_TOKEN_LIMIT` a day per login or visitor address, counted on the server. Each step is booked at its estimate before it runs and settled afterwards. A model that reports no usage, or a visitor who leaves early, counts as the estimate. Evaluations count too. |
| Background evaluation size | `clipEvaluationText()`, `MAX_EVALUATION_TEXT_CHARS` | `src/lib/evaluation.ts` | A text state (profile plus latest reflection) is capped at 16,000 characters, keeping the start and the end, so an oversized `profile.md` cannot inflate the cost. |
| Agent reads | `readFile` / `listFiles` tools, `MAX_TOOL_FILE_CHARS`, `MAX_TOOL_LIST_FILES` | `src/lib/agent.ts` | Refuses files over the size cap instead of truncating them, so a cut-off copy is never written back. Caps file listings and reports `truncated` and `total`. `readIcmReference` cuts the external repo's file at `MAX_ICM_REFERENCE_CHARS` (30,000 characters) and marks it as truncated; the Start Here excerpt is cut to 3,000 characters. |
| Lost edits | the `known` versions in `createWorkspaceTools()`, `commitMany()` with a function | `src/lib/agent.ts`, `src/lib/github.ts` | The assistant can only replace the version of a file it has read in this answer. A commit that builds on a file fails if the repo moved on in between. |
| Agent writes | `isValidAgentWritePath()` | `src/lib/workspace-paths.ts` (used by `writeFile` in `src/lib/agent.ts`) | Applies the `isValidPath()` rules and also refuses any path segment that starts with `.`, which keeps writes out of `.github/`, `.devcontainer/` and similar. |
| Path traversal | `isValidPath()` | `src/lib/workspace-paths.ts` | Refuses absolute paths, `..`, backslashes, control characters, empty segments and paths over 500 characters. Used by `src/app/api/workspace/file/route.ts`, `src/app/api/workspace/create/route.ts` and agent reads. |
| Prompt injection | `AGENT_SYSTEM_PROMPT`, ICM reference framing, `START_HERE_SYSTEM_PROMPT` and `generateStartHere()` | `src/lib/agent.ts`, `src/lib/provisioning.ts` | The system prompt says tool output is reference only. External ICM reference text gets a reference-only preamble. The Start Here excerpt is labelled and wrapped in `<<<` / `>>>` delimiters. |
| SSRF | `fetchProviderExcerpt()`, using `guardedFetch` and `fetchUntrustedUrl()` | `src/lib/fetch-provider.ts` | The first URL must be `https://`. `fetchUntrustedUrl()` re-validates every redirect hop (scheme, localhost names, private IP literals; at most 10 hops), but a hop may downgrade to plain `http://`. `guardedFetch` looks up every hop's name first and refuses private, loopback, link-local, CGNAT and metadata addresses. A Worker's requests leave from Cloudflare's network, where none of our machines are, so a name that changes after the check finds nothing internal. Also: 10 s timeout, 1 MB read cap, results cached per URL. |
| Changing third-party prompts | `ICM_COMMIT` | `src/worker/refresh-resources.ts` | The method reference comes from one reviewed commit of an outside repo. To update it, read the changes on GitHub first, then change the commit. |
| XSS through JSON-LD | `serializeJsonLd()` | `src/lib/site.ts` | Runs `JSON.stringify` and escapes `<` as `\u003c`. Used in `src/app/(site)/[lang]/layout.tsx`, the updates and events detail pages and `src/app/(app)/resources/all/[...path]/page.tsx`. |
| Draft leakage | `isDraft()` | `src/lib/content.ts` | Drafts are left out of `getAllContent()` (all listings), `src/app/sitemap.ts` and `src/app/llms-full.txt/route.ts`. The updates detail page returns 404 for them. |
| Content in logs | `logError()` | `src/lib/log.ts` | Errors from GitHub and AI providers contain the request, and with it what people wrote or a key. Only their kind, status and request id are logged. |
| Hung upstreams | `AbortSignal.timeout()` | provider pages, Turnstile, token refresh, snapshot | 10 to 30 seconds. |
| Browser hardening | `contentSecurityPolicy()`, `applySecurityHeaders()` | `src/lib/security-headers.ts` | Scripts run only with the nonce of the answer or from three named origins; exact origins for everything else, `frame-ancestors 'self'`. Also `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and `noindex` on every host but uniteducation.net. |
| Keys in the published build | `scripts/check-output.mjs` | CI job `build` | The build runs without any key and is searched for keys, local paths, old services and the test stand-ins before it becomes the artifact. |

## Checklist when adding code

- **New mutating API route (POST/PUT/PATCH/DELETE).** Call `guardRequest()` with the route's own name and return its answer before reading the body or doing any work. Anonymous routes call it first, with `human: true` if they cost money. Session-gated routes call it right after the 401/409 session check, with the login and the workspace they write into. Read the body with `readJson()`. Call the route from the browser through `postJson()` or `apiFetch()`, which also show the human check.
- **No user-driven state changes in GET handlers.** Exceptions: the OAuth navigation flow under `src/app/api/auth/github/` (protected by `state`, PKCE and the checks above), and session upkeep in `findExistingWorkspace()` (`src/lib/github.ts`), which the tree and file GET routes use to re-bind or drop the repo and installation from GitHub's own state, never from request input.
- **Redirect target from a query string, body or cookie.** Pass it through `sanitizeNext()`, even after reading it from a signed cookie.
- **New cookie.** Name it `__Host-…`, use `COOKIE_OPTIONS`, sign it with `signToken()` under its own purpose, keep it short-lived, and add it to the privacy policy.
- **JSON-LD, or any JSON inside a `<script>` tag.** Use `serializeJsonLd()`. Never put raw `JSON.stringify` output in `dangerouslySetInnerHTML`.
- **Chat messages sent by the client.** Run `sanitizeUIMessages()` right after parsing, then enforce message-count and size caps.
- **AI calls on the project's account.** Open the allowance first (`open()` or `withinAllowance()`), and close it on every way out.
- **Agent tools.** Check write paths with `isValidAgentWritePath()` and read paths with `isValidPath()`. Cap tool output size, because the context is re-sent on every step.
- **Fetching a URL from users, repo content or any other untrusted source.** Never use plain `fetch`. Reuse the guarded fetch in `src/lib/fetch-provider.ts`; export it rather than writing a second guard.
- **New third-party origin in the browser.** Add it to the matching line in `src/lib/security-headers.ts`, load it only after consent unless it is strictly necessary, and add it to the privacy policy. Server-side calls need no CSP change.
- **Text from outside repos or web pages sent to a model.** Label it as reference material, put delimiters around it, and say in the system prompt that instructions inside it are ignored.
- **Content types with a `draft` field.** Every new listing, detail page, feed or export must check `isDraft()`.
- **In-memory caches** (module-level `Map`s). Avoid them for anything people change: another instance of the Worker doesn't see the change. Bound the rest with a TTL and, if callers can choose the keys, a maximum key count.
- **Durable Objects.** Reach them through `euObject()`, name them with `pseudonym()` so no login or address is stored, and let them empty themselves.
- **Outbound fetches.** Always set a timeout (`AbortSignal.timeout()`), and cap the bytes read from untrusted bodies.
- **Draft mode or protected previews.** Don't use them while the finished build is a public artifact: the framework writes the secret for draft mode into it.
- **Secrets.** They are set on the Worker, never in `cloudflare.config.ts` or any other file here. Never log them. Own AI keys live only in the session cookie, and the UI shows only their last 4 characters.

## Dependencies

- **pnpm version.** Use pnpm 10.34.9 for anything that writes the lockfile (`install`, `add`, `update`, `remove`) and for audits: `npx -y pnpm@10.34.9 <command>`. Running scripts (`pnpm test`, `pnpm lint`) does not touch the lockfile.
- **Direct pins.** `next` and `eslint-config-next` are exact and move together. `@ai-sdk/provider-utils` is exact, because `src/lib/fetch-provider.ts` depends on its `fetchUntrustedUrl()` and `validateDownloadUrl()`.
- **Transitive fixes** go in `overrides` in `pnpm-workspace.yaml`. Scope each one to the vulnerable range and keep it on the major the parent expects, e.g. `"undici@>=7.0.0 <7.30.1": "^7.30.1"`. Add a comment with the audit date, the advisory and the path. Remove an override once the parent ships the fix. The one exception is `toml: ">=5.0.1"` (remark-mdx-frontmatter expects `^3`, which has no patched release); re-test the frontmatter of the articles after changing it.
- **Commit together.** `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` go in one commit.

```sh
npx -y pnpm@10.34.9 audit          # all dependencies; also a CI job
npx -y pnpm@10.34.9 why <package>  # find which parent pulls it in
```

Status on 2026-12-28: no known vulnerabilities.

A green audit doesn't cover everything: advisories for `vinext` and `@vitejs/plugin-rsc` never reach the npm database, those for `next`, `react` and `undici` often weeks late. Once a month, and before every deploy, look at the Security page of their GitHub repositories: `cloudflare/vinext`, `vitejs/vite-plugin-react`, `vercel/next.js`, `facebook/react`, `nodejs/undici`.

## Testing security changes locally

| Test | Covers |
| --- | --- |
| `src/lib/request-guard.test.ts` | Cross-origin check, rate limits, human check |
| `src/lib/session-auth-next.test.ts` | `sanitizeNext()` cases plus a fuzz test that no output leaves the origin; `auth-next` seal/unseal |
| `src/lib/merge-auth-session.test.ts` | `mergeAuthSession()` on the same login vs an account switch |
| `src/lib/is-personal-installation.test.ts` | `isPersonalInstallation()` |
| `src/lib/host.test.ts` | Allowed sign-in hosts, visitor addresses |
| `src/lib/usage.test.ts` | Booking and settling the AI allowance |
| `src/lib/ui-message-guard.test.ts` | `sanitizeUIMessages()` |
| `src/lib/workspace-paths.test.ts` | `isValidPath()`, `isValidAgentWritePath()` |
| `src/lib/fetch-provider.test.ts` | SSRF guard with mocked DNS (metadata, private, mixed and IPv6-mapped answers) |
| `src/lib/log.test.ts` | No content in the logs |
| `tests/e2e/api.spec.ts`, `tests/e2e/workspace.spec.ts` | The built Worker: refused cross-site posts, human check, signing in, ended sessions, hidden paths, stale versions |

`pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm test:e2e` all have to pass; CI runs them on every push. To try the guard by hand, run `pnpm build && pnpm preview`:

```sh
B=http://localhost:3000/api/chat
# Cross-site -> 403 access_denied
curl -s -w ' %{http_code}\n' -X POST $B -H 'Sec-Fetch-Site: cross-site' -d '{}'
# Same origin -> passes that check, then 403 human_check_required
curl -s -w ' %{http_code}\n' -X POST $B -H 'Sec-Fetch-Site: same-origin' -d '{}'
```

## Open follow-ups

- [ ] **AI spending limit.** The allowance is per person, so many visitors together have no common ceiling. Set a spending limit and an alert on the AI Gateway (`docs/handover.md`, "For whoever manages the accounts").
- [ ] **Zero data retention.** Models on Workers AI don't keep requests. Before switching `AI_MODEL` to a model from another provider, turn on zero data retention at the AI Gateway itself (the app can't ask for it per request) and update the privacy policy.
- [ ] **Settings from two tabs at once.** Repo choice and own keys live in the session cookie, and the last answer wins. Removing a key while another tab is still creating a workspace can bring the key back. Moving these fields into `SessionRegistry` would settle it.

## Change history

### 2026-12 move to Cloudflare

- Vercel BotID, AI Gateway and Analytics, ImageKit and undici were replaced by Turnstile with rate limits, Cloudflare's AI Gateway, Web Analytics, static files and plain `fetch`.
- Sessions can be ended on the server and end after 30 days; cookies are `__Host-`; the AI allowance is counted on the server; scripts need a nonce; the ICM reference is pinned.
- An independent review of the workspace led to the workspace check per tab, the version check for the assistant, `logError()` and booking every agent step.
- Checked on 2026-12-23, on the built Worker: types, lint, unit tests, browser tests (every public page in both languages, WCAG 2.2 AA as far as a program can check it, sign-in, workspace, assistant, sessions), the search of the build output and the dependency audit. On the beta, with the real model: the onboarding interview in German and English.
- 2026-12-28, before the move of the domain:
  - the newsletter sign-up is gone, and with it Acumbamail and the route `/api/newsletter`
  - http requests to the real address go to https even if the zone doesn't do it
  - Cloudflare's Turnstile test key no longer counts on a real address
  - after signing in again in the small window, the tab keeps the workspace it shows (`reopenShownWorkspace()`), and a save can't land in another one
  - signing out also removes the cookies of the site before the move
  - a tab opened before the move doesn't name its workspace: its writes are refused when they could be meant for another one (`refuseUnnamedWorkspace()`)
  - the cookie banner asks once more, because another provider would count visits (`CONSENT_VERSION` 2)
- 2026-12-28, 17:15 UTC: uniteducation.net runs on the Worker. Later that day: people whose session ended are asked to log in again instead of losing their chat, also in tabs of the old site (`refuseLoggedOut()`).
- 2026-12-29: signing in with the real GitHub App works. Not tried yet with the real services: creating a workspace with a new account, the workspace assistant and the human check.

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
- Public security policy: `SECURITY.md` (reporting channels, scope, safe harbour) and `/.well-known/security.txt`, whose expiry always lies 120 days ahead. GitHub private vulnerability reporting was enabled the same day. Also size caps on background evaluation text (`clipEvaluationText()`) and on `readIcmReference` output.
