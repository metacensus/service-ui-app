import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { AnalysisFilter_Operator, type AnalysisFilter, type AnalysisSelection } from "@metacensus/library-api";
import { Button, Checkbox, Popover, SearchInput, Choice, runFieldName } from "@metacensus/library-ui";
import {
  derivedChange,
  derivedReason,
  fieldMatches,
  fieldOf,
  filledText,
  groupsOf,
  isSparse,
  keepsText,
  labelOf,
  panelSelection,
  readableBy,
  refusedOf,
  refusedLabels,
  refusedText,
  selectionKeeps,
  selectionLeftOut,
  slotFilter,
  statsOf,
  takenBy,
  tickedOffered,
  topText,
  topValues,
  unlistedText,
  unreadText,
  usedBy,
  valuesShown,
  type Field,
  type FieldStats,
  type RunData,
  type Slot,
} from "./model";
import { SAVE_RULE, savedBy } from "./save";

/** The popover's width, set on its class since library-ui's `Popover` caps its surface at 480px. */
export const PANEL_WIDTH = "w-[min(51rem,100vw-1.5rem)] max-w-none";

const OPERATORS = [
  { value: AnalysisFilter_Operator.In, label: "is" },
  { value: AnalysisFilter_Operator.NotIn, label: "is not" },
];

type PanelProps = {
  data: RunData;
  /** The selection the page shows, which a previewed proposal may change. */
  selection: AnalysisSelection | undefined;
  slot: Slot;
  title: string;
  includeDerived: boolean;
  /** Called once, on Done, when the panel holds a changed filter with a value, with the filter it opened on. */
  onCommit: (opened: AnalysisFilter | undefined, working: AnalysisFilter) => void;
  onRemove?: () => void;
  close: () => void;
};

/** What the selection keeps once Done saves, through the count the Studies line reads: with nothing ticked, the
 *  selection as it stands. */
const PanelTotal = ({ data, selection, slot, opened, working, note }: Pick<PanelProps, "data" | "selection" | "slot"> & { opened: AnalysisFilter | undefined; working: AnalysisFilter | undefined; note?: string }) => {
  const placed = panelSelection(selection, slot, opened, working);
  const counts = selectionKeeps(data, placed);
  const derived = selectionLeftOut(data, placed);
  return (
    <p role="status" className="text-sm">
      {keepsText(counts)}
      <span className="text-xs"> · whole selection</span>
      {derived.length > 0 && ` · Left out: ${derivedReason(derived)} ${derivedChange}`}
      {note && ` · ${note}`}
    </p>
  );
};

/** The panel a clause, a filter and **+ Add filter** open in place: the fields with their top values, and the chosen
 *  field's values under an is / is not switch. Ticks change the panel's working filter only, and Done writes it, by
 *  `savedBy`; every other way the panel closes or unmounts drops it. */
