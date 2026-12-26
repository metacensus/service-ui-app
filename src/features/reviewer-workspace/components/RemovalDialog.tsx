"use client";

// The reason dialog for taking papers out of the approved version: one reason, required, for every paper chosen.

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button, Dialog, Field, Label, Notice, Textarea } from "@metacensus/library-ui";
import { BLANK_REASON_MESSAGE } from "@/features/extraction";

/** What a confirm came to; a failure keeps the dialog open, the reason as typed, with its message. */
export type RemovalOutcome = { ok: true } | { ok: false; message: string };

export type RemovalPanelProps = {
  /** What leaves: the paper's name, or a count of papers. */
  subject: string;
  /** What the removal does to the version, and what it leaves out. */
  summary: ReactNode;
  reason: string;
  onReasonChange: (reason: string) => void;
  error: string | null;
  pending: boolean;
  /** Nothing to remove: every chosen paper is already out. */
  nothingToRemove: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
};

/** The dialog's contents. */
export function RemovalPanel({
  subject,
  summary,
  reason,
  onReasonChange,
  error,
  pending,
  nothingToRemove,
  onConfirm,
  onCancel,
  textareaRef,
}: RemovalPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-foreground" data-testid="removal-summary">
        Remove {subject} from the approved version. {summary}
      </p>
      <Field>
        <Label>Reason (required)</Label>
        <Textarea
          ref={textareaRef}
          rows={3}
          value={reason}
          aria-invalid={error === BLANK_REASON_MESSAGE}
          onChange={(event) => onReasonChange(event.target.value)}
        />
      </Field>
      <div role="alert">
        {error && <Notice tone="problem">{error}</Notice>}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" onClick={onConfirm} aria-disabled={pending || nothingToRemove} aria-busy={pending}>
          Remove {subject}
        </Button>
      </div>
    </div>
  );
}

/**
 * A native dialog over `RemovalPanel`. The caller owns `open`; the dialog owns
 * the reason, the error and the pending save. Opening clears the reason and the
 * error; a failed confirm keeps the dialog open with what was typed. `onConfirm`
 * gets the reason as typed, and the caller closes the dialog on success.
 */
export function RemovalDialog({
  open,
  onClose,
  onConfirm,
  title,
  ...panel
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<RemovalOutcome>;
  title: string;
} & Pick<RemovalPanelProps, "subject" | "summary" | "nothingToRemove">) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Each opening starts with no reason and no error.
  useEffect(() => {
    if (!open) return;
    setReason("");
    setError(null);
  }, [open]);

  async function confirm() {
    if (saving.current || panel.nothingToRemove) return;
    if (!reason.trim()) {
      setError(BLANK_REASON_MESSAGE);
      textareaRef.current?.focus();
      return;
    }
    saving.current = true;
    setPending(true);
    setError(null);
    const outcome = await onConfirm(reason);
    saving.current = false;
    setPending(false);
    if (!outcome.ok) {
      setError(outcome.message);
      textareaRef.current?.focus();
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={title} busy={pending}>
      <RemovalPanel
        {...panel}
        reason={reason}
        onReasonChange={setReason}
        error={error}
        pending={pending}
        onConfirm={() => void confirm()}
        onCancel={onClose}
        textareaRef={textareaRef}
      />
    </Dialog>
  );
}
