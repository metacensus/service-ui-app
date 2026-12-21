import { useRef, useState } from "react";
import type { AnalysisComparability, AnalysisCounts } from "@metacensus/library-api";
import { Field, Label, Notice, Select, counted } from "@metacensus/library-ui";
import { PaperLink } from "@/features/papers";
import { countsMisfits, type MisfitReason } from "../spec/counts";
import type { RunData } from "./model";

const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

const reasonText = (reason: MisfitReason) => {
  switch (reason.kind) {
    case "missing":
      return reason.rows === "both"
        ? `the rows it compares have no ${reason.field} field. They hold ${listed(reason.held)}.`
        : `one of the rows it compares has no ${reason.field} field. It holds ${listed(reason.held)}.`;
    case "notCount":
      return `${reason.rows === "both" ? "the rows it compares hold" : "one of the rows it compares holds"} ${reason.field}, but not as a count.`;
    case "oneRow":
      return "it names one row, and counts are read from two, one for each group.";
    case "twoRows":
      return "it names a row for each group, and without counts it names one row.";
  }
};

const same = (a: Partial<AnalysisCounts> | undefined, b: Partial<AnalysisCounts> | undefined) => a?.events === b?.events && a?.total === b?.total;

/** The two fields a pooled-from-counts selection reads off each arm row. The picks are a draft, from the saved pair
 *  or else the frame's default, and Save counts writes both in one revision. A draft, or No counts, that studies the
 *  spec names cannot be read with is not saved: the alert names each, and offers to remove them in the same save. */
export const CountsPicker = ({
  data,
  counts,
  comparability,
  topicId,
  onSave,
}: {
  data: RunData;
  counts: AnalysisCounts | undefined;
  comparability: AnalysisComparability | undefined;
  topicId: string;
  onSave: (counts: AnalysisCounts | undefined, removed: string[]) => Promise<void>;
}) => {
  const [saved, setSaved] = useState(counts);
  const [draft, setDraft] = useState<Partial<AnalysisCounts>>(counts ?? data.defaultCounts ?? {});
  /** No counts was pressed, and studies stand in its way. */
  const [clearing, setClearing] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  if (!same(saved, counts)) {
    setSaved(counts);
    setDraft(counts ?? data.defaultCounts ?? {});
    setClearing(false);
  }
  const complete = draft.events && draft.total ? { events: draft.events, total: draft.total } : undefined;
  const changed = complete !== undefined && !same(complete, counts);
  const misfits = clearing ? countsMisfits(data, comparability, undefined) : changed ? countsMisfits(data, comparability, complete) : [];
  const save = (next: AnalysisCounts | undefined, removed: string[]) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    void onSave(next, removed).finally(() => {
      inFlight.current = false;
      setSaving(false);
    });
  };
  const clear = () => {
    if (countsMisfits(data, comparability, undefined).length > 0) setClearing(true);
    else save(undefined, []);
  };
  const pick = (key: keyof AnalysisCounts, label: string) => (
    <Field>
      <Label htmlFor={`counts-${key}`}>{label}</Label>
      <Select
        id={`counts-${key}`}
        value={draft[key] ?? ""}
        onChange={(event) => {
          setClearing(false);
          const value = event.target.value;
          setDraft((before) => ({ ...before, [key]: value }));
        }}
      >
        {!draft[key] && <option value="" disabled>Choose a field</option>}
        {data.countFields.map((field) => (
          <option key={field} value={field}>
            {field}
          </option>
        ))}
      </Select>
    </Field>
  );
  const studies = counted(misfits.length, "study", "studies");
  return (
    <div className="flex flex-col gap-2 p-2">
      {pick("events", "Events")}
      {pick("total", "Total")}
      <button type="button" className="self-start text-sm underline" disabled={!changed || misfits.length > 0 || saving} onClick={() => save(complete, [])}>
        Save counts
      </button>
      {counts && (
        <button type="button" className="self-start text-sm underline" disabled={saving} onClick={clear}>
          No counts
        </button>
      )}
      {misfits.length > 0 && (
        <Notice tone="alert" role="alert">
          <p>
            {studies} can't be read {clearing ? "without counts" : "with these counts"}:
          </p>
          <ul className="list-disc pl-4">
            {misfits.map((misfit) => (
              <li key={misfit.paperId}>
                <PaperLink topicId={topicId} paperId={misfit.paperId} />
                {misfit.leftOut && " (left out)"}: {reasonText(misfit.reason)}
              </li>
            ))}
          </ul>
          <p>
            {misfits.every((misfit) => misfit.reason.kind === "oneRow" || misfit.reason.kind === "twoRows")
              ? "Remove these studies from the spec, or ask the agent to choose their rows again."
              : "Choose fields these rows hold, or remove these studies from the spec. A study left out still counts."}{" "}
            The agent can propose a removed study again. Counts stay {counts ? countsText(counts) : "not set"} until you do.
          </p>
          <button
            type="button"
            className="self-start text-sm underline"
            disabled={saving}
            onClick={() => save(clearing ? undefined : complete, misfits.map((misfit) => misfit.paperId))}
          >
            Remove {studies} and {clearing ? "clear" : "save"} counts
          </button>
        </Notice>
      )}
    </div>
  );
};

export const countsText = (counts: AnalysisCounts | undefined) => (counts ? `${counts.events} of ${counts.total}` : "Not set");
