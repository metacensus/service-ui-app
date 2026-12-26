import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnalysisMeasure_Kind, AnalysisSpec_Part, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { Choice, Notice, useToast } from "@metacensus/library-ui";
import { changeOf, type SectionProps } from "../shell/section";
import { countsChange } from "../spec/counts";
import { MEASURES, measureChange } from "../spec/measure";
import { isComplete, type SpecContent, type SpecPatch } from "../spec/model";
import { PART_NAMES } from "../spec/parts";
import { writeFailure } from "../spec/write";
import { CountsPicker, countsText } from "./CountsPicker";
import AddFilter, { FilterPanel, PANEL_WIDTH } from "./FilterPanel";
import { selectionChange } from "./drops";
import { LabelledValue } from "./LabelledValue";
import { CLAUSES, filterText, panelChange, plainOf, refusedAlert, refusedOf, slotFilter, takenBy, unreadOf, VALUES, type Slot } from "./model";
import { useRunData } from "./useRunData";

const valuesText = (selection: AnalysisSelection | undefined) => VALUES[selection?.includeDerived ? "derived" : "reported"];

const MEASURE = PART_NAMES[AnalysisSpec_Part.Measure];
const COUNTS = PART_NAMES[AnalysisSpec_Part.Counts];
const VALUES_LABEL = PART_NAMES[AnalysisSpec_Part.Derived];

