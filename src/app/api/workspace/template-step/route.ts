// Anonymous step-1 generation for the template workspace (17 step 4): the
// EXACT provisioning pipeline (evaluateProfile → pickResource →
// buildStepFiles) minus persistence — the teacher sees a real first step in
// their local draft before deciding to log in. No session by design;
// protection is the request guard, the profile schema's caps and the daily
// allowance per address, and every "can't personalize" answer is a terminal { files: [] }
// (the client keeps the empty step placeholder and stops asking).
// Plan: docs/plans/icm-workspace-plan/17-template-workspace.md

import { NextResponse } from "next/server";
import { teacherProfileSchema } from "@/lib/onboarding";
import { buildStepFiles } from "@/lib/provisioning";
import {
  EVALUATION_TOKEN_ESTIMATE,
  evaluateProfile,
  fallbackEvaluation,
  pickResource,
} from "@/lib/evaluation";
import { getResourcesIndex } from "@/lib/resources";
import { hasEnoughProfileData } from "@/lib/template-workspace";
import { allowanceForVisitor, withinAllowance } from "@/lib/usage";
import { readJson } from "@/lib/read-json";
import { guardRequest } from "@/lib/request-guard";

export async function POST(req: Request) {
  const refused = await guardRequest(req, {
    route: "template-step",
    rate: "tight",
    human: true,
  });
  if (refused) return refused;

  const body = (await readJson(req, 20_000)) as { profile?: unknown } | null;
  const parsed = teacherProfileSchema.safeParse(body?.profile);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_profile" }, { status: 400 });
  }
  const profile = parsed.data;

  // "Enough data" gate (17 step 4): a name plus at least two other answers —
  // below that a "personalized" step is a coin flip, so the template keeps
  // its empty step folder instead.
  if (!hasEnoughProfileData(profile)) {
    return NextResponse.json({ files: [], reason: "not_enough_profile" });
  }

  const resourceIndex = await getResourcesIndex();
  if (!resourceIndex || resourceIndex.length === 0) {
    return NextResponse.json({ files: [], reason: "no_resources" });
  }

  const evaluation = await withinAllowance(
    await allowanceForVisitor(req.headers),
    EVALUATION_TOKEN_ESTIMATE,
    () => evaluateProfile(profile),
    fallbackEvaluation,
  );

  const resource = pickResource(evaluation, resourceIndex);
  if (!resource) {
    return NextResponse.json({ files: [], reason: "no_resource" });
  }

  const files = await buildStepFiles({
    stepNumber: 1,
    folderNumber: 2,
    resource,
    evaluation,
  });
  return NextResponse.json({ files });
}
