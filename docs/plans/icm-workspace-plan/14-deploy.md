# 14 — Deploy + cost safety

> **Update (2026-12-23):** the site moved from Vercel to Cloudflare Workers.
> Hosting, AI Gateway, bot check, usage limit and image notes below describe
> the time before that. What applies today: `README.md` and
> `docs/security.md`.

Prerequisites: 01–13 all verified. Last file.

## Steps

1. **Env vars in Vercel** (Project → Settings → Environment Variables):
   the same required vars from 01 step 5, with `APP_URL=https://<prod-domain>`
   and the PROD GitHub App's credentials (01 step 3 — dev and prod are separate
   GitHub Apps; don't forget the prod app's private key). The three
   repo-provisioning vars are optional (defaults built in); set
   `RESOURCES_INSTALLATION_ID` only if the 60 req/h anonymous public-read
   budget ever becomes a problem (99 issue 10). Leave `BOTID_DISABLED`
   **unset** in Production (see "Platform notes" below).

2. **AI Gateway budget cap** (the NGO safety net):
   - Vercel dashboard → AI Gateway → set a **budget** on the project (e.g. $5/month = the free credit, hard stop).
   - Remember: purchasing credits moves the account off the free tier permanently — stay on the free $5 until real usage data justifies otherwise.
   - Enable spend alerts/notifications if available.

3. **GitHub App prod check**: callback URL must be exactly
   `https://<domain>/api/auth/github/callback` and Setup URL exactly
   `https://<domain>/api/auth/github/installed`. Test the full authorize →
   install flow on the production domain with a throwaway GitHub account
   BEFORE any teacher sees it.

4. **Cookie security check on prod**: `session` cookie must be `Secure;
   HttpOnly; SameSite=Lax`. Verify in devtools on the real domain (HTTPS only).

5. **End-to-end teacher rehearsal** (brand-new GitHub account CREATED THROUGH THE FLOW — that's the primary user scenario; fresh browser):
   - [ ] Land → onboarding chat → answer questions → "Save my workspace"
   - [ ] "Create an account" on the authorize screen → signup → email verify → authorize → install app (All repositories, one click) → returned to same conversation → "Create my workspace"
   - [ ] Private repo named `UnitEd-Workspace` appears in THEIR account, seeded with `00-Profile/` + `01-Start Here/`, one seed commit per stage
   - [ ] Workspace shell loads: tree left, `01-Start Here/Start Here.md` center, agent right
   - [ ] Onboarding conversation visible in agent panel
   - [ ] Ask agent to run a stage → file written, preview refreshes, commit on GitHub (authored by the app bot)
   - [ ] Settings: switch to BYOK with a test key → agent uses it
   - [ ] Settings: switch workspace to a second repo → confirm dialog → tree/preview/agent follow → switch back
   - [ ] Logout → back to anonymous onboarding; repo still safe in GitHub
   - [ ] Log back in → workspace detected, no duplicate repo created
   - [ ] Mobile pass at 375px

6. **Cost report ritual**: once a week, check Vercel AI Gateway usage +
   GitHub App stats (installations count). Two numbers, five minutes.

7. **Go/No-Go**: all rehearsal boxes ticked + budget cap confirmed = GO.

## Platform notes (update 2026-12-07)

- **Versions:** Next.js 16.5.0 (`next` and `eslint-config-next` pinned,
  `@next/mdx` ^16.5.0). Install with pnpm 10.34.9 (01 step 1). Patched
  transitive dependencies are pinned through `overrides` in
  `pnpm-workspace.yaml`; `pnpm audit` is down to one low advisory (KaTeX, 99
  #12).
- **`serverExternalPackages: ["undici"]`** (`next.config.ts`): the SSRF-guarded
  provider fetch (`src/lib/fetch-provider.ts`, 16) imports `undici` directly.
  Keeping it external makes Vercel trace it from `node_modules` into the
  function instead of bundling it; this is the setup that ships to
  production, so keep it. History: the AI SDK's default guarded fetch loads undici with a
  runtime `createRequire` that the server bundle could not resolve on
  Vercel. That is why `fetch-provider.ts` imports undici itself and passes
  its own guarded fetch, so the SDK's fallback is never reached. If you
  change this, re-test provider excerpts on a preview deployment: a failure
  only shows as a `provider fetch failed` warning in the logs and a plain
  link in the step.
- **Request guard on every mutating API route:** `isBotRequest()`
  (`src/lib/botid.ts`) first rejects cross-origin browser requests
  (`Sec-Fetch-Site` must be `same-origin` when present; otherwise `Origin`
  must match `x-forwarded-host`/`host`; requests without either header pass
  to the next check). This check always runs. Then, in production only, it
  runs Vercel BotID (`checkBotId`), skipped when `BOTID_DISABLED=1`. Routes
  that need BotID must also be listed in `src/instrumentation-client.ts`.
- **Local production testing:** BotID needs a Vercel OIDC token, which a
  local `next start` does not have. Run `pnpm build`, then
  `BOTID_DISABLED=1 pnpm start`. The server process is named `next-server`
  (`pkill -f next-server` stops it). `BOTID_DISABLED` is a kill-switch for
  local runs and, if ever needed, preview/e2e environments; leave it unset in
  Production.
- **Still open (owner, dashboard):** confirm the AI Gateway budget cap (step
  2); add Vercel WAF rate-limit rules for `/api/chat` (99 #3) and for
  `/api/newsletter`, `/api/agent` and `/api/workspace/template-step` (99
  #12). Security overview: `docs/security.md`.

## Done when

- [ ] Deployed on production domain, all env vars set
- [ ] Budget cap active — impossible to overspend
- [ ] Full teacher rehearsal passed on a fresh account
- [ ] No database, no auth library, no server state anywhere in the codebase (final grep to confirm)