const Group = ({ name, status, children }: { name: string; status?: string; children: ReactNode }) => {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-name`} aria-describedby={status ? `${id}-status` : undefined} className="min-w-0">
      <h3 className="mb-1 text-xs font-semibold text-muted-foreground">
        <span id={`${id}-name`}>{name}</span>
        {status && (
          <>
            {" · "}
            <span id={`${id}-status`}>{status}</span>
          </>
        )}
      </h3>
      <div className="flex min-w-0 flex-wrap items-start gap-2">{children}</div>
    </div>
  );
};

/** What a chip says of a clause or filter the analysis cannot read with the question. */
const UNREAD_CHIP = "Can't be read with this question";

/** A chip with one line beneath it when its field cannot be read, beside where a proposal's `was` sits. */
const Cautioned = ({ caution, children }: { caution: boolean; children: ReactNode }) =>
  caution ? (
    <div className="flex min-w-0 flex-col gap-1">
      {children}
      <span className="text-xs text-(--mc-tone-caution-ink)">{UNREAD_CHIP}</span>
    </div>
  ) : (
    children
  );

/** The id of Your data's Counts control, which Run's Go to Counts focuses. */
export const COUNTS_CONTROL = "wb-counts";

/** The member's half of the plan, in three labelled groups. Each clause and filter is a labelled value that opens its filter panel, which edits its field and values in place. A control a proposal changes shows the proposed state, and what it was; at rest, `marks` dots what the live proposal touches and flashes what an Apply wrote. */
const YourData = ({ topicId, view, spec, proposed, marks }: SectionProps) => {
  const selection = view.content.selection;
  const was = spec.latest && spec.latest.selection;
  const { data, error } = useRunData(topicId, selection);
  const [failure, setFailure] = useState<string>();
  const [note, setNote] = useState<string>();
  /** The last measure chosen and not yet saved: the control shows it until the last measure write settles. */
  const [pendingMeasure, setPendingMeasure] = useState<AnalysisMeasure_Kind>();
  const measuring = useRef(0);
  const toast = useToast();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** The section's one write: `change` is worked out from what the write before it left, never from a previewed proposal,
   *  and its note shows unless the write meets a newer revision. Its failure shows in the section, or, once the section
   *  has unmounted, as a toast wherever the member is. */
  const edit = (change: (content: SpecContent) => { patch: SpecPatch; note?: string }) => {
    setFailure(undefined);
    setNote(undefined);
    let told: string | undefined;
    return spec
      .write((content) => {
        const { patch, note } = change(content);
        told = note;
        return patch;
      })
      .then((outcome) => {
        if (outcome.kind !== "stale") setNote(told);
      })
      .catch((cause: unknown) => {
        const text = writeFailure(cause);
        if (mounted.current) setFailure(text);
        else toast.show({ title: "Your data", body: text, tone: "problem" });
      });
  };
  const select = (change: (selection: AnalysisSelection) => Partial<AnalysisSelection>) =>
    void edit((content) => selectionChange(content, data, content.selection ? change(content.selection) : {}));
  /** What a panel's Done writes: the clause or filter it changed, over what the spec holds now. */
  const commit = (slot: Slot) => (opened: AnalysisFilter | undefined, working: AnalysisFilter) =>
    select((saved) => {
      if (slot.kind === "clause") {
        const next = panelChange(slotFilter(saved, slot), opened, working, takenBy(saved, slot));
        return next ? { [slot.clause]: next } : {};
      }
      const next = panelChange(slotFilter(saved, slot), opened, working, takenBy(saved, slot));
      if (!next) return {};
      return { filters: slot.kind === "add" ? [...saved.filters, next] : saved.filters.map((filter) => (filter.field === slot.field ? next : filter)) };
    });
  const setMeasure = (measure: AnalysisMeasure_Kind) => {
    setPendingMeasure(measure);
    measuring.current++;
    void edit((content) => measureChange(content, measure)).finally(() => {
      if (--measuring.current === 0) setPendingMeasure(undefined);
    });
  };
  const filters = selection?.filters ?? [];
  const unread = data ? unreadOf(data, selection) : new Set<string>();
  // If `data` goes undefined while a panel is open, the panel is swapped for this line and unmounts, dropping what was ticked.
  const panel = (slot: Slot, title: string, onRemove?: () => void) => (close: () => void) =>
    data ? (
      <FilterPanel data={data} selection={selection} slot={slot} title={title} includeDerived={includeDerived} onCommit={commit(slot)} onRemove={onRemove} close={close} />
    ) : (
      <p className="p-2 text-sm">The data set's fields are not loaded.</p>
    );
  const includeDerived = selection?.includeDerived ?? false;
  const mark = (part: AnalysisSpec_Part, key: string | undefined, before: string) =>
    changeOf(proposed, part, key) ? { was: before } : undefined;
  const rest = (part: AnalysisSpec_Part, key = "") => ({
    pending: Boolean(changeOf(marks?.pending, part, key)),
    applied: Boolean(changeOf(marks?.applied, part, key)),
  });
  const refusals = [...CLAUSES.map(([key, label]) => ({ label, filter: selection?.[key] })), ...filters.map((filter) => ({ label: plainOf(data, filter.field), filter }))].flatMap(
    ({ label, filter }) => {
      const refused = filter ? refusedOf(data, filter) : [];
      return refused.length > 0 ? [{ label, refused }] : [];
    },
  );

  return (
    <section aria-label="Your data" className="flex min-w-0 flex-col gap-3">
      {failure && <Notice tone="problem">{failure}</Notice>}
      {refusals.length > 0 && <Notice tone="problem">{refusedAlert(refusals)}</Notice>}
      {note && <Notice tone="info">{note}</Notice>}
      {Boolean(error) && <Notice tone="problem">The data set's values could not be read, so counts and new filters are not shown.</Notice>}
      <div className="flex flex-col gap-3">
        <Group name="The question" status={isComplete(view.content) ? "ready" : "all four needed to run"}>
          {CLAUSES.map((clause) => {
            const [key, label, part] = clause;
            const filter = selection?.[key];
            return (
              <Cautioned key={key} caution={filter !== undefined && unread.has(filter.field)}>
                <LabelledValue label={label} value={filterText(data, filter)} proposed={mark(part, "", filterText(data, was?.[key]))} className={PANEL_WIDTH} {...rest(part)}>
                  {panel({ kind: "clause", clause: key }, label)}
                </LabelledValue>
              </Cautioned>
            );
          })}
          <LabelledValue
            label={MEASURE}
            value={MEASURES[selection?.measure ?? AnalysisMeasure_Kind.Unspecified]}
            proposed={mark(AnalysisSpec_Part.Measure, "", MEASURES[was?.measure ?? AnalysisMeasure_Kind.Unspecified])}
            {...rest(AnalysisSpec_Part.Measure)}
          >
            <div className="p-2">
              <Choice
                label={MEASURE}
                name="measure"
                value={pendingMeasure ?? selection?.measure ?? null}
                onChange={setMeasure}
                options={[AnalysisMeasure_Kind.OddsRatio, AnalysisMeasure_Kind.RiskRatio].map((kind) => ({
                  value: kind,
                  label: MEASURES[kind],
                }))}
              />
            </div>
          </LabelledValue>
        </Group>
        <Group name="Filters" status="optional">
          {filters.length === 0 && !data && <p className="text-sm">No filters</p>}
          {filters.map((filter) => (
            <Cautioned key={filter.field} caution={unread.has(filter.field)}>
              <LabelledValue
                label={plainOf(data, filter.field)}
                value={filterText(data, filter)}
                proposed={mark(
                  AnalysisSpec_Part.Filter,
                  filter.field,
                  filterText(data, was?.filters.find((before) => before.field === filter.field)),
                )}
                className={PANEL_WIDTH}
                {...rest(AnalysisSpec_Part.Filter, filter.field)}
              >
                {panel({ kind: "filter", field: filter.field }, plainOf(data, filter.field), () =>
                  select((saved) => ({ filters: saved.filters.filter((other) => other.field !== filter.field) })),
                )}
              </LabelledValue>
            </Cautioned>
          ))}
          {data && <AddFilter data={data} selection={selection} includeDerived={includeDerived} onCommit={commit({ kind: "add" })} />}
        </Group>
        <Group name="Reading">
          <LabelledValue
            id={COUNTS_CONTROL}
            label={COUNTS}
            value={countsText(selection?.counts)}
            proposed={mark(AnalysisSpec_Part.Counts, "", countsText(was?.counts))}
            {...rest(AnalysisSpec_Part.Counts)}
          >
            {data ? (
              <CountsPicker
                data={data}
                counts={selection?.counts}
                comparability={view.content.comparability}
                topicId={topicId}
                onSave={(counts, removed) => edit((content) => ({ patch: countsChange(content, counts, removed) }))}
              />
            ) : (
              <p className="p-2 text-sm">The data set's fields are not loaded.</p>
            )}
          </LabelledValue>
          <LabelledValue label={VALUES_LABEL} value={valuesText(selection)} proposed={mark(AnalysisSpec_Part.Derived, "", valuesText(was))} {...rest(AnalysisSpec_Part.Derived)}>
            <div className="p-2">
              <Choice
                label={VALUES_LABEL}
                name="values"
                value={selection?.includeDerived ? "derived" : "reported"}
                onChange={(chosen) => select(() => ({ includeDerived: chosen === "derived" }))}
                options={(Object.keys(VALUES) as (keyof typeof VALUES)[]).map((value) => ({ value, label: VALUES[value] }))}
              />
            </div>
          </LabelledValue>
        </Group>
      </div>
    </section>
  );
};

export default YourData;
