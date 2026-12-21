import type { Member, VoteSigned } from "@metacensus/library-api";

const DAY = 24 * 60 * 60 * 1000;

/** What the dashboard counts as new: records `recorded` after `at`, and `label` names the reader's last act. */
export type Since = { at: Date; label: string };

/** A timestamp as a time, or NaN where the API carried none. */
export const timeOf = (timestamp: string | undefined) => Date.parse(timestamp ?? "");

/** Whether a record's `recorded` (or a member's `joined`) falls after `since`; one with no timestamp is not new. */
export const isNewer = (timestamp: string | undefined, since: Since) => timeOf(timestamp) > since.at.getTime();

/** A day and month, in UTC so that every reader of a record sees the same date. */
export const shortDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A day, month and year, in UTC so that every reader of a record sees the same date. */
export const longDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * When the reader last acted in the topic: their latest standing vote's `recorded`, else when they joined. A reader who
 * is not a member, or has no id yet, reads the last 7 days.
 */
export function sinceOf(
  userId: string | undefined,
  votes: readonly VoteSigned[],
  members: readonly Member[],
  now: Date = new Date()
): Since {
  const voted = votes
    .filter((vote) => !vote.removal && userId !== undefined && vote.content?.userId === userId)
    .map((vote) => timeOf(vote.recorded))
    .filter((time) => !Number.isNaN(time));
  if (voted.length > 0) {
    const at = new Date(Math.max(...voted));
    return { at, label: `Since you last voted · ${shortDate(at)}` };
  }
  const joined = timeOf(members.find((member) => member.id === userId)?.joined);
  if (!Number.isNaN(joined)) {
    const at = new Date(joined);
    return { at, label: `Since you joined · ${shortDate(at)}` };
  }
  return { at: new Date(now.getTime() - 7 * DAY), label: "Last 7 days" };
}
