"use client";

import { useId, useState } from "react";
import { approvedCount } from "@/features/extraction";
import type { ApprovedRunControls } from "../../hooks/useApprovedRun";
import { Of } from "../Of";
import { removedBy } from "./RemovedPaper";

/** How many of the run's papers the approved version holds, with the removed papers and their reasons on demand. */
export function ApprovedSummary({
  approved,
  paperIds,
  titleFor,
  nameOf,
  status,
}: {
  approved: ApprovedRunControls;
  /** The run's papers. */
  paperIds: readonly string[];
  titleFor: (paperId: string) => string;
  nameOf: (userId: string) => string;
  /** The last confirmed save, announced politely. */
  status?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (approved.unserved) return null;
  const { version, removed } = approved;
  const removedHere = paperIds.filter((id) => removed.has(id));

  return (
    <div className="flex flex-col gap-1 text-sm" data-testid="approved-summary">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Approved version</span>
        {approved.status === "loading" && <span className="text-muted-foreground">Checking the approved version…</span>}
        {approved.status === "error" && (
          <>
            <span className="text-mc-alert-ink">The approved version could not be read.</span>
            <button type="button" onClick={approved.retry} className="text-xs font-bold text-mc-ink-accent underline underline-offset-2">
              Try again
            </button>
          </>
        )}
        {version && approved.outOfDate && (
          <>
            <span className="text-mc-alert-ink">This list may be out of date: the last check failed.</span>
            {!approved.refused && (
              <button type="button" onClick={approved.retry} className="text-xs font-bold text-mc-ink-accent underline underline-offset-2">
                Try again
              </button>
            )}
          </>
        )}
        {version && (
          <>
            <span className="font-semibold text-foreground">
              <Of count={approvedCount(removed, paperIds)} total={paperIds.length} /> papers
              {approved.hasVersion ? " approved" : " in"}
            </span>
            {!approved.hasVersion && <span className="text-muted-foreground">No version has been approved yet.</span>}
            {removedHere.length > 0 && (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpen((current) => !current)}
                className="text-xs font-bold text-mc-ink-accent underline decoration-mc-line-accent underline-offset-2 hover:decoration-mc-ink-accent focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                {open ? "Hide removed papers" : `Show removed papers (${removedHere.length})`}
              </button>
            )}
          </>
        )}
        <span role="status" aria-live="polite" className="text-xs text-mc-ink-accent">
          {status}
        </span>
      </div>
      {open && removedHere.length > 0 && (
        <ul id={listId} className="mt-1 max-h-64 divide-y overflow-y-auto rounded-md border bg-white">
          {removedHere.map((id) => (
            <li key={id} className="px-3 py-2 text-xs">
              <span className="font-medium text-foreground">{titleFor(id)}</span>
              <span className="mt-0.5 block text-muted-foreground">{removedBy(removed.get(id)!, nameOf)}</span>
              <span className="mt-0.5 block text-foreground">Reason: {removed.get(id)!.why}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
