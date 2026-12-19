import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AnalysisMeasure_Kind,
  AnalysisSpec_Part,
  type AnalysisCounts,
  type AnalysisFilter,
  type AnalysisSelection,
} from "@metacensus/library-api";
import { Checkbox, Notice, RadioGroup } from "@metacensus/library-ui";
import { papersQuery } from "@/features/papers";
import { changeOf, Section, type SectionProps } from "../shell/section";
import { countsChange } from "../spec/counts";
import { MEASURES, measureChange } from "../spec/measure";
import { writeFailure } from "../spec/write";
import { CountsPicker, countsText } from "./CountsPicker";
import AddFilter, { FilterDialog } from "./AddFilter";
import { LabelledValue } from "./LabelledValue";
import {
  fieldOf,
  filterText,
  filtersOf,
  plural,
  readingOf,
  refusedAlert,
  refusedOf,
  refusedText,
  statsOf,
  toggledOffered,
  unlistedText,
  VALUES,
  type RunData,
} from "./model";
import { useRunData } from "./useRunData";

const valuesText = (selection: AnalysisSelection | undefined) => VALUES[selection?.includeDerived ? "derived" : "reported"];

type Clause = "outcome" | "exposure" | "comparator";
const CLAUSES: [Clause, string, AnalysisSpec_Part][] = [
  ["outcome", "Outcome", AnalysisSpec_Part.Outcome],
  ["exposure", "Exposure", AnalysisSpec_Part.Exposure],
  ["comparator", "Comparator", AnalysisSpec_Part.Comparator],
];

/** The exposure's pair is the comparator, and the comparator's the exposure. */
const pairOf = (selection: AnalysisSelection, clause: Clause) =>
  clause === "exposure" ? selection.comparator : clause === "comparator" ? selection.exposure : undefined;

/** The values the pair keeps of `field`: under counts the contract lets the arms share a field, with no value in both. */
export const heldBy = (selection: AnalysisSelection | undefined, clause: Clause, field: string) => {
  const pair = selection?.counts && pairOf(selection, clause);
  return pair && pair.field === field ? pair.values : [];
};

type Edit = (patch: Partial<AnalysisSelection>) => void;

/** The values of a filter's field, each ticked where the filter keeps it, with the rows that hold it: first any value
 *  the filter holds that the API refuses, named with its replacement, then the vocabulary's entries, then a line for
 *  the rows holding other ids. A change drops every refused value, and leaves at least one value ticked. Values the
 *  other arm `held` keeps are left out, unless this filter already keeps one. */
export const ValueList = ({ data, includeDerived, filter, held = [], onChange, onRemove }: {
  data: RunData | undefined;
  includeDerived: boolean;
  filter: AnalysisFilter;
  held?: string[];
  onChange: (values: string[]) => void;
  onRemove?: () => void;
}) => {
  const field = data && fieldOf(data, filter.field);
  const stats = field && data ? statsOf(data, field, includeDerived) : undefined;
  const refused = refusedOf(data, filter);
  const all = stats?.values ?? filter.values.map((id) => ({ id, label: id, rows: undefined, studies: 0 }));
  const values = [
    ...refused.map(({ id }) => ({ id, label: `${id} · not in the list` })),
    ...all
      .filter((value) => !held.includes(value.id) || filter.values.includes(value.id))
      .map((value) => ({ id: value.id, label: value.rows === undefined ? value.label : `${value.label} · ${plural(value.rows, "row", "rows")}` })),
  ];
  return (
    <div className="flex flex-col gap-2 p-2">
      <ul aria-label={`${filter.field} values`} className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {values.map((value) => (
          <li key={value.id}>
            <Checkbox
              label={value.label}
              checked={filter.values.includes(value.id)}
              disabled={toggledOffered(data, filter, value.id).length === 0}
              onChange={() => onChange(toggledOffered(data, filter, value.id))}
            />
          </li>
        ))}
      </ul>
      {stats && stats.unlisted.rows > 0 && <p className="text-sm">{unlistedText(stats.unlisted)}</p>}
      {refused.map((value) => (
        <p key={value.id} className="text-sm">
          {refusedText(value)}
        </p>
      ))}
      {onRemove && (
        <button type="button" className="self-start text-sm underline" onClick={onRemove}>
          Remove filter
        </button>
      )}
    </div>
  );
};

/** The id of Your data's Counts control, which Run's Go to Counts focuses. */
export const COUNTS_CONTROL = "wb-counts";

