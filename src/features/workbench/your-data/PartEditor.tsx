import type { KeyboardEvent } from "react";
import { AnalysisMeasure_Kind, type AnalysisComparability, type AnalysisCounts, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { Button, Choice } from "@metacensus/library-ui";
import { MEASURES } from "../spec/measure";
import { CountsPicker } from "./CountsPicker";
import { FilterPanel } from "./FilterPanel";
import { TallyPicker } from "./TallyPicker";
import { VALUES, type Chosen, type RunData, type Slot } from "./model";

const NOT_CHOSEN = "Choose a part to see and change its values.";

export type PartEditorProps = {
  chosen: Chosen | undefined;
  /** The chosen part's name. */
  title: string;
  data: RunData | undefined;
  selection: AnalysisSelection | undefined;
  /** The filter the editor opened on, and as it is ticked now. */
  draft: { opened: AnalysisFilter | undefined; working: AnalysisFilter | undefined };
  onWorking: (working: AnalysisFilter | undefined) => void;
  /** Done on a filter writes once, and closes the editor. */
  onDone: () => void;
  onRemove?: () => void;
  /** Escape, and Close: the editor closes and nothing is written. */
  onDiscard: () => void;
  measure: { value: AnalysisMeasure_Kind | null; onChange: (measure: AnalysisMeasure_Kind) => void };
  counts: { comparability: AnalysisComparability | undefined; topicId: string; onSave: (counts: AnalysisCounts | undefined, removed: string[]) => Promise<void> };
  values: { value: keyof typeof VALUES; onChange: (value: keyof typeof VALUES) => void };
  /** Writes the selection's tally at once; "" is none. */
  onTally: (tally: string) => void;
};

const NOT_LOADED = <p className="text-sm">The data set's fields are not loaded.</p>;

/** The editor of the chosen part, beside the list of parts at `lg` and below it under that. A filter's edits wait for Done; the measure, the values and the tally write as they change, and the counts with Save counts. */
export const PartEditor = ({ chosen, title, data, selection, draft, onWorking, onDone, onRemove, onDiscard, measure, counts, values, onTally }: PartEditorProps) => {
  if (!chosen) return <p className="text-sm">{NOT_CHOSEN}</p>;
  const escape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.stopPropagation();
      onDiscard();
    }
  };
  const slot: Slot | undefined = chosen.kind === "clause" || chosen.kind === "filter" || chosen.kind === "add" ? chosen : undefined;
  return (
    <div role="presentation" className="contents" onKeyDown={escape}>
      <section aria-label={chosen.kind === "add" ? title : `Edit ${title}`} tabIndex={-1} className="flex min-w-0 outline-none flex-col gap-3 rounded border border-(--mc-hairline) p-3">
        {slot ? (
          data ? (
            <FilterPanel
              data={data}
              selection={selection}
              slot={slot}
              title={title}
              includeDerived={selection?.includeDerived ?? false}
              opened={draft.opened}
              working={draft.working}
              onWorking={onWorking}
              onDone={onDone}
              onRemove={onRemove}
              onTally={onTally}
            />
          ) : (
            NOT_LOADED
          )
        ) : (
          <>
            <h2 className="text-sm font-semibold">{title}</h2>
            {chosen.kind === "measure" && (
              <Choice
                label={title}
                name="measure"
                value={measure.value}
                onChange={measure.onChange}
                options={[AnalysisMeasure_Kind.OddsRatio, AnalysisMeasure_Kind.RiskRatio].map((kind) => ({ value: kind, label: MEASURES[kind] }))}
              />
            )}
            {chosen.kind === "counts" &&
              (data ? (
                <CountsPicker data={data} counts={selection?.counts} comparability={counts.comparability} topicId={counts.topicId} onSave={counts.onSave} />
              ) : (
                NOT_LOADED
              ))}
            {chosen.kind === "tally" &&
              (data ? (
                <>
                  {data.countFields.length === 0 && <p className="text-sm">The data set has no number field to total.</p>}
                  <TallyPicker data={data} tally={selection?.tally ?? ""} onChange={onTally} />
                </>
              ) : (
                NOT_LOADED
              ))}
            {chosen.kind === "values" && (
              <Choice
                label={title}
                name="values"
                value={values.value}
                onChange={values.onChange}
                options={(Object.keys(VALUES) as (keyof typeof VALUES)[]).map((value) => ({ value, label: VALUES[value] }))}
              />
            )}
            <div className="flex justify-end">
              <Button variant="text" onClick={onDiscard}>
                Close
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