export const FilterPanel = ({ data, selection, slot, title, includeDerived, onCommit, onRemove, close }: PanelProps) => {
  const [opened] = useState(() => slotFilter(selection, slot));
  const [working, setWorking] = useState<AnalysisFilter | undefined>(opened);
  const [query, setQuery] = useState("");
  const [listed, setListed] = useState(false);

  const taken = useMemo(() => takenBy(selection, slot), [selection, slot]);
  const stats = useMemo(() => new Map(data.fields.map((field): [Field, FieldStats] => [field, statsOf(data, field, includeDerived)])), [data, includeDerived]);
  const needle = query.trim().toLowerCase();
  const readable = useMemo(() => readableBy(data, selection, slot), [data, selection, slot]);
  const groups = groupsOf(data.fields, taken, readable)
    .map((group) => ({ ...group, fields: group.fields.filter((field) => fieldMatches(field, stats.get(field)!, needle)) }))
    .filter((group) => group.fields.length > 0);
  const picked = working && fieldOf(data, working.field);
  const pickedStats = picked && stats.get(picked);
  const used = picked && usedBy(selection, slot, picked.name);
  const refused = working ? refusedOf(data, working) : [];
  const refusedNames = refusedLabels(data, picked, refused);
  const { shown, hidden } = pickedStats && working ? valuesShown(pickedStats.values, working.values, needle) : { shown: [], hidden: 0 };
  const listing = listed && hidden > 0;

  const choose = (field: Field) => {
    if (working?.field === field.name) return;
    setListed(false);
    setWorking(opened?.field === field.name ? opened : { field: field.name, operator: AnalysisFilter_Operator.In, values: [], acts: [] });
  };
  const tick = (id: string) => {
    if (working) setWorking({ ...working, values: tickedOffered(data, working, id, !working.values.includes(id)) });
  };
  const done = () => {
    const saved = savedBy(opened, working);
    if (saved) onCommit(opened, saved);
    close();
  };
  const note =
    working && picked && working.values.length === 0
      ? `No value ticked: Done ${slot.kind === "add" ? "adds no filter" : `leaves ${title} as it was`}`
      : undefined;

  return (
    <div className="flex max-h-[inherit] flex-col gap-3 overflow-y-auto p-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      <SearchInput aria-label="Field or value" value={query} onChange={setQuery} />
      <div className="grid min-h-0 grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex max-h-48 min-h-0 flex-col gap-3 overflow-y-auto sm:max-h-[min(28rem,60vh)]" role="group" aria-label="Fields">
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold wrap-anywhere">{group.title}</h3>
              {group.reason && <p className="text-xs">{group.reason}</p>}
              <ul className="flex flex-col gap-1">
                {group.fields.map((field) => {
                  if (group.reason)
                    return (
                      <li key={field.name} className="rounded border border-dashed border-(--mc-hairline) p-2 text-sm wrap-anywhere">
                        {runFieldName(field.entity, field.name)}
                      </li>
                    );
                  const fieldStats = stats.get(field)!;
                  const sparse = isSparse(fieldStats.fill);
                  const on = working?.field === field.name;
                  return (
                    <li key={field.name}>
                      <button
                        type="button"
                        aria-pressed={on}
                        data-sparse={sparse ? "" : undefined}
                        className={`flex w-full flex-col gap-1 rounded border border-(--mc-hairline) p-2 text-left ${on ? "bg-(--wb-code)" : ""} ${sparse ? "border-dashed bg-(--mc-grey-tint)" : ""}`}
                        onClick={() => choose(field)}
                      >
                        <span className="text-sm font-medium wrap-anywhere">{runFieldName(field.entity, field.name)}</span>
                        <span className="text-xs">
                          {fieldStats.fill !== undefined && filledText(fieldStats.fill)}
                          {field.derived ? " · derived" : ""}
                        </span>
                        <span className="text-xs wrap-anywhere">{topText(topValues(fieldStats, needle))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {groups.length === 0 && <p className="text-sm">No field matches.</p>}
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto sm:max-h-[min(28rem,60vh)]">
          {working && picked && pickedStats && !readable(working.field) ? (
            <>
              <h3 className="text-sm font-semibold wrap-anywhere">{runFieldName(picked.entity, picked.name)}</h3>
              <p className="text-sm">{unreadText(working, slot.kind === "clause")}</p>
            </>
          ) : working && picked && pickedStats ? (
            <>
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold wrap-anywhere">{runFieldName(picked.entity, picked.name)}</h3>
                {picked.description && <p className="text-xs wrap-anywhere">{picked.description}</p>}
              </div>
              <Choice
                look="segments"
                label="Keep rows where the value"
                name="operator"
                options={OPERATORS}
                // An unset operator keeps no more than an is-not does, as `filterText` reads it.
                value={working.operator === AnalysisFilter_Operator.In ? AnalysisFilter_Operator.In : AnalysisFilter_Operator.NotIn}
                onChange={(operator) => setWorking({ ...working, operator })}
              />
              <table aria-label={`${runFieldName(picked.entity, picked.name)} values`} className="w-full table-fixed text-sm">
                <colgroup>
                  <col />
                  <col className="w-14" />
                  <col className="w-14" />
                </colgroup>
                <thead>
                  <tr className="text-left text-xs">
                    <th scope="col">Value</th>
                    <th scope="col" className="text-right">
                      Rows
                    </th>
                    <th scope="col" className="text-right">
                      Papers
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {refused.map((value, at) => (
                    <tr key={value.id}>
                      <td className="py-1 wrap-anywhere">
                        <Checkbox
                          label={`${refusedNames[at]} · not in the list`}
                          checked={working.values.includes(value.id)}
                          disabled={tickedOffered(data, working, value.id, false).length === 0}
                          onChange={() => tick(value.id)}
                        />
                      </td>
                      <td />
                      <td />
                    </tr>
                  ))}
                  {(listing ? pickedStats.values : shown).map((value) => {
                    const label = labelOf(data, picked, value.id);
                    const other = used !== undefined && used.values.includes(value.id) && !working.values.includes(value.id);
                    return (
                      <tr key={value.id}>
                        <td className="py-1 wrap-anywhere">
                          <Checkbox
                            label={other ? `${label} · used by ${used.arm}` : label}
                            checked={working.values.includes(value.id)}
                            disabled={other}
                            onChange={() => tick(value.id)}
                          />
                        </td>
                        <td className="py-1 text-right tabular-nums">{value.rows}</td>
                        <td className="py-1 text-right tabular-nums">{value.papers}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {hidden > 0 && (
                <p className="flex flex-wrap items-center gap-1 text-sm">
                  Values with no rows are {listing ? "shown" : "hidden"} ·
                  <Button
                    variant="text"
                    aria-expanded={listing}
                    aria-label={`${listing ? "Hide" : "Show"} ${hidden} ${hidden === 1 ? "value" : "values"} with no rows`}
                    onClick={() => setListed(!listing)}
                  >
                    {listing ? "Hide" : "Show"} {hidden}
                  </Button>
                </p>
              )}
              {pickedStats.unlisted.rows > 0 && <p className="text-sm">{unlistedText(pickedStats.unlisted)}</p>}
              {refused.map((value) => (
                <p key={value.id} className="text-sm">
                  {refusedText(value)}
                </p>
              ))}
            </>
          ) : (
            <p className="text-sm">Pick a field to see its values.</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--mc-hairline) pt-3">
        <PanelTotal data={data} selection={selection} slot={slot} opened={opened} working={working} note={note} />
        <div className="flex items-center gap-3">
          <span className="text-xs">{SAVE_RULE}</span>
          {onRemove && (
            <button
              type="button"
              className="text-sm underline"
              onClick={() => {
                onRemove();
                close();
              }}
            >
              Remove filter
            </button>
          )}
          <Button onClick={done}>Done</Button>
        </div>
      </div>
    </div>
  );
};

type AddFilterProps = Pick<PanelProps, "data" | "selection" | "includeDerived" | "onCommit">;

/** **+ Add filter**, which opens the panel beneath it. */
const AddFilter = ({ data, selection, includeDerived, onCommit }: AddFilterProps) => (
  <Popover
    className={PANEL_WIDTH}
    variant="secondary"
    trigger={
      <>
        <Plus aria-hidden className="size-4" /> Add filter
      </>
    }
  >
    {(close) => <FilterPanel data={data} selection={selection} slot={{ kind: "add" }} title="Add filter" includeDerived={includeDerived} onCommit={onCommit} close={close} />}
  </Popover>
);

export default AddFilter;
