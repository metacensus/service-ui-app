import { ApiError, type FailureCode, isFailure } from "@metacensus/library-api";

/** A route the API does not serve: 501, or 503 coded `unavailable` while it has no store behind it. */
export const isUnserved = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.status === 501 || (error.status === 503 && isFailure(error, "unavailable")));

/**
 * The sentences a screen has for a failure, by what the server refused with: `unserved` for a route the API does
 * not serve yet, a `Failure.code`, or an HTTP status. The first the error matches, in that order, is the one said;
 * `failureText`'s fallback follows them.
 */
export type Sentences = Partial<Record<FailureCode | number | "unserved", string>>;

/**
 * What a failure says: the screen's sentence for it, else `fallback`, then the id its server logged the request
 * under, when it sent one, so a report names the request. An empty `fallback` that nothing matched says nothing:
 * the empty string, for the caller's own words.
 */
export function failureText(error: unknown, sentences: Sentences, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  const code = error.failure?.code;
  const sentence = (isUnserved(error) && sentences.unserved) || (code && sentences[code]) || sentences[error.status] || fallback;
  if (!sentence) return "";
  return error.requestId ? `${sentence} (request id: ${error.requestId})` : sentence;
}

/** Logs a failure the app swallows or has already shown: `sentence` as `failureText` says it, and the error itself. */
export function reportFailure(error: unknown, sentence: string): void {
  console.error(failureText(error, {}, sentence), error);
}
