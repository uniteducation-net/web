// Profile evaluation: one call to a decision model picks the content category
// a teacher's next step comes from. Such a model never writes text; it answers
// typed questions about the profile, and plain code turns the answer into a
// decision. The chat model writes everything the teacher reads.
// Spec: Resources repo → 10-logics/30_matching/02_jev-evaluation.md
// Categories: Resources repo → 10-logics/20_content-framework/

// Server-only module — never import from client components.

import { env } from "cloudflare:workers";
import { z } from "zod";
import type { TeacherProfile } from "./onboarding";
import type { ResourceSummary } from "./resources";

export const CATEGORIES = ["1.1", "1.2", "1.3", "2.1", "2.2", "3.1", "3.2"] as const;
export type Category = (typeof CATEGORIES)[number];

/** Display names for step files and chat. Source of truth is the Resources
 *  repo's 20_content-framework/ — rename there means rename here. */
export const CATEGORY_NAMES: Record<Category, string> = {
  "1.1": "Teaching & Learning Fundamentals",
  "1.2": "Teacher Presence & Communication",
  "1.3": "Classroom Management",
  "2.1": "Inclusive Teaching",
  "2.2": "Context-Responsive Teaching",
  "3.1": "Ethics & Safeguarding",
  "3.2": "Teacher Growth & Wellbeing",
};

/**
 * Fallback order when the model is unavailable or unsure: the Topic Relevance
 * Matrix's MVP priority — foundations first, mandatory safeguarding early,
 * supportive content later.
 */
const FALLBACK_ORDER: Category[] = ["1.1", "1.3", "1.2", "3.1", "2.1", "2.2", "3.2"];

/** Below this computed confidence the choice answer is not trusted (spec:
 *  "Act on primary_need only when confidence ≥ 0.6"). */
const CONFIDENCE_FLOOR = 0.6;

export interface ProfileEvaluation {
  category: Category;
  /** How the category was chosen — feeds the step file's why-line. */
  source: "matched" | "unsure" | "next-best" | "fallback";
  /** Computed confidence of the primary_need choice, null when unknown. */
  confidence: number | null;
  usageTokens: number;
}

/**
 * How far the best answer stands out, from the shape of the distribution:
 * (n × peak − 1) / (n − 1), clamped to [0, 1]. Computed here so every decision
 * model is measured the same way. Unknown distribution → null, treated as low.
 */
function choiceConfidence(probabilities: Record<string, number> | undefined): number | null {
  if (!probabilities) return null;
  const values = Object.values(probabilities);
  const n = values.length;
  if (n < 2) return null;
  const peak = Math.max(...values);
  return Math.min(1, Math.max(0, (n * peak - 1) / (n - 1)));
}

const asCategory = (key: string): Category | null =>
  CATEGORIES.find((category) => category === key) ?? null;

/** The profile as the state to judge — the five answers, verbatim. */
function profileState(profile: TeacherProfile): Record<string, string> {
  const show = (value: string | null) => value ?? "not shared";
  return {
    ageGroup: show(profile.ageGroup),
    workedWithChildren: show(profile.workedWithChildren),
    background: show(profile.background),
    teachingWhatWhere: show(profile.teachingWhatWhere),
    schedule: show(profile.schedule),
  };
}

const CATEGORY_CRITERIA: Record<Category, string> = {
  "1.1": "Foundations: how learning works, lesson planning, active learning, assessment & feedback, motivation",
  "1.2": "Communication: clear instructions, explaining & modelling, questioning, facilitating discussions, teacher–learner relationships",
  "1.3": "Classroom management: routines & procedures, expectations, positive behaviour management, transitions, group work, engagement",
  "2.1": "Inclusive teaching: differentiation, multilingual classrooms, mixed-age groups, additional learning needs, UDL",
  "2.2": "Context-responsive teaching: low-resource teaching, large classes, culturally responsive teaching, community & family engagement",
  "3.1": "Ethics & safeguarding: child protection, professional boundaries, recognising concerns, reporting & responding",
  "3.2": "Teacher growth & wellbeing: reflective practice, self-evaluation, peer support, confidence, resilience, isolation",
};

/** The matrix-priority order, without asking a model: for when the free AI is
 *  unavailable or today's allowance is used up. */
export function fallbackEvaluation(
  doneCategories: string[] = [],
): ProfileEvaluation {
  const done = new Set(doneCategories);
  const category =
    FALLBACK_ORDER.find((c) => !done.has(c)) ?? FALLBACK_ORDER[0];
  return { category, source: "fallback", confidence: null, usageTokens: 0 };
}

/** Cap on a text state sent for evaluation. It always runs on our
 *  account — own-key sessions included — and the profile text comes
 *  from the teacher's repo, where it can be edited to any size. */
export const MAX_EVALUATION_TEXT_CHARS = 16_000;

/** Keep the start (the onboarding answers) and the end (the latest progress
 *  and reflection) of an over-long state; elide the middle. */
export function clipEvaluationText(
  text: string,
  max: number = MAX_EVALUATION_TEXT_CHARS,
): string {
  if (text.length <= max) return text;
  // Cut on code-point boundaries: a lone surrogate half (a split emoji)
  // could make the model reject the request.
  const isHigh = (i: number) => /[\uD800-\uDBFF]/.test(text[i] ?? "");
  const isLow = (i: number) => /[\uDC00-\uDFFF]/.test(text[i] ?? "");
  const marker = "\n\n[…]\n\n";
  if (max <= marker.length) {
    let end = Math.max(0, max);
    if (end > 0 && isHigh(end - 1)) end--;
    return text.slice(0, end);
  }
  const keep = max - marker.length;
  let head = Math.ceil(keep / 2);
  let tailStart = text.length - (keep - head);
  if (head > 0 && isHigh(head - 1)) head--;
  if (tailStart < text.length && isLow(tailStart)) tailStart++;
  return `${text.slice(0, head)}${marker}${text.slice(tailStart)}`;
}

