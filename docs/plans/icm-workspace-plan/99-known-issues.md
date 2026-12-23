# Known Issues & Fixes — ICM Teacher Workspace Plan

> **Update (2026-12-23):** the site moved from Vercel to Cloudflare Workers.
> Hosting, AI Gateway, bot check, usage limit and image notes below describe
> the time before that. What applies today: `README.md` and
> `docs/security.md`.
> Settled by the move: issue 3 (rate limits and Turnstile on every open
> route), issue 10 (the library is a stored snapshot), and from issue 12 the
> server-side usage limit, the end of every session after 30 days, the pinned
> ICM reference and the KaTeX advisory.

Companion to plans 00–14. Severity: 🔴 fix before building · 🟠 fix during build · 🟡 acceptable risk, mitigate cheaply.

---

## ✅ 1. GitHub `repo` scope is too broad — **DECIDED: GitHub App**

**Problem (original):** Plan 02 requested OAuth scope `repo` = read/write access
to ALL of a teacher's repos, public and private. GitHub's consent screen shows
this prominently. Privacy-conscious teachers (our exact audience) would bounce.

**Decision (2026-09-13, folded into plans 00/01/02/03/07/12/14):** GitHub App
with fine-grained permissions instead of an OAuth App:
- Permissions: `Contents: read & write` + `Repository creation: read & write`
  (added 2026-09-28 — `POST /user/repos` with a user access token requires it
  or Administration per GitHub's permissions reference; audit the same day
  found NO admin-scope endpoint calls, so `Administration: read & write` —
  historically kept for template-repo generation — is **droppable** once
  Repository creation is verified end-to-end. Repo creation uses the USER
  token: installation tokens can't create repos in personal accounts)
- Auth chain: OAuth web flow (user access token, 8h + 6-month refresh token,
  rotated on refresh) → app installation on the user's personal account
- all steady-state repo ops use the INSTALLATION token minted
  on demand from the app private key (1h TTL, no refresh in the cookie)
- Residual trust note: install defaults to "All repositories" (needed so the
  repo we create after install is covered). The consent screen still shows
  exact per-permission access, tokens are short-lived, and access is revocable
  per-app — strictly better than `repo` scope. Safety net for "Only select
  repositories" installers: coverage check + fix link (03 step 8).

## 🔴 2. Session cookie can exceed the 4KB browser limit

**Problem:** Plan 02/12/13 stuff GitHub token + user info + BYOK key +
OpenRouter key into ONE encrypted cookie. JWE encryption inflates size
(~1.5–2x). Browsers hard-cap cookies at 4KB — over the limit, the cookie
**silently fails to set** and users get logged out at random.

**Fix:**
- Keep the session cookie minimal: user info + user token pair + `installationId` only (still well under 1KB encrypted; repo ops use installation tokens minted on demand, never stored)
- Store BYOK/OpenRouter keys in a SEPARATE cookie (`provider-keys`)
- Never store chat state, settings, or profile data in cookies
- **Affects:** 02 (step 1), 12 (step 5), 13 (step 4)

## 🔴 3. Anonymous `/api/chat` is an open wallet

**Problem:** Plan 06 serves "AI on us" with zero authentication. Anyone can
script requests and burn the $5/month AI Gateway budget. The cookie-based
fair-use counter (12 step 6) is trivially bypassed by clearing cookies.
When the budget dies, free AI dies for ALL teachers until month reset.

**Fix (layered):**
- Vercel Firewall / WAF rate limiting by IP on `/api/chat` (dashboard config, no code)
- Keep the AI Gateway hard budget cap as the final backstop (14 step 2)
- Require GitHub login for the AGENT route (already the case) — only the short
  onboarding chat stays anonymous
- **Affects:** 06 (add step), 13 (step 2), 14 (step 2)

**Update (2026-12-07):** in code, `/api/chat` now rejects cross-origin
browser requests before BotID (`isBotRequest()`, `src/lib/botid.ts`) and
strips media/file parts from posted history (`sanitizeUIMessages()`), so a
small request can no longer pull in billed media (06 step 1). The WAF rule
and the budget cap are dashboard settings that cannot be checked from the
repo; both remain open follow-ups in #12. `/api/chat` is not covered by the
`fu` fair-use cookie at all. Its only in-code limits are per request: at
most 64 messages, 64,000 characters of serialized history and 400 output
tokens per reply. Per-IP limiting therefore depends on the WAF rule and the
budget cap (#12).

## 🟠 4. Workspace detection by repo name is fragile — **MITIGATED (2026-09-14)**

**Problem:** Plan 03 (`findExistingWorkspace`) matches repos by name prefix
`icm-workspace`. A teacher who renames their repo gets shown onboarding
again or a duplicate repo gets created.

**Status (shipped):**
- Session `repo` remains the primary lookup (unchanged) — stored in the cookie
  at creation time, verified with one cheap `GET` per request
- Fallback prefix scan now matches BOTH the current `UnitEd-Workspace` and the
  legacy pre-rename `united-workspace` prefixes (plus the description marker),
  so repos created by earlier deploys are still found
- The rename-proof topic marker (`template_repository` metadata / topics from
  the original fix sketch) was NOT implemented — no longer applicable anyway
  (no template repo); pre-launch, low stakes
- **Affects:** 03 (step 3), 07 (step 1)

## ✅ 5. One-shot LLM personalization can truncate — **RESOLVED by deletion (2026-09-14)**

**Problem (original):** Plan 07 personalizes ALL template files in a single 4,000-token
`generateText` call. Larger templates silently truncate → half-written files
committed to a teacher's repo.

**Resolution:** the personalization pass was deleted along with the template
repo (no `{{PLACEHOLDER}}` replacement anywhere). The only remaining
provisioning LLM call is the Start Here pass
(`lib/provisioning.ts#generateStartHere`, `maxOutputTokens: 2000`), which
writes exactly two files, validates the exact path set, and falls back to
complete deterministic content on every failure mode — truncation can no
longer commit half-written files.

## 🟠 6. Chat history is device-locked → **SOLVED by design**

**Problem:** No DB = conversation lives in localStorage. Teacher switches
laptop → agent has amnesia while the repo is fine. Files are the memory;
the conversation is not.

**Fix (shipped in plan 11, steps 6–7):** a **"Save this chat"** button in the
agent panel header writes the transcript as markdown to `chats/YYYY-MM-DD-HHmm-<rand>.md`
in the teacher's own repo. History travels with the workspace, on every
device, owned by the user — no database needed.
- Saved chats appear in the file tree and render in the preview like any other file
- localStorage remains only a *draft* buffer for the anonymous onboarding round-trip
- The 17 template workspace's local draft (`workspace-template-v1`) is
  intentionally device-locked the same way; conversion (create-with-files)
  is the unlock, and the anonymous close warning is the cheap mitigation
- **Affects:** 05 (step 3), 11 (steps 6–7)

## 🟡 7. No diff/approval on agent writes

**Problem:** Plan 11 lets the agent edit files directly. Teachers won't read
git history to catch a bad rewrite.

**Fix:** After each agent turn that wrote files, show a summary card in chat:
"3 files changed: voice-rules.md, 02-script/CONTEXT.md… — View diff on GitHub ↗"
(deep link to the commit). Full approval flow = v2.
**Affects:** 11 (step 5)

## 🟡 8. Serverless timeouts on long agent runs — **MITIGATED (2026-09-14)**

**Problem:** The 8-step agent loop and provisioning ride close to function
execution limits. A timeout during provisioning could orphan a half-made repo.

**Status (shipped):**
- `export const maxDuration = 300` on `/api/agent` and
  `/api/workspace/create` (Vercel Pro allows it)
- The rebuilt pipeline is much lighter: no template fetch/copy, at most ONE
  LLM call (Start Here, fair-use-gated), two commits
- Provisioning is split into idempotent, independently committed stages —
  the profile commits FIRST, Start Here second — so a mid-flight failure
  leaves resumable state and a re-POST finishes exactly what's missing (07
  steps 2–4). No client-side split needed.
- **Affects:** 07, 11 (step 2)

## 🟡 9. Privacy: teacher data flows through third-party LLMs

**Problem:** Anonymous onboarding (Gemini free tier via Gateway) may use
inputs for model training. Teachers discussing students = disclosure
obligation, potentially a legal problem for EU schools (GDPR).

**Fix:**
- One-line disclosure under the chat input: "Messages are processed by AI
  providers — don't share student personal data."
- Prefer gateway models with zero-retention/zero-training terms where
  available; note the choice in Settings
- **Affects:** 05 (step 6 micro-copy), 13 (step 1 model choice)

## 🟡 10. Unauthenticated public reads share Vercel's IP rate budget

**Problem (added 2026-09-14):** provisioning and the agent read the public
Resources and icm-architect repos UNAUTHENTICATED — 60 req/h **per IP**, and
Vercel serverless functions share egress IPs, so one noisy neighbor on the
same IP can exhaust the budget for everyone on it.

**Mitigations (shipped, `lib/public-github.ts` + `lib/resources.ts`):**
- Module-level caches: 5 min for trees/files/Resources index, 1 h for the
  ICM reference — steady-state traffic stays far below the budget
- 60 s negative caching: a rate-limited/empty read is cached as null so a
  burn doesn't amplify itself, and a repo being seeded is picked up quickly
- In-band degradation: every expected miss (404, empty-repo 409, rate limit)
  returns null — provisioning falls back to deterministic content and the
  agent proceeds without resources; these repos never fail a request
- Escape hatch: set `RESOURCES_INSTALLATION_ID` (app installed on the org) to
  read with an installation token → 5,000 req/h (01 step 5)
- **Affects:** 07 (step 4), 11 (agent tools), 03 (step 10)

## 🟠 11. Permission grants added after user authorization are not retroactive — **MITIGATED (2026-09-28)**

**Problem:** `Repository creation: read & write` was added to the GitHub App
after users had already authorized it. Their user access tokens keep the
authorization-time permission set, so `POST /user/repos` fails with 403
"Resource not accessible by integration" (`x-accepted-github-permissions:
administration=write; repository_creation=write`). Only re-authorization
upgrades the token — GitHub shows an "updated permissions" approval at the
authorize step; there is no direct approval link and no API-side fix.

**Fix (shipped):**
- `createWorkspaceRepo` maps that exact 403 to a typed
  `GitHubReauthorizationError` → the create route answers 403
  `github_reauthorization_needed` → both clients (onboarding screen, template
  banner) show "GitHub needs updated permissions — reconnect your account"
  with a Reconnect CTA through the OAuth chain (`lib/create-error.ts`)
- The 451 trade-controls status (new in API 2026-03-10) maps to
  `github_region_blocked` with plain copy
- All GitHub clients pin `X-GitHub-Api-Version: 2026-03-10` (silences the
  2022-11-28 deprecation warning; sunset 2028-03-10)
- Prevention: any FUTURE permission addition needs the same re-authorization
  push — expect the 403, the CTA path handles it
- **Affects:** 02 (permissions section), 03 (step 5), 07 (error mapping)

**Update (2026-09-28, second root cause found):** approving the permissions on
GitHub's side still didn't fix users — with "Request user authorization (OAuth)
during installation" enabled, GitHub's post-approval redirect hits our callback
with `code` + `installation_id` + `setup_action=update` but **no `state`**, and
the callback 400'd ("Missing code or state"), discarding the fresh code that
carried the upgraded token. The session kept the pre-approval token and every
`POST /user/repos` kept 403ing. Fixed: the callback now accepts the
GitHub-initiated shape (exchange without PKCE verifier, installation resolved
via `/user/installations`, redirect `/workspace`). Also noted: for
**org-owned apps** the permission change itself may pend org-owner approval —
verify the dashboard shows it as current, not requested. Server-side
diagnostics now log the 403's `x-accepted-github-permissions` /
`x-oauth-client-id` / `x-github-request-id` (createWorkspaceRepo) and the app
registration's configured permissions via `GET /app` (create route) on every
occurrence.

**Update (2026-12-07):** accepting stateless callbacks opened a login-CSRF
hole (an attacker's own code in a link would sign the victim into the
attacker's account). A stateless callback now only completes when the
browser already has a session for the same GitHub login, which still covers
the permission-update leg above; otherwise it restarts the state + PKCE flow
via `/api/auth/github` (02, "GitHub-initiated callbacks").

## 🔴 12. 2026-12 security review — **FIXED in code, follow-ups open (2026-12-07)**

**Scope:** Next.js 16.3.6 → 16.5.0 plus patched transitive dependencies
(`pnpm audit`: 111 advisories → 1 low), and a code review of the auth flow,
API routes, agent tools and rendering. Shipped to `main` in commits
`cd1a921`, `361dfd0`, `d082511` and `21b4312` (`git log d98cb41..21b4312`).
Full write-up: [docs/security.md](../../security.md).

**Fixed (shipped):**
- CSRF backstop: every mutating API route calls `isBotRequest()`
  (`src/lib/botid.ts`), which rejects cross-origin browser requests before
  the BotID check (14, "Platform notes")
- Open redirect: `sanitizeNext()` (`src/lib/session.ts`) resolves `next`
  with the URL parser and refuses anything off-origin (02 step 2)
- Login CSRF on stateless OAuth callbacks (#11 update, 02); the `installed`
  route no longer writes back a rotated-away refresh token (02 step 4)
- Untrusted chat input: `sanitizeUIMessages()` on `/api/chat` and
  `/api/agent`; request-size caps on `/api/agent` (06, 11)
- Prompt-injection blast radius: the agent cannot write hidden paths
  (`isValidAgentWritePath()`), `readFile`/`listFiles` are capped, and tool
  output plus the external ICM reference are framed as reference text, not
  instructions (07, 11)
- SSRF: provider page fetch requires an https starting URL, validates every
  redirect hop and refuses private/internal resolved addresses (16)
- Rendering: JSON-LD is serialized with `serializeJsonLd()` (escapes `<`,
  `src/lib/site.ts`); draft posts (`isDraft()`, `src/lib/content.ts`) stay
  off listings, detail pages, the sitemap and `llms-full.txt`
- Resource limits: bounded tree cache (09), 10 s timeout on the newsletter
  webhook
- Also fixed in the same change: CSP `connect-src` allows
  `https://openrouter.ai` (Connect OpenRouter was blocked, 13 step 4);
  `createNextStep` passes the profile sha (GitHub 422, 11)

**Open follow-ups (owner):**
- 🔴 Confirm the AI Gateway budget cap is active (14 step 2) — it is the
  only hard stop on free-tier spend
- 🟠 Vercel WAF rate-limit rules for `/api/newsletter`, `/api/agent` and
  `/api/workspace/template-step` (plus `/api/chat`, #3)
- 🟠 Server-side fair-use limit for the free AI tier: the `fu` cookie resets
  when cookies are cleared; a real limit needs a shared store, e.g. a Redis
  database from the Vercel Marketplace (such as Upstash Redis). Background
  evaluation text is size-capped since 2026-12-07 (`clipEvaluationText()`)
- 🟠 Fork the ICM reference repo (default `RinDig/icm-architect`, a
  third-party repo read live into agent and Start Here prompts) into the
  project's GitHub organisation and point `ICM_REFERENCE_REPO` at the fork
- 🟡 Absolute session lifetime: the `session` cookie gets a fresh 30 days on
  every write (e.g. each token refresh), so an active session never expires
- ✅ GitHub private vulnerability reporting enabled (2026-12-07); the
  `security.txt` expiry renews to 120 days ahead on every deploy, so ship an
  update (or redeploy) at least every 120 days
- 🟡 Remaining low KaTeX advisory: the fix needs KaTeX 0.18, which
  `@streamdown/math` does not support yet
- **Affects:** 02, 06, 07, 09, 11, 13, 14, 16

---

## Priority summary

| # | Issue | Severity | Fix effort |
|---|---|---|---|
| 1 | Broad `repo` OAuth scope | ✅ decided | GitHub App + fine-grained perms (00/01/02/03) |
| 2 | 4KB cookie overflow | 🔴 | Small (split cookies) |
| 3 | Anonymous endpoint abuse | 🔴 | Small (WAF config) |
| 4 | Fragile repo detection | 🟠 mitigated | Small |
| 5 | Truncating personalization | ✅ resolved | Deleted with the template repo |
| 6 | Device-locked history | ✅ solved | Small (save-chat button, 11 steps 6–7) |
| 7 | No write visibility | 🟡 | Small |
| 8 | Function timeouts | 🟡 mitigated | Small |
| 9 | LLM data privacy | 🟡 | Copy change |
| 10 | Public reads share IP rate budget | 🟡 mitigated | Small (caches + degradation + installation escape hatch) |
| 11 | Permission grants not retroactive | 🟠 mitigated | Small (reconnect CTA + stateless callback, same-login only) |
| 12 | 2026-12 security review follow-ups | 🔴 open (code fixes shipped) | Small (dashboard: budget cap, WAF rules) to medium (server-side fair-use store) |
