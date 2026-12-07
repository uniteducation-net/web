<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Tech Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui · MDX · pnpm

# Rules

- SSR and performance first — add `"use client"` only when strictly necessary.
- All media lives on ImageKit — use `Image`/`Video` from `@imagekit/next` with paths relative to the urlEndpoint; never add files to `public/` or `src/assets/`.
- Never pass `width`/`height` to `Image` (lint-enforced) — use `fill` in a sized wrapper via `IllustrationImage` (`src/components/illustration-image.tsx`), especially for SVGs.
- Adopting a shadcn template block: rename file + exported component to its purpose, drop `"use client"` unless interactive, swap placeholders for props and hardcoded styles for global tokens, and co-locate under the route (`_components/`) if route-specific — otherwise `src/components/`.
- All components must follow the globals (text sizes, fonts, tokens) — if a new component truly needs to break them, ask the user first.

# Security

Read `docs/security.md` before touching API routes, auth, the AI chat/agent, or outbound fetches. In short:

- Every mutating API route (POST/PUT/PATCH/DELETE) calls `isBotRequest()` (`src/lib/botid.ts`) and returns 403 before parsing the body — first on anonymous routes, right after the session check on signed-in ones. It also blocks cross-site requests. Add the route to the `protect` list in `src/instrumentation-client.ts` too.
- Redirect targets from input go through `sanitizeNext()`; JSON-LD through `serializeJsonLd()`; client-sent chat messages through `sanitizeUIMessages()`; agent writes through `isValidAgentWritePath()`.
- Never `fetch` a user-supplied URL directly — reuse the guarded fetch in `src/lib/fetch-provider.ts` (https only, DNS-checked against internal addresses).
- A new third-party origin called from the browser must be added to the CSP `connect-src` in `next.config.ts`.
- Run pnpm as `npx -y pnpm@10.34.9`; patch vulnerable transitive deps with scoped `overrides` in `pnpm-workspace.yaml`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
