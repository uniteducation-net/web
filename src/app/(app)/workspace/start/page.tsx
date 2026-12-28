import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, isSignInConfigured, wasSignedIn } from "@/lib/session";
import { findExistingWorkspace } from "@/lib/github";
import { OnboardingScreen } from "./_components/onboarding-screen";

export const metadata: Metadata = {
  title: "Get started — UnitEd Workspace",
  description: "Build your personal teaching workspace in a 2-minute chat.",
};

// Onboarding (04 step 3). Works anonymously AND logged-in-without-repo:
// anonymous visitors get the optional login button, logged-in teachers see
// who they're logged in as (and skip OAuth when provisioning). Reverse
// guard: a session whose workspace repo already exists goes straight to
// /workspace; onboarding is unreachable once the workspace exists.
export default async function WorkspaceStartPage() {
  const session = await getSession();
  if (session) {
    const repo = await findExistingWorkspace(session);
    if (repo) redirect("/workspace");
  }
  return (
    <OnboardingScreen
      authenticated={Boolean(session)}
      user={session?.user}
      returning={!session && (await wasSignedIn())}
      signInReady={isSignInConfigured()}
    />
  );
}
