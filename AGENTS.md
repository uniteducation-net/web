<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Tech Stack

Next.js 16 App Router, built and served by vinext (Vite) on Cloudflare Workers · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui · MDX · pnpm

`next dev` and `next build` are not used here: the commands are in `package.json`. vinext implements the Next.js API; where a page behaves differently, vinext's own docs in `node_modules/vinext` decide. Cloudflare's products change quickly, so read their current docs instead of relying on memory.

# Rules

- SSR and performance first — add `"use client"` only when strictly necessary.
- Photos: add them with `node scripts/add-photo.mjs <original> </team/name/photo.jpg>`, which writes small WebP copies to `public/media/` and records them in `src/lib/photos.json`. Illustrations are SVG files in `public/media/illustrations/`. Show both through `MediaImage` or `IllustrationImage`; nothing is loaded from an image service.
- Illustrations sit in a sized wrapper: use `IllustrationImage` (`src/components/illustration-image.tsx`) and give the wrapper its aspect ratio.
- Adopting a shadcn template block: rename file + exported component to its purpose, drop `"use client"` unless interactive, swap placeholders for props and hardcoded styles for global tokens, and co-locate under the route (`_components/`) if route-specific — otherwise `src/components/`.
- All components must follow the globals (text sizes, fonts, tokens) — if a new component truly needs to break them, ask the user first. Teal text uses `text-link`, not `text-primary`, which is too light to read.
- Every visible text of the public site (`/de`, `/en`) exists in German and English (`dictionaries/`, `src/content/`); two older articles are still English only (`docs/handover.md`). The resources library, the workspace and the global 404 page are English only. Every page has one `h1` and one `main`; `pnpm test:e2e` checks this and WCAG 2.2 AA. Add new pages to the list in `tests/e2e/site.spec.ts`.
- Facts about the association come from the association: never fill a gap by guessing. The Tally forms are live: never submit one as a test.
- Read `docs/handover.md` before publishing, before changing the AI model or anything at Cloudflare, and when you take over.

# Security

Read `docs/security.md` before touching API routes, auth, the AI chat/agent, or outbound fetches. In short:

- Every mutating API route (POST/PUT/PATCH/DELETE) calls `guardRequest()` (`src/lib/request-guard.ts`) and returns its answer before reading the body: first on anonymous routes, right after the session check on signed-in ones. It refuses cross-site requests, limits requests per minute and, with `human: true`, asks for Cloudflare Turnstile. Call such routes from the browser through `src/lib/api-client.ts`.
- Redirect targets from input go through `sanitizeNext()`; JSON-LD through `serializeJsonLd()`; client-sent chat messages through `sanitizeUIMessages()`; agent writes through `isValidAgentWritePath()`.
- Never `fetch` a user-supplied URL directly — reuse the guarded fetch in `src/lib/fetch-provider.ts` (https first, DNS-checked against internal addresses).
- A new third-party origin used in the browser must be added to the CSP in `src/lib/security-headers.ts`.
- Log errors with `logError()` (`src/lib/log.ts`): raw GitHub and AI errors contain what people wrote.
- This repo is public. Keys, test addresses and internal notes never go into it. Publish only a build that passed `pnpm check:output`.
- Run pnpm as `npx -y pnpm@10.34.9`; patch vulnerable transitive deps with scoped `overrides` in `pnpm-workspace.yaml`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