/** The member's half of the plan: the run and the rows its selection keeps,
 *  each clause a labelled value that opens the field's values. A clause not
 *  yet set opens a field step first. A control a proposal changes shows the
 *  proposed state, and what it was; at rest, `marks` dots what the live
 *  proposal touches and flashes what an Apply wrote. */
const YourData = ({ topicId, view, spec, proposed, marks }: SectionProps) => {
  const selection = view.content.selection;
  const was = spec.latest && spec.latest.selection;
  const { data, error } = useRunData(topicId, selection);
  const [failure, setFailure] = useState<string>();
  const [note, setNote] = useState<string>();
  /** The measure chosen and not yet saved: the control shows it, and holds still until the write returns. */
  const [pendingMeasure, setPendingMeasure] = useState<AnalysisMeasure_Kind>();
  // A change made while one saves is ignored; the group is made anew so the browser's own check of the radio clicked does not stay.
  const [ignored, setIgnored] = useState(0);
  const [choosing, setChoosing] = useState<(typeof CLAUSES)[number]>();
  const edit: Edit = (patch) => {
    setFailure(undefined);
    setNote(undefined);
    spec.write({ selection: patch }).catch((cause: unknown) => setFailure(writeFailure(cause)));
  };
  /** A new measure also sets the measure of the plan's `effect_sizes` steps, worked out from what the write before it left,
   *  and the note says so, and names any step it leaves. The note is the one the write was made with. */
  const setMeasure = (measure: AnalysisMeasure_Kind) => {
    setFailure(undefined);
    setNote(undefined);
    let told = "";
    setPendingMeasure(measure);
    spec
      .write((content) => {
        const change = measureChange(content, measure);
        told = change.note;
        return change.patch;
      })
      .then((outcome) => outcome.kind !== "stale" && setNote(told))
      .catch((cause: unknown) => setFailure(writeFailure(cause)))
      .finally(() => setPendingMeasure(undefined));
  };
  const setCounts = (counts: AnalysisCounts | undefined, removed: string[]) => {
    setFailure(undefined);
    setNote(undefined);
    return spec
      .write((content) => countsChange(content, counts, removed))
      .then(() => undefined)
      .catch((cause: unknown) => setFailure(writeFailure(cause)));
  };
  const papers = useQuery({ ...papersQuery(topicId), enabled: (view.content.comparability?.studies.length ?? 0) > 0 });
  const titles = new Map((papers.data ?? []).map((paper) => [paper.id, paper.publication.title]));
  const filters = selection?.filters ?? [];
  const includeDerived = selection?.includeDerived ?? false;
  const mark = (part: AnalysisSpec_Part, key: string | undefined, before: string) =>
    changeOf(proposed, part, key) ? { was: before } : undefined;
  const rest = (part: AnalysisSpec_Part, key = "") => ({
    pending: Boolean(changeOf(marks?.pending, part, key)),
    applied: Boolean(changeOf(marks?.applied, part, key)),
  });
  const refusals = [...CLAUSES.map(([key, label]) => ({ label, filter: selection?.[key] })), ...filters.map((filter) => ({ label: filter.field, filter }))].flatMap(
    ({ label, filter }) => {
      const refused = filter ? refusedOf(data, filter) : [];
      return refused.length > 0 ? [{ label, refused }] : [];
    },
  );
  const setFilter = (field: string, values: string[]) =>
    edit({ filters: filters.map((filter) => (filter.field === field ? { ...filter, values } : filter)) });

  return (
    <Section title="Your data">
      <p className="text-sm">Filters you set. Click a value to change it.</p>
      {failure && <Notice tone="alert">{failure}</Notice>}
      {refusals.length > 0 && <Notice tone="alert">{refusedAlert(refusals)}</Notice>}
      {note && <Notice tone="info">{note}</Notice>}
      {Boolean(error) && <Notice tone="alert">The data set's values could not be read, so counts and new filters are not shown.</Notice>}
      <div className="flex flex-wrap items-start gap-4">
        {CLAUSES.map((clause) => {
          const [key, label, part] = clause;
          const filter = selection?.[key];
          return (
            <LabelledValue key={key} label={label} value={filterText(data, filter)} proposed={mark(part, "", filterText(data, was?.[key]))} {...rest(part)}>
              {filter ? (
                <ValueList data={data} includeDerived={includeDerived} filter={filter} held={heldBy(selection, key, filter.field)} onChange={(values) => edit({ [key]: { ...filter, values } })} />
              ) : (
                <div className="p-2">
                  <button type="button" className="text-sm underline" disabled={!data} onClick={() => setChoosing(clause)}>
                    Choose a field
                  </button>
                </div>
              )}
            </LabelledValue>
          );
        })}
        <LabelledValue
          label="Measure"
          value={MEASURES[selection?.measure ?? AnalysisMeasure_Kind.Unspecified]}
          proposed={mark(AnalysisSpec_Part.Measure, "", MEASURES[was?.measure ?? AnalysisMeasure_Kind.Unspecified])}
          {...rest(AnalysisSpec_Part.Measure)}
        >
          {/* While it saves, the group is marked disabled and ignores a change, and stays enabled so that focus stays on it. */}
          <div className={pendingMeasure === undefined ? "p-2" : "p-2 opacity-60"} aria-disabled={pendingMeasure !== undefined}>
            <RadioGroup
              key={ignored}
              label="Measure"
              name="measure"
              value={pendingMeasure ?? selection?.measure ?? null}
              onChange={(measure) => (pendingMeasure === undefined ? setMeasure(measure) : setIgnored((n) => n + 1))}
              options={[AnalysisMeasure_Kind.OddsRatio, AnalysisMeasure_Kind.RiskRatio].map((kind) => ({
                value: kind,
                label: MEASURES[kind],
              }))}
            />
          </div>
        </LabelledValue>
        <LabelledValue
          id={COUNTS_CONTROL}
          label="Counts"
          value={countsText(selection?.counts)}
          proposed={mark(AnalysisSpec_Part.Counts, "", countsText(was?.counts))}
          {...rest(AnalysisSpec_Part.Counts)}
        >
          {data ? (
            <CountsPicker
              data={data}
              counts={selection?.counts}
              comparability={view.content.comparability}
              name={(paperId) => titles.get(paperId) ?? paperId}
              onSave={setCounts}
            />
          ) : (
            <p className="p-2 text-sm">The data set's fields are not loaded.</p>
          )}
        </LabelledValue>
        <LabelledValue label="Values" value={valuesText(selection)} proposed={mark(AnalysisSpec_Part.Derived, "", valuesText(was))} {...rest(AnalysisSpec_Part.Derived)}>
          <div className="p-2">
            <RadioGroup
              label="Values"
              name="values"
              value={selection?.includeDerived ? "derived" : "reported"}
              onChange={(chosen) => edit({ includeDerived: chosen === "derived" })}
              options={(Object.keys(VALUES) as (keyof typeof VALUES)[]).map((value) => ({ value, label: VALUES[value] }))}
            />
          </div>
        </LabelledValue>
        {filters.map((filter) => (
          <LabelledValue
            key={filter.field}
            label={filter.field}
            value={filterText(data, filter)}
            proposed={mark(
              AnalysisSpec_Part.Filter,
              filter.field,
              filterText(data, was?.filters.find((before) => before.field === filter.field)),
            )}
            {...rest(AnalysisSpec_Part.Filter, filter.field)}
          >
            <ValueList
              data={data}
              includeDerived={includeDerived}
              filter={filter}
              onChange={(values) => setFilter(filter.field, values)}
              onRemove={() => edit({ filters: filters.filter((other) => other.field !== filter.field) })}
            />
          </LabelledValue>
        ))}
        {data && (
          <>
            <AddFilter
              data={data}
              filters={filtersOf(selection)}
              includeDerived={includeDerived}
              counts={selection?.counts}
              arms={readingOf(selection).arms}
              onAdd={(filter) => edit({ filters: [...filters, filter] })}
            />
            <FilterDialog
              title={`Set ${choosing?.[1] ?? ""}`}
              submit={`Set ${choosing?.[1] ?? ""}`}
              open={choosing !== undefined}
              onClose={() => setChoosing(undefined)}
              data={data}
              filters={filtersOf(selection)}
              pairedWith={choosing && selection?.counts ? pairOf(selection, choosing[0]) : undefined}
              heldIn={(field) => (choosing ? heldBy(selection, choosing[0], field) : [])}
              includeDerived={includeDerived}
              counts={selection?.counts}
              arms={readingOf(selection).arms}
              onAdd={(filter) => choosing && edit({ [choosing[0]]: filter })}
            />
          </>
        )}
      </div>
    </Section>
  );
};

export default YourData;
