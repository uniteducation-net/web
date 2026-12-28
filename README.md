# UnitEd web

The website of UnitEd, a non-profit that offers free training resources for
teachers, and the ICM Teacher Workspace app. Both are one Next.js app that
runs as a Cloudflare Worker.

- **Public site** (`src/app/(site)/[lang]/`, English and German): home,
  about, team, updates, events, get involved and terms. Content is MDX in
  `src/content/`, images are files in `public/media/`. `/resources` (under
  `src/app/(app)/`) is the resource landing page and graph explorer over the
  public Resources repo.
- **ICM Teacher Workspace** (`src/app/(app)/workspace/`, API in
  `src/app/api/`): an onboarding chat builds a teacher profile, then a GitHub
  App creates a private `UnitEd-Workspace` repo in the teacher's own GitHub
  account. The workspace is a three-column view: file tree, markdown editor
  and an AI assistant that reads and writes the repo. The repo is the data
  store and the session is an encrypted cookie; the server only keeps the list
  of live sessions and the daily AI usage. `/workspace/template` works without
  login on a local draft.

## Stack

Next.js 16 (App Router, React Compiler) built by vinext on Vite · Cloudflare
Workers · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui and AI Elements ·
MDX · AI SDK 7 · Octokit (GitHub App) · jose (session) · Tiptap 3 · Vitest ·
Playwright · pnpm

| Cloudflare product | Used for |
| --- | --- |
| Workers | The whole site: pages, API, static files (`src/worker/index.ts`) |
| Cron Trigger and R2 | Every 10 minutes (and on the first visit), a snapshot of the Resources repo (`src/worker/refresh-resources.ts`) |
| Durable Objects | Live sessions (`SessionRegistry`) and the daily AI allowance (`UsageCounter`) |
| Workers AI through AI Gateway | The free assistant; the models are named in `cloudflare.config.ts` |
| Rate limiting and Turnstile | Protection of the writing routes (`src/lib/request-guard.ts`) |
| Web Analytics | Visitor numbers, only after consent and only with a token |

## Getting started

Requires Node.js 22.24 or newer (`.node-version`) and pnpm 10.34.9. Older pnpm
versions rewrite parts of the lockfile.

```sh
npx -y pnpm@10.34.9 install
cp .env.example .dev.vars    # then fill in the values
pnpm dev                     # http://localhost:3000
```

`.env.example` explains every value. The public pages need none of them. The
resources library fills itself on the first visit. To fetch its latest state,
start the cron job by hand while `pnpm dev` is running:

```sh
curl "http://localhost:3000/cdn-cgi/local/scheduled?cron=*/10+*+*+*+*"
```

Without a Cloudflare login the free assistant answers that it isn't
available. With one, `AI_REMOTE=1 pnpm dev` uses the real models, which counts
against the account.

| Script | What it does |
| --- | --- |
| `pnpm dev` | Development server on the real Workers runtime |
| `pnpm build` | Production build into `.cloudflare/output/` |
| `pnpm preview` | Serve that build locally |
| `pnpm check:output` | Fails if the build holds a key, a local path or an old service |
| `pnpm typecheck` | Generates the types, then runs TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Builds the site and tests it in a browser (Playwright) |

The browser tests run the built Worker against a stand-in for GitHub and for
the AI (`tests/e2e/support/`). They never touch a real account or a form. The
first time, run `pnpm exec playwright install chromium`.

## Docs

- `AGENTS.md`: rules for code changes. Read it before editing.
- `SECURITY.md`: how to report a vulnerability (public policy).
- `docs/security.md`: how the app is protected, the guard for each concern,
  the checklist for new code, dependency policy and open follow-ups.
- `docs/plans/icm-workspace-plan/`: the original design plans for the
  workspace. They are historical and describe the time on Vercel; this file
  and the code are what counts today.

## Publish

GitHub Actions checks every push and builds it without any key. The finished
Worker of a commit is the artifact `worker-output` of its run. That artifact
gets published, so what runs is what was tested.

`cloudflare.config.ts` holds everything that is public. The values in
`.env.example` are set on the Worker as **secrets**, including the ones that
aren't secret: a deploy removes plain-text variables the config doesn't name.
`SESSION_SECRET` and `TURNSTILE_SECRET_KEY` are required. The others are
optional: without the GitHub values, signing in says that it isn't set up yet.

The moment the site runs under another address than uniteducation.net it tells
search engines not to index it. To allow signing in there, add the address to
`ALLOWED_HOSTS`.

Before the site goes live:

1. Publish to the Worker `united-web`, which `cloudflare.config.ts` names
   together with its R2 bucket and AI Gateway, and connect the domain.
2. Set the secrets, with the callback and setup addresses of the GitHub App on
   the final domain.
3. Set a spending limit on the AI Gateway.
4. Check that the date of the privacy policy and the terms is the day they
   take effect (`lastUpdated` in `src/content/terms/`).
5. Sign in, create a workspace and ask the assistant something, once with the
   real keys.
6. Once the site runs here for good: disconnect the repository in the old
   Vercel project, then remove `vercel.json`. Two weeks after the move, remove
   what only serves tabs opened before it: the folder `public/149e9513-…`
   with its line in `tests/e2e/site.spec.ts`, and
   `src/lib/unnamed-workspace.ts` with its calls and test.
