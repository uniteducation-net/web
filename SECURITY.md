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

1. **Preferred:** report privately through GitHub. Open the repository's
   **Security** tab and choose **Report a vulnerability**, or go to
   <https://github.com/uniteducation-net/web/security/advisories/new>.
2. **Alternative:** email **hello@uniteducation.net** with a subject line
   starting with `[SECURITY]`. Use this if the GitHub button is not
   available to you.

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
- Denial-of-service, load or volume testing, and spam through forms.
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

We will not take legal action against, or ask anyone to act against, people
who research and report in good faith under this policy. To stay within it:

- Only test with accounts and data you own. Use your own GitHub account and
  your own workspace repository, and never access, change or delete
  another person's data.
- If you come across personal data, stop, do not keep or share it, and tell
  us in your report.
- Keep automated testing light. Every request to the AI routes
  (`/api/chat`, `/api/agent`, `/api/workspace/template-step`) costs the
  non-profit money, so do not script bulk requests against them.
- Do not run denial-of-service tests or degrade the service for others.
- Give us reasonable time to fix the issue before disclosing it.

If you are unsure whether something is allowed, email us first.

## For maintainers

How the app is protected, the checklist for new code and the dependency
policy are in [`docs/security.md`](docs/security.md). Renew the `Expires`
date in `src/lib/security-txt.ts` before it passes (its test fails 30 days
ahead).
