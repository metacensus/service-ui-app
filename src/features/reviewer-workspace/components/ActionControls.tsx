"use client";

import {
  Button,
  Field,
  FieldError,
  Input,
  Label,
  StatusChip,
  Textarea,
} from "@metacensus/library-ui";
import type { Value } from "@metacensus/library-api";
import { useEffect, useId, useRef, useState } from "react";
import type { JudgmentDecision } from "@/features/extraction";
import { parseCorrectionValue } from "../model/correctionValue";
import { decisionRefusal } from "../model/reviewTaskPage";
import { stateTone, type RowReviewState } from "../model/rowStatus";

type ActionControlsProps = {
  itemKey: string;
  /** The member's own latest decision on the item. */
  state: RowReviewState;
  /** False until the signed-in member's id is known. */
  ready: boolean;
  /** The cell a correction replaces; Correct is offered only with one. */
  cell: Value | null;
  onDecide: (decision: JudgmentDecision) => Promise<unknown>;
};

type Open = "corrected" | "rejected" | null;
type Act = Exclude<Open, null> | "confirmed";

const firstField = (form: HTMLFormElement | null) =>
  form?.querySelector<HTMLElement>("input, textarea");

// Confirm records at once; Correct and Reject open the field their record needs. The
// member's latest decision is always shown, so deciding again is explicit.
const ActionControls = ({ itemKey, state, ready, cell, onDecide }: ActionControlsProps) => {
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctedValue, setCorrectedValue] = useState("");
  const [note, setNote] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const formId = useId();

  const disabled = !ready || busy;
  const shown = open === "corrected" && !cell ? null : open;
  const reason = note.trim();

  // The opened field takes focus, the first one a person types in.
  useEffect(() => {
    if (shown) firstField(formRef.current)?.focus();
  }, [shown]);

  // Where focus goes once the buttons are enabled again: a button, or the open form's refused field.
  const [refocus, setRefocus] = useState<Act | "field" | null>(null);
  useEffect(() => {
    if (!refocus || busy) return;
    const target =
      refocus === "field"
        ? firstField(formRef.current)
        : rowRef.current?.querySelector<HTMLElement>(`[data-act="${refocus}"]`);
    target?.focus();
    setRefocus(null);
  }, [refocus, busy]);

  // `back` is the button a closed form hands focus to; a decision that leaves the task has none.
  const close = (back: Open = shown) => {
    setRefocus(back);
    setOpen(null);
    setError(null);
  };

  const toggle = (act: Exclude<Open, null>) => {
    if (shown === act) return close();
    setOpen(act);
    setError(null);
  };

  const run = async (decision: JudgmentDecision, back: Open) => {
    setBusy(true);
    setError(null);
    try {
      await onDecide(decision);
      close(back);
      setCorrectedValue("");
      setNote("");
    } catch (cause) {
      setError(decisionRefusal(cause));
      setRefocus(decision.act === "confirmed" ? "confirmed" : "field");
    } finally {
      setBusy(false);
    }
  };

  const complete =
    shown === "corrected" ? correctedValue.trim() !== "" : shown === "rejected" && reason !== "";
  const submit = () => {
    if (!complete || disabled) return;
    if (shown === "rejected") return void run({ itemKey, act: "rejected", note: reason }, shown);
    if (shown === "corrected" && cell) {
      const parsed = parseCorrectionValue(correctedValue, cell);
      if (!parsed.ok) return setError(parsed.error);
      void run({ itemKey, act: "corrected", corrected: parsed.value, note: reason || undefined }, shown);
    }
  };

  // Enter in a note submits it; Shift+Enter breaks the line.
  const enterSubmits = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {state !== "open" && (
        <p className="flex items-center gap-2 text-sm">
          Your latest decision <StatusChip tone={stateTone(state)}>{state}</StatusChip>
        </p>
      )}
      <div
        ref={rowRef}
        role="group"
        aria-label="Decision"
        className="grid auto-cols-fr grid-flow-col items-center gap-2 sm:flex sm:flex-wrap sm:gap-3"
      >
        <Button
          type="button"
          variant="primary"
          data-act="confirmed"
          disabled={disabled}
          onClick={() => {
            // A refusal of Confirm shows under the row, not in a form it left open.
            setOpen(null);
            void run({ itemKey, act: "confirmed" }, null);
          }}
        >
          Confirm
        </Button>
        {cell && (
          <Button
            type="button"
            variant="secondary"
            data-act="corrected"
            disabled={disabled}
            aria-expanded={shown === "corrected"}
            aria-controls={formId}
            onClick={() => toggle("corrected")}
          >
            Correct
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          data-act="rejected"
          disabled={disabled}
          aria-expanded={shown === "rejected"}
          aria-controls={formId}
          onClick={() => toggle("rejected")}
        >
          Reject
        </Button>
        {!ready && <span className="text-sm">Deciding opens once your account is loaded.</span>}
      </div>
      {shown && (
        <form
          id={formId}
          ref={formRef}
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {shown === "corrected" && (
            <Field error={error}>
              <Label>Corrected value</Label>
              <Input
                value={correctedValue}
                onChange={(e) => setCorrectedValue(e.target.value)}
                placeholder="The value the source supports"
              />
            </Field>
          )}
          <Field error={shown === "rejected" ? error : null}>
            <Label>{shown === "rejected" ? "Why is it wrong?" : "Note (optional)"}</Label>
            <Textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={enterSubmits}
              placeholder={
                shown === "rejected"
                  ? "What a later reviewer should look at"
                  : "Why the extracted value was wrong"
              }
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={disabled || !complete}>
              {shown === "corrected" ? "Save correction" : "Save rejection"}
            </Button>
            <Button type="button" variant="text" disabled={busy} onClick={() => close()}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && !shown && <FieldError>{error}</FieldError>}
    </div>
  );
};

export default ActionControls;
