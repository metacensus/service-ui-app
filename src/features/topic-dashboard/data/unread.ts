import { LINE_NEEDS, type LineKey, type OpenRecords } from "../model/open";
import { retryFailed, type Read } from "./read";

/**
 * Which of `keys` the records have not yet built, and what became of their reads. A line is lacking when a record it
 * needs is `undefined`; a lacking line is lost when one of its reads failed, and arriving otherwise.
 */
export function unreadLines(keys: readonly LineKey[], records: Partial<OpenRecords>, reads: Partial<Record<keyof OpenRecords, Read>>) {
  const lacking = keys
    .map((key) => ({ key, needs: LINE_NEEDS[key].filter((name) => records[name] === undefined) }))
    .filter(({ needs }) => needs.length > 0);
  const lostKeys = lacking.filter(({ needs }) => needs.some((name) => reads[name]?.isError)).map(({ key }) => key);
  return {
    /** The lines that a failed read keeps out. */
    lost: lostKeys,
    /** Whether a line still waits on a read that has not failed. */
    arriving: lacking.length > lostKeys.length,
    /** Asks again for the failed reads of `lines`, through `retryFailed`. */
    retry: (lines: readonly LineKey[]) =>
      retryFailed([...new Set(lines.flatMap((key) => LINE_NEEDS[key]))].flatMap((name) => reads[name] ?? [])),
  };
}
