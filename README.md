# UnitEd web

The website of UnitEd, a non-profit that offers free training resources for
teachers, and the ICM Teacher Workspace app. Both live in one Next.js app
deployed on Vercel.

- **Public site** (`src/app/(site)/[lang]/`, English and German): home,
  about, team, updates, events, get involved and terms. Content is MDX in
  `src/content/`; media lives on ImageKit. `/resources` (under `src/app/(app)/`)
  is the resource landing page and graph explorer over the public Resources
  repo.
- **ICM Teacher Workspace** (`src/app/(app)/workspace/`, API in
  `src/app/api/`): an onboarding chat builds a teacher profile, then a GitHub
  App creates a private `UnitEd-Workspace` repo in the teacher's own GitHub
  account. The workspace is a three-column view: file tree, markdown editor
  and an AI assistant that reads and writes the repo. There is no database:
  the repo is the data store and the session is an encrypted cookie.
  `/workspace/template` works without login on a local draft.

## Stack

Next.js 16.5 (App Router, React Compiler) · React 19 · TypeScript ·
Tailwind CSS 4 · shadcn/ui and AI Elements · MDX · Vercel AI SDK 7 (AI
Gateway, own keys, OpenRouter) · Octokit (GitHub App) · jose (session) ·
Tiptap 3 · Vercel BotID and Analytics · Vitest · pnpm

## Getting started

Requires Node.js 22 (22.22.2+) or 24 (24.15+). The app's runtime needs at
least 20.18.1 (undici), and the test toolchain (vitest 5, jsdom 30) needs
Node 22. Use pnpm 10.34.9 for anything that writes
the lockfile (older pnpm rewrites its `libc` markers):

```sh
npx -y pnpm@10.34.9 install
cp .env.example .env.local   # then fill in the values
pnpm dev                     # http://localhost:3000
```

`.env.example` explains every variable. The workspace needs the GitHub App,
session, AI Gateway and `APP_URL` values; creating the GitHub App is
described in `docs/plans/icm-workspace-plan/01-setup.md` (step 3).

| Script | What it does |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm dev:https` | Development server over HTTPS on port 3011 |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest unit tests |

Typecheck with `pnpm exec tsc --noEmit` (there is no script for it). To test
a production build locally, run `BOTID_DISABLED=1 pnpm start`: the BotID
check needs a Vercel OIDC token that a local server does not have. Never set
`BOTID_DISABLED` in Production.

## Docs

- `AGENTS.md`: rules for code changes (media on ImageKit, component and
  token conventions, security rules). Read it before editing.
- `SECURITY.md`: how to report a vulnerability (public policy).
- `docs/security.md`: how the app is protected, the guard for each concern,
  the checklist for new code, dependency policy and open follow-ups.
- `docs/plans/icm-workspace-plan/`: design plans for the workspace, in build
  order (`00-overview.md` first). They are historical; dated "Update" notes
  record later changes. `99-known-issues.md` tracks open risks.

## Deploy

Vercel builds and deploys `main` to production. Set the environment
variables in the Vercel project (production uses its own GitHub App).
Deployment and cost checks: `docs/plans/icm-workspace-plan/14-deploy.md`.
