# Handover

What somebody needs to go on with this site and can't see from the code: what
is open, what Cloudflare must be set to, and the traps. As of 29 December
2026. Remove a point when it is settled.

The site moved from Vercel to the Cloudflare Worker `united-web` on 28 December
2026 at 17:15 UTC. The move was made on the branch `claude/cloudflare-beta`,
and `main` gets it as a plain fast-forward. If `main` has no
`cloudflare.config.ts` yet, start from that branch.

**Live:** commit `a29102b`, since 28 December 2026, 17:53 UTC. Change this line
with every publish.

## Open points

### For the association

Only the association knows these facts. Never fill a gap by guessing.

| What | Where |
| --- | --- |
| Impressum: full names of the board and register number (marked with TODO), bank details ("Demnächst verfügbar") | `src/content/terms/impressum/`, both languages |
| "Our first month in numbers": figures nobody confirmed, and a note in brackets that was meant for us | `src/content/updates/launch-report/` |
| "Spring Workshop" of 14 November 2026: sample content, its file still links to example.org | `src/content/events/spring-workshop-2026/` |
| Grey stand-in drawing in the welcome post | `src/content/updates/welcome-to-united/diagram.tsx` |
| Two documents in the library with working titles ("…_V2") | the Resources repo |
| Which date should the terms of use carry? They say 24 December 2026, the privacy policy says 28 December, the day of the move | `lastUpdated` in `src/content/terms/terms/` |
| Texts somebody should read through: "So funktioniert es", mission, values and the UN quote (our own translation), and four team profiles that a machine translated. The copyright page says that such texts are reviewed by volunteers and marked | `src/app/(site)/[lang]/dictionaries/de.json`; `src/content/team/`: `alabi/de.mdx`, `miriam/de.mdx`, `oladapo/de.mdx`, `janett/en.mdx` |
| Two articles exist in English only and show on the German pages like that | `src/content/updates/launch-report/`, `src/content/events/founding-meetup/` |
| The association's own bank account, once it exists | the comment in `src/lib/donation-account.ts` says what to change; also the Impressum |
| Should `www.uniteducation.net` lead to the site? It has never existed | see "Domain" below |

### For whoever manages the accounts

| What | Why |
| --- | --- |
| Try the way of a new teacher once on the live site, logged out and with a GitHub account that has no workspace: the interview, "Go to workspace", "Create my workspace", sign in, save a file, ask the assistant something | So far only signing in was tried with the real services. This also tries the human check and the real model |
| A spending limit on the AI Gateway, covering all visitors and models, and a look at its request limit | The free allowance counts per person, not for everybody together. At either limit people read "The assistant is busy". Cloudflare calls these limits Policies now: once there is one, requests that match none are refused |
| Make the six CI checks (typecheck, lint, test, audit, browser, build) required checks for `main` | GitHub then refuses a commit that hasn't passed them. Needed before anything publishes from `main` by itself |
| Check the repository's security settings (Dependabot alerts, secret scanning) and name one person for the monthly look (`docs/security.md`, "Dependencies") | Some advisories never reach `pnpm audit`, and CI only runs when somebody pushes |
| Close what the site no longer uses, in this order: disconnect the repository in the old Vercel project, close that project, review the keys and callback addresses of the GitHub App, and the old image service last | The old project loads its pictures from there. The copies in `public/media/` are at most 1600 pixels wide; only one original is larger, `team/Fini/fini.jpg` |

### For the next developer