/** Upper bound of one evaluation, for booking it beforehand. */
export const EVALUATION_TOKEN_ESTIMATE = 5_000;

/** What a decision model answers. Models on Workers AI and in the gateway
 *  catalog share this shape. */
const decisionSchema = z.object({
  answers: z.object({
    primary_need: z.object({
      choice: z.string(),
      probabilities: z.record(z.string(), z.number()).optional(),
    }),
  }),
  usage: z
    .object({ input_tokens: z.number(), output_tokens: z.number() })
    .partial()
    .optional(),
});

/**
 * Evaluate a state (the onboarding answers, or the growing profile text plus
 * the latest reflection) and pick the category of the next step.
 * Never throws and never blocks: every failure mode degrades to the
 * matrix-priority fallback order, skipping categories in `doneCategories`.
 */
export async function evaluateState(
  state: Record<string, string> | string,
  doneCategories: string[] = [],
): Promise<ProfileEvaluation> {
  const done = new Set(doneCategories);

  const fallback = (usageTokens = 0): ProfileEvaluation => ({
    ...fallbackEvaluation(doneCategories),
    usageTokens,
  });

  if (!env.AI || !env.AI_DECISION_MODEL) return fallback();

  let primary;
  let usageTokens = 0;
  try {
    // The binding's own types only know Workers AI models by name.
    const ai = env.AI as unknown as {
      run(model: string, input: unknown, options: AiOptions): Promise<unknown>;
    };
    const result = decisionSchema.parse(
      await ai.run(
        env.AI_DECISION_MODEL,
        {
          state: typeof state === "string" ? clipEvaluationText(state) : state,
          questions: {
            primary_need: {
              type: "choice",
              instructions:
                "Which single content category should this emerging educator start with — the one whose content helps their situation most right now?",
              criteria: {
                ...CATEGORY_CRITERIA,
                none: "No category fits these answers",
              },
            },
          },
        },
        { gateway: { id: env.AI_GATEWAY_ID, collectLog: false } },
      ),
    );
    primary = result.answers.primary_need;
    usageTokens =
      (result.usage?.input_tokens ?? 0) + (result.usage?.output_tokens ?? 0) ||
      EVALUATION_TOKEN_ESTIMATE;
  } catch (error) {
    console.error(
      "profile evaluation failed:",
      error instanceof Error ? error.name : typeof error,
    );
    return fallback();
  }

  const confidence = choiceConfidence(primary.probabilities);
  const confident = confidence !== null && confidence >= CONFIDENCE_FLOOR;

  let category: Category | null =
    confident ? asCategory(primary.choice) : null;
  let source: ProfileEvaluation["source"] = category ? "matched" : "unsure";

  // 3.1 Ethics & Safeguarding is mandatory early (the matrix marks it
  // non-optional): from the second step on, an unsure answer defers to it.
  if (
    !category &&
    done.size >= 1 &&
    !done.has("3.1") &&
    FALLBACK_ORDER.slice(0, done.size + 1).every((c) => c !== "3.1" || done.has(c))
  ) {
    category = "3.1";
    source = "unsure";
  }

  // Never repeat a done category: walk the model's own probability ranking first,
  // then the matrix-priority order.
  if (category && done.has(category)) {
    source = "next-best";
    const ranked = Object.entries(primary.probabilities ?? {})
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key);
    category =
      ranked.map(asCategory).find((c) => c !== null && !done.has(c)) ||
      FALLBACK_ORDER.find((c) => !done.has(c)) ||
      FALLBACK_ORDER[0];
  }

  if (!category) {
    category = FALLBACK_ORDER.find((c) => !done.has(c)) ?? FALLBACK_ORDER[0];
  }

  return { category, source, confidence, usageTokens };
}

/** Provisioning's entry point: the five onboarding answers as the state. */
export function evaluateProfile(
  profile: TeacherProfile,
  doneCategories: string[] = [],
): Promise<ProfileEvaluation> {
  return evaluateState(profileState(profile), doneCategories);
}

/**
 * The one resource a step is built on: in the chosen category, never in
 * `excludePaths` (the dedupe record — step files carry `resource:` paths).
 * Preference: our own native resources first, then links, then providers.
 */
export function pickResourceForCategory(
  category: Category,
  index: ResourceSummary[],
  excludePaths: string[] = [],
): ResourceSummary | null {
  const excluded = new Set(excludePaths);
  const candidates = index.filter(
    (resource) => resource.category === category && !excluded.has(resource.path),
  );
  const preference = (type: string | null) =>
    type === "native" ? 0 : type === "link" ? 1 : 2;
  return candidates.sort((a, b) => preference(a.type) - preference(b.type))[0] ?? null;
}

/**
 * Pick one resource for an evaluation: the chosen category first, then the
 * matrix-priority order — so a category with no servable resource yet never
 * blocks the step.
 */
export function pickResource(
  evaluation: ProfileEvaluation,
  index: ResourceSummary[],
  excludePaths: string[] = [],
): ResourceSummary | null {
  const ordered = [
    evaluation.category,
    ...FALLBACK_ORDER.filter((c) => c !== evaluation.category),
  ];
  for (const category of ordered) {
    const resource = pickResourceForCategory(category, index, excludePaths);
    if (resource) return resource;
  }
  return null;
}
