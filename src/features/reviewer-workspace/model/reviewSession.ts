export type ReviewSessionFlag = "approvedOnly" | "showCandidates";

export const REVIEW_SESSION_KEYS: Record<ReviewSessionFlag, string> = {
  approvedOnly: "metacensus:review-approved-only",
  showCandidates: "metacensus:review-show-candidates",
};

const REVIEW_SESSION_DEFAULTS: Record<ReviewSessionFlag, boolean> = {
  approvedOnly: true,
  showCandidates: false,
};

/** A flag's storage key; one kept per run carries the run's id. */
const keyOf = (flag: ReviewSessionFlag, runId?: string) =>
  runId ? `${REVIEW_SESSION_KEYS[flag]}:${runId}` : REVIEW_SESSION_KEYS[flag];

export function readReviewSessionFlag(
  storage: Pick<Storage, "getItem"> | null | undefined,
  flag: ReviewSessionFlag,
  runId?: string
): boolean {
  try {
    const stored = storage?.getItem(keyOf(flag, runId));
    return stored === "true" ? true : stored === "false" ? false : REVIEW_SESSION_DEFAULTS[flag];
  } catch {
    return REVIEW_SESSION_DEFAULTS[flag];
  }
}

export function writeReviewSessionFlag(
  storage: Pick<Storage, "setItem"> | null | undefined,
  flag: ReviewSessionFlag,
  value: boolean,
  runId?: string
): void {
  try {
    storage?.setItem(keyOf(flag, runId), String(value));
  } catch {
    // Private mode or quota: the toggle still applies until the page closes.
  }
}

// Which kind sections are open, so that
// coming back from a task shows the landing as it was left.

export const REVIEW_EXPANSION_KEY = "metacensus:review-landing-expansion";

export type ReviewExpansion = {
  sections: Record<string, boolean>;
};

const booleans = (value: unknown): Record<string, boolean> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).filter(([, v]) => typeof v === "boolean")
      )
    : {};

export function readReviewExpansion(
  storage: Pick<Storage, "getItem"> | null | undefined
): ReviewExpansion {
  try {
    const parsed = JSON.parse(storage?.getItem(REVIEW_EXPANSION_KEY) ?? "null");
    return { sections: booleans(parsed?.sections) };
  } catch {
    return { sections: {} };
  }
}

export function writeReviewExpansion(
  storage: Pick<Storage, "setItem"> | null | undefined,
  expansion: ReviewExpansion
): void {
  try {
    storage?.setItem(REVIEW_EXPANSION_KEY, JSON.stringify(expansion));
  } catch {
    // Private mode or quota: the sections still open until the page closes.
  }
}
