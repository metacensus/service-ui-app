import { ApiError, type FailureCode } from "@metacensus/library-api";

import { failureText } from "@/lib/failure";

/** What a refusal says beyond its code: the route's `unavailable`, the
 *  words for anything else, and what a submission lacks where the walk can
 *  work it out. */
export type RefusalWords = {
  unavailable: string;
  fallback: string;
  missing?: readonly string[];
  notMember?: string;
  invalidContent?: string;
  notFound?: string;
};

const detail = (error: string) => error.replace(/\.$/, "");

const FINAL: ReadonlySet<FailureCode | undefined> = new Set<FailureCode>([
  "not_member",
  "not_holder",
  "submitted",
  "incomplete",
  "reason_omitted",
  "guideline_invalid",
  "invalid_content",
  "unavailable",
  "unimplemented",
]);

/** A failure whose code answers the same however often it is asked; the
 *  server codes its transient failures too (`internal`). */
export const isRefusal = (error: unknown) =>
  error instanceof ApiError && FINAL.has(error.failure?.code);

/** A refusal, in words, from its `Failure.code`. */
export function refusal(error: unknown, { unavailable, fallback, missing = [], notMember, invalidContent, notFound }: RefusalWords): string {
  const failure = error instanceof ApiError ? error.failure : undefined;
  return failureText(
    error,
    {
      404: failure ? undefined : (notFound ?? "This question no longer exists."),
      unavailable,
      unimplemented: unavailable,
      not_member: notMember ?? "Only the topic's members can answer this question.",
      not_holder: "Hold this question to answer it.",
      submitted: "You have submitted your review of this question, so it no longer changes.",
      incomplete: failure?.error
        ? `It can't be submitted yet: ${detail(failure.error)}.`
        : missing.length > 0
          ? `It can't be submitted yet. Still to give: ${missing.join(", ")}.`
          : "It can't be submitted yet: it lacks the grade, a required answer or a required reason.",
      reason_omitted: failure?.error
        ? `This answer takes no reason: ${detail(failure.error)}.`
        : "This answer takes no reason. Clear it and save again.",
      guideline_invalid: "The guideline can't be saved as it is. Check its fields and try again.",
      invalid_content: invalidContent ?? "The question's methodology doesn't hold that answer. Reload and try again.",
    },
    fallback,
  );
}