- **From 11 January 2027**, remove what only serves tabs opened before the move:
  - the folder `public/149e9513-…` with its line in `tests/e2e/site.spec.ts`
    and its mention in `docs/security.md`
  - `src/lib/unnamed-workspace.ts` with its calls in the agent, file and
    save-chat routes. In the agent route the JSON answer 401 must stay.
    In `tests/e2e/workspace.spec.ts` two things go with it: the test "a tab that
    doesn't name its workspace only writes where it is sure", and the last check
    of "a tab that was logged out offers to log in again" ("Open the workspace
    in a new tab").
- **From 28 January 2027**, when the last cookie of the old site has expired:
  `FORMER_COOKIES` with its loop in `signOut()`, and the name `session` in
  `wasSignedIn()` (`src/lib/session.ts`). Keep the test "somebody whose session
  is from the old site is asked to log in again", but give it an ended
  `__Host-session` cookie: nothing else checks "Welcome back!".
- **`vercel.json`** goes when the repository is disconnected at Vercel. Not
  earlier: it is what keeps Vercel from building.
- **Now and then**, with the monthly look: the models offered for own AI keys
  (`OPENROUTER_MODELS` and `BYOK_MODELS` in `src/lib/llm.ts`). Providers retire
  models, and no test notices.
- **Packages:** newer major versions, such as TypeScript 6, haven't been tried.
  Raise one at a time, with all checks. The lint tools accept TypeScript only
  below 6.1.
- The open security points are in `docs/security.md`, "Open follow-ups".

## Publishing

Nothing is published by a push. The steps by hand, for a green run of CI:

1. Look at the Security pages named in `docs/security.md`, "Dependencies".
2. Check out the commit, run `npx -y pnpm@10.34.9 install`, and fetch its build:

   ```sh
   rm -rf .cloudflare/output
   gh run download <run id> -n worker-output -D .cloudflare/output
   npx -y pnpm@10.34.9 check:output
   ```

   Afterwards `.cloudflare/output/v1/` exists. GitHub keeps the artifact for 30
   days; after that, run CI again.
3. Publish. This needs access to the association's Cloudflare account, which its
   owner gives you, and `npx cf auth login`:

   ```sh
   npx cf deploy --prebuilt --no-provision --message "<commit>"
   ```

4. Open a few pages in both languages, sign in, and look at the active version
   in Cloudflare. `cf` sends the settings after the code, so a run that ends
   with an error can still have published. Then change the line "Live" above.

These commands come from the documentation of `cf`. The versions up to `a29102b`
were uploaded in another way, so read "What a deploy does to the Worker" below
before the first one.

**Choose a quiet time.** New pages name script files that some servers don't
have yet. We once saw this for about 45 seconds: some visitors got "This page
couldn't load".

**The way back:** Workers & Pages > `united-web` > Deployments > Rollback. The
bucket and stored data stay as they are. If a secret has changed since that
version, Cloudflare may stop the rollback; check the secrets afterwards. Going
back across a change to the Durable Object classes isn't possible. If `main`
publishes by itself, switch that off first, or the next push undoes it.

**The folder can hold a test build.** `pnpm test:e2e` writes its own build into
the same place. Run `pnpm build` again before you publish from your machine;
`pnpm check:output` refuses a test build.

### Automatic publishing

This isn't set up. Cloudflare's Workers Builds can do it from `main`. We tried
the commands only as a dry run, never a real job:

| Setting | Value |
| --- | --- |
| Worker | the existing `united-web`. Check this twice: connected to another Worker, `cf` overwrites that one |
| Production branch | `main`, protected as above, because Workers Builds doesn't wait for the tests |
| Build command | `pnpm build && pnpm check:output` |
| Deploy command | `npx cf deploy --prebuilt --no-provision`, never the default `npx wrangler deploy` |
| Preview builds | off. `cf` refuses them for a Worker with a cron job |
| Build variables | none. Not `NODE_ENV=production`: the build tools are devDependencies |

What a deploy does to the Worker:

- **Kept:** all secrets, also those the config doesn't name, and a domain or
  route that was connected in the dashboard.
- **Removed:** plain-text variables and bindings the config doesn't name.
- **Set back to the config:** the cron job, the log settings and the
  workers.dev address.
- **Refused, or asked first in a terminal:** when the last publish came through
  the API, when the dashboard was used last and differs from the config, or when
  a secret has the name of an entry in the config. The old version keeps
  running. Compare the Worker with the config, then run it once by hand with
  `--force`. Never save `--force` in the command.
- **Always refused:** when `SESSION_SECRET` or `TURNSTILE_SECRET_KEY` is
  missing.
- **`--no-provision`** matters: without it, `cf` creates a missing bucket, and
  the site would run on an empty one.

A job in GitHub Actions after the tests would be the other way. It publishes
the checked artifact instead of building again, but it needs a Cloudflare key at
GitHub, and its log is public, including what `cf` prints about the Worker.

## Cloudflare settings no file shows

- **Domain.** It is connected in the dashboard, because `cloudflare.config.ts`
  names none. Adding `domains` there later replaces the whole list and takes a
  name over without asking. Never attach another name such as `www` to the
  Worker: the code treats it as a preview, with noindex and no sign-in. Use a
  redirect rule to `https://uniteducation.net`. The same zone holds the
  association's other subdomains and its mail records; leave them alone.
- **On:** Always Use HTTPS.
- **These must stay off:** Rocket Loader, Email Address Obfuscation, Bot Fight
  Mode, Network Error Logging and the automatic snippet of Web Analytics. They
  change the pages, add scripts the site refuses to run, or collect data about
  visitors without asking.
- **No cache rule for pages.** Every answer carries its own script nonce.
- **HSTS** covers all subdomains for a year (`src/lib/security-headers.ts`), so
  each of them has to answer over https. Don't make it longer or add `preload`
  without checking them all.
- **Privacy policy.** It promises that the AI Gateway logs nothing and that
  server logs are gone after seven days at the latest. Change the policy before
  you turn on gateway logging, Logpush or longer storage.
- **Visitor numbers** are off until the secret `CF_WEB_ANALYTICS_TOKEN` is set.
  The site then asks each visitor first. Take the token from "Enable with JS
  Snippet installation".
- **The GitHub App** has to stay the same one: workspaces are found through its
  installations. It belongs to the association, whose owner can open its
  settings. For new keys, add the new one first, then delete the old one. New
  workspaces are copied from a public template repository of the association
  (`GITHUB_WORKSPACE_TEMPLATE`), so don't delete that one.
- **The Worker's name.** Another name in `cloudflare.config.ts` creates a
  second, empty Worker without secrets and sessions. Rename it in Cloudflare
  first. The numbers of the rate limits (7301 to 7303) must be unique in the
  account.

## Good to know

- **vinext** is Cloudflare's recommended way to run Next.js code, and still
  young. `npx vinext check` lists what it supports. If it fails on something
  essential, OpenNext is the alternative.
- **Another free AI model** means three changes: `AI_MODEL` in
  `cloudflare.config.ts`, the privacy policy in both languages, which names the
  model, and a test with the real model. In December 2026 we compared seven;
  the others answered nothing, recited their instructions or were slow. Thinking
  stays off, or the model uses up its output limit before it answers.
  For a model that isn't `@cf/…` there is more to do first: turn on zero data
  retention (`docs/security.md`, "Open follow-ups"), switch thinking off in
  `src/lib/llm.ts`, which does so only for `@cf/` models, and change the policy's
  sentence on logging, because Cloudflare always logs such paid requests with
  their cost, though not their text.
- **Testing the interview** after a change to the model or its prompt: the
  stand-in in the browser tests always answers perfectly. Run
  `AI_REMOTE=1 pnpm dev` (this uses the Cloudflare account and costs money) and
  try an interview in German with several answers in one message, one in English
  with everything in the first message, and "Go to workspace" after five
  answers. No JSON may show, the name of the button stays English, and the
  profile keeps the answers.
- **What a teacher loses** when a session ends: the own AI key, the chosen model
  and the chosen workspace live only in the session cookie. The workspace is
  found again by its description on GitHub, so never change
  `WORKSPACE_DESCRIPTION` in `src/lib/github.ts`. If a teacher changed the
  description, the site doesn't find the workspace after the next login and
  offers to create another one. Setting the description on GitHub back to
  "My UnitEd Workspace" helps.
- **A slow start at GitHub:** if GitHub needs more than about 15 seconds to fill
  a new repository and the teacher reloads instead of pressing the button
  again, the workspace opens with only a README.
- **The Tally forms are live.** Never submit one as a test.
- **Draft mode** of Next.js: don't use it while the finished build is a public
  artifact, because the build contains its secret. Nothing uses it today.
- **The build as the real address:** `pnpm build`, then
  `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=uniteducation.net pnpm preview`, and
  send `Host: uniteducation.net` and `X-Forwarded-Proto: https`. Without the
  second header the answer leads to the live site.
- **Repeating single browser tests:** `pnpm exec playwright test <filter>` after
  one `pnpm test:e2e`. It tests the last build, so build again after a change. A
  preview still running on port 3000 gets in the way.
