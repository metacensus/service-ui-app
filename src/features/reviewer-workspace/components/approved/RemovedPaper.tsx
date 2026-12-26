"use client";

// What a removed paper shows when opened: who removed it, when and why. Putting it back is offered here and nowhere else.

import { useRef, useState } from "react";
import { Button, Notice } from "@metacensus/library-ui";
import { removalDetail, type Removal } from "@/features/extraction";
import { formatDateTime } from "@/lib/date";

export function removedBy(
  removal: Removal,
  nameOf: (userId: string) => string,
): string {
  const { by, at, suggested } = removalDetail(removal);
  const who = by ? nameOf(by) : "A member";
  const when = at ? ` on ${formatDateTime(at)}` : "";
  return suggested
    ? `An agent suggested removing it, and ${who} confirmed${when}.`
    : `${who} removed it${when}.`;
}

/** What putting a paper back came to: its message when the save did not go through. */
export type PutBackOutcome = { ok: true } | { ok: false; message: string };

export function RemovedPaper({
  removal,
  nameOf,
  onPutBack,
}: {
  removal: Removal;
  nameOf: (userId: string) => string;
  /** Absent where the version takes no change. */
  onPutBack?: () => Promise<PutBackOutcome>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pressed = useRef(false);

  async function putBack() {
    if (pressed.current || !onPutBack) return;
    pressed.current = true;
    setPending(true);
    setError(null);
    const outcome = await onPutBack();
    pressed.current = false;
    setPending(false);
    if (!outcome.ok) setError(outcome.message);
  }

  return (
    <section
      aria-label="Removed from the approved version"
      data-testid="removed-detail"
      className="border-b bg-mc-alert-fill/40 px-4 py-3 text-sm md:px-6"
    >
      <h3 className="font-semibold text-foreground">
        Removed from the approved version
      </h3>
      <p className="mt-1 text-foreground">{removedBy(removal, nameOf)}</p>
      <p className="mt-2 text-foreground">
        <span className="text-muted-foreground">Reason: </span>
        {removal.why}
      </p>
      {onPutBack && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="compact"
            aria-busy={pending}
            aria-disabled={pending}
            onClick={() => void putBack()}
          >
            Put back
          </Button>
        </div>
      )}
      <div role="alert" className="mt-2">
        {error && <Notice tone="problem">{error}</Notice>}
      </div>
    </section>
  );
}
