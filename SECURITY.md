# Security Policy

UnitEd is a volunteer-run non-profit. This repository is the code behind
[uniteducation.net](https://uniteducation.net): the public website and the
ICM Teacher Workspace, which signs teachers in with GitHub and stores their
work in their own GitHub repositories. We take reports seriously and are
grateful to everyone who helps keep teachers and their data safe.

## Supported versions

There are no versioned releases. The live site is deployed from the `main`
branch, so only the current `main` and the live site at uniteducation.net
are supported. Please check that an issue still reproduces there before
reporting it.

## Reporting a vulnerability

**Please do not report security issues in public issues, pull requests or
discussions.**

1. **Email** **hello@uniteducation.net** with a subject line starting with
   `[SECURITY]`.
2. **Or GitHub:** if the repository's **Security** tab shows **Report a
   vulnerability**, you can also report privately there
   (<https://github.com/uniteducation-net/web/security/advisories/new>).
   If the button is missing, private reporting is switched off, so please
   use email.

Reports in English or German are welcome. Our machine-readable contact
details are at
<https://uniteducation.net/.well-known/security.txt> (RFC 9116).

A useful report includes:

- what the issue is and what an attacker could do with it;
- the affected URL, API route or file, and the commit if you know it;
- step-by-step instructions to reproduce it, with a proof of concept if
  possible;
- any conditions it depends on (signed in or not, browser, settings);
- how you would like to be credited, if at all.

## What to expect

We are a small volunteer team, so these are aims rather than guarantees:

- **Acknowledgement** within 5 working days.
- **First assessment** (whether we can reproduce it and how severe it is)
  within 10 working days.
- **Fix:** we aim to fix critical and high-severity issues within 30 days
  and others as soon as we reasonably can. We will keep you updated on
  progress.
- **Disclosure:** we practise coordinated disclosure. Please give us 90 days
  from your report, or until a fix is live if that is sooner, before
  publishing details. Once fixed, we publish a GitHub security advisory and
  credit you there unless you prefer to stay anonymous.

We cannot offer a paid bug bounty, but we are happy to thank you publicly.

## Scope

**In scope**

- The code in this repository.
- `uniteducation.net` and its pages and API routes (`/api/...`).
- The ICM Teacher Workspace: GitHub sign-in, the session cookie, workspace
  repository access, and the AI assistant's tools (for example, making it
  read or write files outside the signed-in teacher's own workspace).

**Out of scope**

- Vulnerabilities in third-party services we use, such as GitHub, Vercel,
  ImageKit, Tally or AI model providers. Please report those to the vendor.
- The content of teachers' own workspace repositories.
- Denial-of-service, load or volume testing, and spam through forms. A
  flaw that lets a single request get past the AI size or cost caps
  (message count, input size, output tokens, agent steps) is in scope: show
  it once with the smallest example that works, and do not repeat it.
- Issues already listed under "Open follow-ups" in
  [`docs/security.md`](docs/security.md), and issues someone has already
  reported to us. We credit the first reporter.
- Social engineering, phishing or physical attacks against our team,
  volunteers or users.
- Reports from automated scanners without a demonstrated, practical impact,
  such as missing headers, banner or version disclosure, or clickjacking on
  pages without sensitive actions.
- Self-XSS and issues that need a compromised device or browser.
- Model output alone (for example, the assistant saying something wrong or
  inappropriate) unless it leads to a security impact such as data
  exposure or unauthorised actions.

## Testing rules and safe harbour

UnitEd – unite education e.V. (see our
[Impressum](https://uniteducation.net/de/terms/impressum)) considers security
research that follows this policy to be authorised access to our systems.
Such research does not breach section 4 of our
[Terms of Use](https://uniteducation.net/en/terms/terms) (for example the
rule against circumventing security mechanisms or usage restrictions), and
we will not suspend your access because of it. We will not file a criminal
complaint (Strafanzeige or Strafantrag) or bring civil claims against you
for such research, including accidental slips made in good faith that you
report promptly. We cannot bind public prosecutors or other parties, but if
someone else takes action against you, we will confirm on request that you
followed this policy. This policy cannot authorise testing of systems we do
not run, such as GitHub, Vercel, ImageKit or AI providers; their own rules
apply. To stay within it:

- Only test with your own GitHub account and workspace, or with accounts
  whose owners have explicitly agreed to take part (for example, for tests
  across accounts). Never access, change or delete anyone else's data.
- If you come across personal data, or a token, API key or session cookie
  that is not yours, stop. Do not use, keep or share it, and tell us in your
  report how you got it.
- Keep automated testing light. Every request to the AI routes
  (`/api/chat`, `/api/agent`, `/api/workspace/template-step`) costs the
  non-profit money, so do not script bulk requests against them.
- Do not run denial-of-service tests or degrade the service for others.
- Follow the disclosure terms above: 90 days from your report, or earlier
  once a fix is live or we agree.
- Do not demand payment or make threats.

If you are unsure whether something is allowed, email us first.

## For maintainers

How the app is protected, the checklist for new code and the dependency
policy are in [`docs/security.md`](docs/security.md). Keep the contacts
here and in `src/lib/security-txt.ts` in step, and renew the `Expires` date
there before it passes (see the open follow-ups in `docs/security.md`).
