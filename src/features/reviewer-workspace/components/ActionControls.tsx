"use client";

import {
  Button,
  Field,
  FieldError,
  Input,
  Label,
  Choice,
  StatusChip,
  Textarea,
} from "@metacensus/library-ui";
import type { Value } from "@metacensus/library-api";
import { useState } from "react";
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

type Decision = JudgmentDecision["act"];

// Confirm, correct or reject the task's item: each records one judgment. The
// member's latest decision is always shown, so deciding again is explicit.
const ActionControls = ({ itemKey, state, ready, cell, onDecide }: ActionControlsProps) => {
  const [picked, setPicked] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctedValue, setCorrectedValue] = useState("");
  const [note, setNote] = useState("");

  const disabled = !ready || busy;
  const choice = picked === "corrected" && !cell ? null : picked;
  const reason = note.trim();

  const run = async (decision: JudgmentDecision) => {
    setBusy(true);
    setError(null);
    try {
      await onDecide(decision);
      setPicked(null);
      setCorrectedValue("");
      setNote("");
    } catch (cause) {
      setError(decisionRefusal(cause));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (choice === "confirmed") return void run({ itemKey, act: "confirmed" });
    if (choice === "rejected" && reason) return void run({ itemKey, act: "rejected", note: reason });
    if (choice === "corrected" && cell) {
      const parsed = parseCorrectionValue(correctedValue, cell);
      if (!parsed.ok) return setError(parsed.error);
      void run({ itemKey, act: "corrected", corrected: parsed.value, note: reason || undefined });
    }
  };

  const complete =
    choice === "confirmed" ||
    (choice === "corrected" && correctedValue.trim() !== "") ||
    (choice === "rejected" && reason !== "");
  const submitLabel =
    choice === "corrected"
      ? "Save correction"
      : choice === "rejected"
        ? "Reject"
        : choice === "confirmed"
          ? "Confirm"
          : "Decide";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {state !== "open" && (
        <p className="flex items-center gap-2 text-sm">
          Your latest decision <StatusChip tone={stateTone(state)}>{state}</StatusChip>
        </p>
      )}
      <Choice
        label="Decision"
        name="decision"
        disabled={disabled}
        value={choice}
        onChange={(value) => {
          setPicked(value);
          setError(null);
        }}
        options={[
          { value: "confirmed" as const, label: "Confirm" },
          ...(cell ? [{ value: "corrected" as const, label: "Correct" }] : []),
          { value: "rejected" as const, label: "Reject" },
        ]}
      />
      {choice === "corrected" && (
        <Field error={error}>
          <Label>Corrected value</Label>
          <Input
            value={correctedValue}
            onChange={(e) => setCorrectedValue(e.target.value)}
            placeholder="The value the source supports"
          />
        </Field>
      )}
      {(choice === "corrected" || choice === "rejected") && (
        <Field>
          <Label>{choice === "rejected" ? "Why is it wrong?" : "Note (optional)"}</Label>
          <Textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              choice === "rejected"
                ? "What a later reviewer should look at"
                : "Why the extracted value was wrong"
            }
          />
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={disabled || !complete}>
          {submitLabel}
        </Button>
        {choice !== null && (
          <Button type="button" variant="text" onClick={() => setPicked(null)}>
            Cancel
          </Button>
        )}
        {!ready && (
          <span className="text-sm">Deciding opens once your account is loaded.</span>
        )}
      </div>
      {error && choice !== "corrected" && <FieldError>{error}</FieldError>}
    </form>
  );
};

export default ActionControls;
