import type { MethodologyCriterion, MethodologyOption } from "@metacensus/library-api";
import { Field, Label, RadioGroup, Textarea } from "@metacensus/library-ui";
import { useCallback, useEffect, useRef, type ComponentProps } from "react";
import { asksReason, needsReason, type Draft } from "../model/review";

/** A scale's options as a choice's: a not-applicable option is one more choice, never a blank. */
export const choicesFrom = (options: readonly MethodologyOption[]) =>
  options.map(({ value, label, definition }) => ({
    value,
    label,
    description: definition,
  })) satisfies ComponentProps<typeof RadioGroup>["options"];

/** How long a reason sits unchanged before it saves. */
export const REASON_IDLE_MS = 800;

/** A criterion's reason, where the methodology asks one: each keystroke changes
 *  the walk, and the change saves once typing pauses, on leaving the field, on
 *  leaving the page and when the field goes. It is required only where a
 *  submission needs it. */
export function ReasonField({
  id,
  criterion,
  asks,
  required,
  value,
  disabled,
  onChange,
}: {
  id: string;
  /** The criterion's label, which the field names. */
  criterion: string;
  /** The methodology asks a reason. */
  asks: boolean;
  /** A submission needs it. */
  required: boolean;
  value: string;
  disabled?: boolean;
  onChange: (reason: string, save: boolean) => void;
}) {
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const reason = unsaved.current;
    unsaved.current = null;
    if (reason !== null) latest.current(reason, true);
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);
  if (!asks) return null;
  return (
    <Field>
      <Label htmlFor={id}>{`Reason for \u00ab${criterion}\u00bb${required ? "" : " (optional)"}`}</Label>
      <Textarea
        id={id}
        required={required}
        disabled={disabled}
        value={value}
        onChange={(event) => {
          unsaved.current = event.target.value;
          onChange(event.target.value, false);
          clearTimeout(timer.current);
          timer.current = setTimeout(flush, REASON_IDLE_MS);
        }}
        onBlur={flush}
      />
    </Field>
  );
}

/** One criterion answered: its options, its reason where the methodology asks
 *  one, and its guidance on demand. A choice saves at once. */
export function CriterionAnswer({
  name,
  criterion,
  options,
  draft,
  disabled,
  onChange,
}: {
  /** Unique on the page: names the radios and ids the reason. */
  name: string;
  criterion: MethodologyCriterion;
  options: readonly MethodologyOption[];
  draft: Draft;
  disabled?: boolean;
  onChange: (change: Partial<Draft>, save: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {criterion.guidance && (
        <details className="text-sm">
          <summary>How to answer it</summary>
          <p>{criterion.guidance}</p>
        </details>
      )}
      <RadioGroup
        label={`${criterion.prompt}${criterion.required ? "" : " (optional)"}`}
        name={name}
        options={choicesFrom(options)}
        value={draft.value || null}
        disabled={disabled}
        onChange={(value) => onChange({ value }, true)}
      />
      <ReasonField
        id={`${name}:reason`}
        criterion={criterion.label}
        asks={asksReason(criterion)}
        required={needsReason(criterion, criterion.required, draft.value)}
        value={draft.reason}
        disabled={disabled}
        onChange={(reason, save) => onChange({ reason }, save)}
      />
    </div>
  );
}
